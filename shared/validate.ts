import { EMPTY_DRAFT } from './types';
import type { ActivityDraft, PresenceError } from './types';

const CONTROL = /[\u0000-\u001f\u007f]/g;
export const APP_ID_RE = /^\d{17,20}$/;
export const ASSET_KEY_RE = /^[a-z0-9_.-]{1,255}$/;

export function cleanText(value: unknown, max = 256): string {
  return typeof value === 'string' ? value.replace(CONTROL, ' ').slice(0, max) : '';
}

/** Coerces unknown input into a well-typed draft. Does not judge whether it is sendable. */
export function sanitizeDraft(input: unknown): ActivityDraft {
  const o = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  return {
    applicationId: cleanText(o.applicationId, 32),
    details: cleanText(o.details),
    state: cleanText(o.state),
    largeImageKey: cleanText(o.largeImageKey),
    largeImageText: cleanText(o.largeImageText),
    showElapsed: typeof o.showElapsed === 'boolean' ? o.showElapsed : EMPTY_DRAFT.showElapsed
  };
}

export type FieldErrors = Partial<Record<keyof ActivityDraft, string>>;

function textError(label: string, value: string): string | undefined {
  const v = value.trim();
  if (v === '') return undefined;
  if (v.length < 2) return `${label} needs at least 2 characters.`;
  if (v.length > 128) return `${label} can be at most 128 characters.`;
  return undefined;
}

export function fieldErrors(d: ActivityDraft): FieldErrors {
  const e: FieldErrors = {};
  const id = d.applicationId.trim();
  if (id === '') e.applicationId = 'Enter your Discord Application ID.';
  else if (!APP_ID_RE.test(id)) e.applicationId = 'Application ID is 17–20 digits, with no spaces or letters.';
  const details = textError('Details', d.details);
  if (details) e.details = details;
  const state = textError('State', d.state);
  if (state) e.state = state;
  const text = textError('Image text', d.largeImageText);
  if (text) e.largeImageText = text;
  const key = d.largeImageKey.trim();
  if (key !== '' && !ASSET_KEY_RE.test(key.toLowerCase()))
    e.largeImageKey = 'Asset keys use letters, numbers, dashes, underscores and dots only (not a URL).';
  return e;
}

const STRING_FIELDS = ['applicationId', 'details', 'state', 'largeImageKey', 'largeImageText'] as const;

export type ValidationResult = { ok: true; draft: ActivityDraft } | { ok: false; error: PresenceError };

/** Authoritative validation used by the main process before anything is sent to Discord. */
export function validateForSend(input: unknown): ValidationResult {
  const fail = (message: string, field?: keyof ActivityDraft): ValidationResult => ({
    ok: false,
    error: { code: 'INVALID_INPUT', message, recovery: 'Fix the highlighted field, then try again. Your draft was not changed.', field }
  });
  if (typeof input !== 'object' || input === null) return fail('The activity was malformed.');
  const o = input as Record<string, unknown>;
  for (const f of STRING_FIELDS) if (typeof o[f] !== 'string') return fail(`${f} must be text.`, f);
  if (typeof o.showElapsed !== 'boolean') return fail('showElapsed must be true or false.', 'showElapsed');

  const draft = sanitizeDraft(input);
  const trimmed: ActivityDraft = {
    applicationId: draft.applicationId.trim(),
    details: draft.details.trim(),
    state: draft.state.trim(),
    largeImageKey: draft.largeImageKey.trim().toLowerCase(),
    largeImageText: draft.largeImageText.trim(),
    showElapsed: draft.showElapsed
  };
  const errors = fieldErrors(trimmed);
  const first = Object.keys(errors)[0] as keyof ActivityDraft | undefined;
  if (first) return fail(errors[first] as string, first);
  if (!trimmed.details && !trimmed.state && !trimmed.largeImageKey && !trimmed.showElapsed)
    return fail('Add details, a state, artwork, or turn on elapsed time so there is something to show.', 'details');
  return { ok: true, draft: trimmed };
}
