export interface ActivityDraft {
  applicationId: string;
  details: string;
  state: string;
  largeImageKey: string;
  largeImageText: string;
  showElapsed: boolean;
}

export const EMPTY_DRAFT: ActivityDraft = {
  applicationId: '',
  details: '',
  state: '',
  largeImageKey: '',
  largeImageText: '',
  showElapsed: true
};

export type Phase = 'idle' | 'connecting' | 'live' | 'error';

export interface PresenceStatus {
  phase: Phase;
  applicationId: string | null;
  user: string | null;
  /** Epoch ms of the session start; kept across updates. */
  startedAt: number | null;
  detail: string;
  recovery: string | null;
}

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'DISCORD_NOT_RUNNING'
  | 'INVALID_APP_ID'
  | 'HANDSHAKE_FAILED'
  | 'TIMEOUT'
  | 'REJECTED'
  | 'DISCONNECTED'
  | 'NO_SESSION'
  | 'SESSION_ACTIVE'
  | 'UNKNOWN';

export interface PresenceError {
  code: ErrorCode;
  message: string;
  recovery: string;
  field?: keyof ActivityDraft;
}

export type PresenceResult =
  | { ok: true; status: PresenceStatus; acknowledgedAt: number }
  | { ok: false; error: PresenceError; status: PresenceStatus };

export interface Preset {
  id: string;
  name: string;
  draft: ActivityDraft;
  updatedAt: number;
}

export type PresetResult =
  | { ok: true; presets: Preset[]; message?: string }
  | { ok: false; message: string; presets: Preset[] };

/** The only surface the renderer can reach (exposed by the preload script). */
export interface LuxeApi {
  presence: {
    start(draft: ActivityDraft): Promise<PresenceResult>;
    update(draft: ActivityDraft): Promise<PresenceResult>;
    stop(): Promise<PresenceResult>;
    status(): Promise<PresenceStatus>;
    onStatus(cb: (status: PresenceStatus) => void): () => void;
  };
  presets: {
    list(): Promise<PresetResult>;
    save(name: string, draft: ActivityDraft): Promise<PresetResult>;
    rename(id: string, name: string): Promise<PresetResult>;
    remove(id: string): Promise<PresetResult>;
  };
}
