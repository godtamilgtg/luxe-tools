import { app, BrowserWindow, ipcMain, Menu, session } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { PresenceService } from './presence';
import { PresetStore } from './presets';

const devUrl = process.env.VITE_DEV_SERVER_URL;
if (process.platform === 'win32') app.disableHardwareAcceleration();
let win: BrowserWindow | null = null;
const presence = new PresenceService();
let presets: PresetStore;

function trusted(e: IpcMainInvokeEvent): void {
  if (!win || e.sender !== win.webContents) throw new Error('Untrusted IPC sender.');
}

function registerIpc(): void {
  ipcMain.handle('presence:start', (e, draft) => (trusted(e), presence.start(draft)));
  ipcMain.handle('presence:update', (e, draft) => (trusted(e), presence.update(draft)));
  ipcMain.handle('presence:stop', (e) => (trusted(e), presence.stop()));
  ipcMain.handle('presence:status', (e) => (trusted(e), presence.getStatus()));
  ipcMain.handle('presets:list', (e) => (trusted(e), presets.list()));
  ipcMain.handle('presets:save', (e, name, draft) => (trusted(e), presets.save(name, draft)));
  ipcMain.handle('presets:rename', (e, id, name) => (trusted(e), presets.rename(id, name)));
  ipcMain.handle('presets:remove', (e, id) => (trusted(e), presets.remove(id)));
  presence.on('status', (s) => win?.webContents.send('presence:status', s));
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1220, height: 780, minWidth: 980, minHeight: 640,
    backgroundColor: '#1b1a19', title: 'LUXE TOOLS', autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (devUrl) void win.loadURL(devUrl);
  else void win.loadFile(path.join(__dirname, '..', '..', 'dist-renderer', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    if (!devUrl) Menu.setApplicationMenu(null);
    presets = new PresetStore(path.join(app.getPath('userData'), 'presets.json'));
    registerIpc();
    createWindow();
  });
  let cleaned = false;
  app.on('before-quit', (e) => {
    if (cleaned) return;
    e.preventDefault();
    cleaned = true;
    void presence.stop().finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
}
