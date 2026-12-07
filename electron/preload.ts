import { contextBridge, ipcRenderer } from 'electron';
import type { LuxeApi, PresenceStatus } from '../shared/types';

// Only narrow, named actions cross the bridge. ipcRenderer itself is never exposed.
const api: LuxeApi = {
  presence: {
    start: (draft) => ipcRenderer.invoke('presence:start', draft),
    update: (draft) => ipcRenderer.invoke('presence:update', draft),
    stop: () => ipcRenderer.invoke('presence:stop'),
    status: () => ipcRenderer.invoke('presence:status'),
    onStatus: (cb) => {
      const handler = (_e: unknown, s: PresenceStatus) => cb(s);
      ipcRenderer.on('presence:status', handler);
      return () => ipcRenderer.removeListener('presence:status', handler);
    }
  },
  presets: {
    list: () => ipcRenderer.invoke('presets:list'),
    save: (name, draft) => ipcRenderer.invoke('presets:save', name, draft),
    rename: (id, name) => ipcRenderer.invoke('presets:rename', id, name),
    remove: (id) => ipcRenderer.invoke('presets:remove', id)
  }
};

contextBridge.exposeInMainWorld('luxe', api);
