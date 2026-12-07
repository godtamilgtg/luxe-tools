import { EventEmitter } from 'node:events';
import { DiscordIpc, IpcError, defaultPipePaths } from './discord';
import { validateForSend } from '../shared/validate';
import type { ActivityDraft, PresenceError, PresenceResult, PresenceStatus } from '../shared/types';

export interface PresenceOptions {
  paths?: string[];
  pid?: number;
  now?: () => number;
  timeoutMs?: number;
}

const IDLE: PresenceStatus = {
  phase: 'idle', applicationId: null, user: null, startedAt: null,
  detail: 'Not connected. Press Start to connect to the Discord desktop app.', recovery: null
};

export function buildActivity(d: ActivityDraft, startedAt: number | null): Record<string, unknown> {
  const a: Record<string, unknown> = { type: 0 };
  if (d.details) a.details = d.details;
  if (d.state) a.state = d.state;
  if (d.largeImageKey) {
    const assets: Record<string, string> = { large_image: d.largeImageKey };
    if (d.largeImageText) assets.large_text = d.largeImageText;
    a.assets = assets;
  }
  // Timestamps use Unix seconds, as in Discord's SET_ACTIVITY example.
  if (d.showElapsed && startedAt !== null) a.timestamps = { start: Math.floor(startedAt / 1000) };
  return a;
}

function toError(e: unknown): PresenceError {
  if (e instanceof IpcError) return { code: e.code, message: e.message, recovery: e.recovery };
  return { code: 'UNKNOWN', message: e instanceof Error ? e.message : 'Unexpected error.', recovery: 'Try again. If it keeps happening, restart Discord and LUXE TOOLS.' };
}

/** Owns the Discord connection and the session start time. Has no Electron dependency. */
export class PresenceService extends EventEmitter {
  private ipc: DiscordIpc | null = null;
  private status: PresenceStatus = { ...IDLE };
  private queue: Promise<unknown> = Promise.resolve();
  private startedAt: number | null = null;
  private readonly now: () => number;
  private readonly pid: number;

  constructor(private opts: PresenceOptions = {}) {
    super();
    this.now = opts.now ?? Date.now;
    this.pid = opts.pid ?? process.pid;
  }

  getStatus(): PresenceStatus {
    return this.status;
  }

  private setStatus(s: PresenceStatus): void {
    this.status = s;
    this.emit('status', s);
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private fail(error: PresenceError): PresenceResult {
    return { ok: false, error, status: this.status };
  }

  private reset(error?: PresenceError): void {
    this.ipc?.close();
    this.ipc = null;
    this.startedAt = null;
    this.setStatus(error ? { ...IDLE, phase: 'error', detail: error.message, recovery: error.recovery } : { ...IDLE });
  }

  start(raw: unknown): Promise<PresenceResult> {
    return this.serial(async () => {
      const v = validateForSend(raw);
      if (!v.ok) return this.fail(v.error);
      if (this.status.phase === 'live')
        return this.fail({ code: 'SESSION_ACTIVE', message: 'Rich Presence is already running.', recovery: 'Use Update to send changes, or Stop first.' });
      this.setStatus({ ...IDLE, phase: 'connecting', applicationId: v.draft.applicationId, detail: 'Connecting to the Discord desktop app…' });
      const ipc = new DiscordIpc(this.opts.paths ?? defaultPipePaths(), this.opts.timeoutMs);
      let user: string | null = null;
      try {
        user = (await ipc.connect(v.draft.applicationId))?.username ?? null;
        this.ipc = ipc;
        ipc.on('disconnected', () => this.onDropped(ipc));
        this.startedAt = this.now();
        await ipc.request('SET_ACTIVITY', { pid: this.pid, activity: buildActivity(v.draft, this.startedAt) });
      } catch (e) {
        ipc.close();
        const err = toError(e);
        this.reset(err);
        return this.fail(err);
      }
      this.setStatus({ phase: 'live', applicationId: v.draft.applicationId, user, startedAt: this.startedAt, detail: 'Connected. Rich Presence is live.', recovery: null });
      return { ok: true, status: this.status, acknowledgedAt: this.now() };
    });
  }

  update(raw: unknown): Promise<PresenceResult> {
    return this.serial(async () => {
      const v = validateForSend(raw);
      if (!v.ok) return this.fail(v.error);
      if (this.status.phase !== 'live' || !this.ipc)
        return this.fail({ code: 'NO_SESSION', message: 'There is no active session to update.', recovery: 'Press Start first.' });
      if (v.draft.applicationId !== this.status.applicationId)
        return this.fail({ code: 'INVALID_INPUT', field: 'applicationId', message: 'The Application ID changed during a live session.', recovery: 'Stop the current session, then press Start with the new Application ID.' });
      try {
        await this.ipc.request('SET_ACTIVITY', { pid: this.pid, activity: buildActivity(v.draft, this.startedAt) });
      } catch (e) {
        return this.fail(toError(e));
      }
      return { ok: true, status: this.status, acknowledgedAt: this.now() };
    });
  }

  stop(): Promise<PresenceResult> {
    return this.serial(async () => {
      try {
        if (this.ipc?.connected) await this.ipc.request('SET_ACTIVITY', { pid: this.pid });
      } catch {
        /* closing the pipe also clears presence */
      }
      this.reset();
      return { ok: true, status: this.status, acknowledgedAt: this.now() };
    });
  }

  private onDropped(ipc: DiscordIpc): void {
    if (this.ipc !== ipc) return;
    this.reset({ code: 'DISCONNECTED', message: 'Discord closed the connection, so Rich Presence stopped.', recovery: 'Reopen Discord, then press Start. Your draft is unchanged.' });
  }
}
