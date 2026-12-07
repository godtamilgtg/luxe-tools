import net from 'node:net';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { ErrorCode } from '../shared/types';

/** Local IPC transport documented at https://docs.discord.com/developers/topics/rpc (RPC over IPC). */
export const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 } as const;
const MAX_FRAME = 1024 * 1024;

export class IpcError extends Error {
  constructor(public code: ErrorCode, message: string, public recovery: string) {
    super(message);
  }
}

export function defaultPipePaths(platform = process.platform, env = process.env): string[] {
  const out: string[] = [];
  for (let i = 0; i < 10; i++) {
    if (platform === 'win32') out.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    else {
      const base = env.XDG_RUNTIME_DIR || env.TMPDIR || env.TMP || env.TEMP || '/tmp';
      out.push(`${base}/discord-ipc-${i}`);
    }
  }
  return out;
}

export function encodeFrame(op: number, payload: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const buf = Buffer.alloc(8 + json.length);
  buf.writeUInt32LE(op, 0);
  buf.writeUInt32LE(json.length, 4);
  json.copy(buf, 8);
  return buf;
}

interface RpcPayload {
  cmd?: string;
  evt?: string | null;
  nonce?: string | null;
  data?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  code?: number;
  message?: string;
}
interface Waiter {
  resolve: (v: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

export interface DiscordUser {
  id: string;
  username: string;
}

export class DiscordIpc extends EventEmitter {
  private socket: net.Socket | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private pending = new Map<string, Waiter>();
  private handshake: Waiter | null = null;
  private ready = false;
  private closing = false;

  constructor(private paths: string[] = defaultPipePaths(), private timeoutMs = 5000) {
    super();
  }

  get connected(): boolean {
    return this.ready && !!this.socket && !this.socket.destroyed;
  }

  private tryOpen(path: string): Promise<net.Socket | null> {
    return new Promise((resolve) => {
      const s = net.createConnection(path);
      s.once('connect', () => resolve(s));
      s.once('error', () => {
        s.destroy();
        resolve(null);
      });
    });
  }

  /** Connects to the first reachable Discord pipe and completes the READY handshake. */
  async connect(clientId: string): Promise<DiscordUser | null> {
    let socket: net.Socket | null = null;
    for (const p of this.paths) {
      socket = await this.tryOpen(p);
      if (socket) break;
    }
    if (!socket)
      throw new IpcError(
        'DISCORD_NOT_RUNNING',
        "Couldn't reach the Discord desktop app.",
        'Open the Discord desktop app (the browser version does not work), wait until it finishes loading, then press Start again.'
      );
    this.socket = socket;
    socket.on('data', (d: Buffer | string) => this.onData(typeof d === 'string' ? Buffer.from(d) : d));
    socket.on('close', () => this.onClose());
    socket.on('error', () => undefined);

    const ready = new Promise<DiscordUser | null>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.handshake = null;
        this.close();
        reject(new IpcError('TIMEOUT', 'Discord did not answer the connection request.', 'Make sure Discord is not stuck on a loading or update screen, then press Start again.'));
      }, this.timeoutMs);
      this.handshake = { resolve, reject, timer };
    });
    socket.write(encodeFrame(OP.HANDSHAKE, { v: 1, client_id: clientId }));
    return ready;
  }

  /** Sends a command and resolves only when Discord acknowledges it with a matching nonce. */
  request(cmd: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.connected || !this.socket)
      return Promise.reject(new IpcError('DISCONNECTED', 'Discord is no longer connected.', 'Reopen Discord, then press Start. Your draft is unchanged.'));
    const nonce = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(nonce);
        reject(new IpcError('TIMEOUT', 'Discord did not acknowledge the activity in time.', 'Check that Discord is responsive, then press Update again.'));
      }, this.timeoutMs);
      this.pending.set(nonce, { resolve, reject, timer });
      this.socket?.write(encodeFrame(OP.FRAME, { cmd, args, nonce }));
    });
  }

  close(): void {
    this.closing = true;
    this.failAll(new IpcError('DISCONNECTED', 'Connection closed.', 'Press Start to reconnect.'));
    this.socket?.destroy();
    this.socket = null;
    this.ready = false;
  }

  private failAll(err: Error): void {
    if (this.handshake) {
      clearTimeout(this.handshake.timer);
      this.handshake.reject(err);
      this.handshake = null;
    }
    for (const w of this.pending.values()) {
      clearTimeout(w.timer);
      w.reject(err);
    }
    this.pending.clear();
  }

  private onClose(): void {
    const wasReady = this.ready;
    this.ready = false;
    if (this.handshake) {
      this.failAll(new IpcError('HANDSHAKE_FAILED', 'Discord closed the connection during the handshake.', 'Check the Application ID, restart Discord if it keeps happening, then press Start again.'));
    } else {
      this.failAll(new IpcError('DISCONNECTED', 'Discord closed the connection.', 'Reopen Discord, then press Start. Your draft is unchanged.'));
    }
    if (wasReady && !this.closing) this.emit('disconnected');
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 8) {
      const op = this.buffer.readUInt32LE(0);
      const len = this.buffer.readUInt32LE(4);
      if (len > MAX_FRAME) return void this.socket?.destroy();
      if (this.buffer.length < 8 + len) return;
      const raw = this.buffer.subarray(8, 8 + len).toString('utf8');
      this.buffer = this.buffer.subarray(8 + len);
      let msg: RpcPayload = {};
      try {
        msg = JSON.parse(raw) as RpcPayload;
      } catch {
        continue;
      }
      this.onFrame(op, msg, raw);
    }
  }

  private onFrame(op: number, msg: RpcPayload, raw: string): void {
    if (op === OP.PING) return void this.socket?.write(encodeFrame(OP.PONG, msg));
    if (op === OP.CLOSE) {
      const invalid = msg.code === 4000;
      this.failAll(
        invalid
          ? new IpcError('INVALID_APP_ID', "Discord didn't accept that Application ID.", 'Copy the Application ID from General Information in the Discord Developer Portal, paste it again, then press Start.')
          : new IpcError('HANDSHAKE_FAILED', msg.message || 'Discord closed the connection.', 'Check the Application ID, restart Discord if it keeps happening, then press Start again.')
      );
      return;
    }
    if (op !== OP.FRAME) return;
    if (msg.evt === 'READY' && this.handshake) {
      clearTimeout(this.handshake.timer);
      this.ready = true;
      const u = msg.data?.user;
      this.handshake.resolve(u && typeof u.username === 'string' ? { id: String(u.id), username: u.username } : null);
      this.handshake = null;
      return;
    }
    if (msg.evt === 'ERROR' && this.handshake) {
      clearTimeout(this.handshake.timer);
      this.handshake.reject(new IpcError('INVALID_APP_ID', msg.data?.message || "Discord didn't accept that Application ID.", 'Copy the Application ID from General Information in the Discord Developer Portal, paste it again, then press Start.'));
      this.handshake = null;
      this.socket?.destroy();
      return;
    }
    const nonce = msg.nonce;
    const waiter = nonce ? this.pending.get(nonce) : undefined;
    if (!nonce || !waiter) return void raw;
    this.pending.delete(nonce);
    clearTimeout(waiter.timer);
    if (msg.evt === 'ERROR')
      waiter.reject(new IpcError('REJECTED', `Discord rejected the activity: ${msg.data?.message ?? 'unknown error'}`, 'Check each field against the limits shown in the editor, then press Update again.'));
    else waiter.resolve(msg.data);
  }
}
