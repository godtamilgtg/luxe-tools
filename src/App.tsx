import { useEffect, useMemo, useState } from 'react';
import type { ActivityDraft, PresenceResult, PresenceStatus } from '../shared/types';
import { EMPTY_DRAFT } from '../shared/types';
import { fieldErrors, sanitizeDraft } from '../shared/validate';
import Preview from './Preview';
import Presets from './Presets';

const DRAFT_KEY = 'luxe.draft.v1';
const IDLE: PresenceStatus = { phase: 'idle', applicationId: null, user: null, startedAt: null, detail: 'Not connected. Press Start to connect to the Discord desktop app.', recovery: null };

function loadDraft(): ActivityDraft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? sanitizeDraft(JSON.parse(raw)) : EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}

const normalize = (d: ActivityDraft) => JSON.stringify([d.applicationId.trim(), d.details.trim(), d.state.trim(), d.largeImageKey.trim().toLowerCase(), d.largeImageText.trim(), d.showElapsed]);

type Banner = { kind: 'ok' | 'error' | 'info'; title: string; body?: string; recovery?: string };

const PHASE_LABEL: Record<PresenceStatus['phase'], string> = {
  idle: 'Not connected', connecting: 'Connecting to Discord…', live: 'Connected · Rich Presence live', error: 'Not connected'
};

export default function App() {
  const [draft, setDraft] = useState<ActivityDraft>(loadDraft);
  const [status, setStatus] = useState<PresenceStatus>(IDLE);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [badField, setBadField] = useState<keyof ActivityDraft | null>(null);
  const [lastSent, setLastSent] = useState<string | null>(null);

  useEffect(() => {
    void window.luxe.presence.status().then(setStatus);
    return window.luxe.presence.onStatus(setStatus);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* storage unavailable */ }
  }, [draft]);

  const errors = useMemo(() => fieldErrors(draft), [draft]);
  const live = status.phase === 'live';
  const unsent = live && lastSent !== normalize(draft);

  const edit = <K extends keyof ActivityDraft>(k: K, v: ActivityDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    if (badField === k) setBadField(null);
  };

  const run = async (kind: 'start' | 'update' | 'stop') => {
    setBusy(true);
    setBanner(null);
    setBadField(null);
    let r: PresenceResult;
    try {
      r = kind === 'stop' ? await window.luxe.presence.stop() : await window.luxe.presence[kind](draft);
    } catch {
      setBusy(false);
      setBanner({ kind: 'error', title: 'LUXE TOOLS could not reach its background process.', recovery: 'Close and reopen the app. Your draft is saved.' });
      return;
    }
    setBusy(false);
    if (!r.ok) {
      setBadField(r.error.field ?? null);
      setBanner({ kind: 'error', title: r.error.message, recovery: r.error.recovery });
      return;
    }
    if (kind === 'stop') {
      setLastSent(null);
      setBanner({ kind: 'info', title: 'Rich Presence stopped', body: 'Your activity was cleared. Your draft is still here.' });
    } else {
      setLastSent(normalize(draft));
      setBanner({ kind: 'ok', title: 'Activity sent', body: `Discord acknowledged it at ${new Date(r.acknowledgedAt).toLocaleTimeString()}.` });
    }
  };

  const err = (k: keyof ActivityDraft) => {
    const v = draft[k];
    const typed = typeof v === 'string' ? v.trim() !== '' : false;
    return errors[k] && (typed || badField === k) ? errors[k] : undefined;
  };
  const field = (k: 'applicationId' | 'details' | 'state' | 'largeImageKey' | 'largeImageText', label: string, help: string, opts: { placeholder?: string; max?: number; mono?: boolean } = {}) => (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input id={k} value={draft[k]} maxLength={opts.max ?? 128} placeholder={opts.placeholder} className={`${opts.mono ? 'mono ' : ''}${err(k) ? 'invalid' : ''}`} aria-invalid={!!err(k)} aria-describedby={`${k}-help`} spellCheck={false} autoComplete="off" onChange={(e) => edit(k, e.target.value)} />
      <p id={`${k}-help`} className={err(k) ? 'hint err' : 'hint'}>{err(k) ?? help}</p>
    </div>
  );

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand">LUXE <span>TOOLS</span></h1>
        <div className={`status status-${status.phase}`} role="status" aria-live="polite">
          <span className="dot" aria-hidden="true" />
          <strong>{PHASE_LABEL[status.phase]}</strong>
          {live && status.user && <span className="status-sub">as {status.user}</span>}
        </div>
      </header>

      <main className="layout">
        <div className="editor">
          <p className={`conn conn-${status.phase}`}>
            {status.detail}
            {status.recovery && <><br /><strong>Next step:</strong> {status.recovery}</>}
          </p>

          <section className="panel" aria-labelledby="editor-title">
            <h2 id="editor-title">Activity</h2>
            {field('applicationId', 'Application ID', 'From the Discord Developer Portal → General Information.', { placeholder: '123456789012345678', max: 20, mono: true })}
            {field('details', 'Details', 'First line of your activity (2–128 characters).', { placeholder: 'Building something great' })}
            {field('state', 'State', 'Second line of your activity (2–128 characters).', { placeholder: 'In the workshop' })}
            {field('largeImageKey', 'Artwork asset key', 'The key you gave the image under Rich Presence → Art Assets. Keys are lowercase.', { placeholder: 'my-artwork', max: 255, mono: true })}
            {field('largeImageText', 'Artwork hover text', 'Shown when someone hovers over the artwork. Optional.', { placeholder: 'My artwork' })}
            <label className="check">
              <input type="checkbox" checked={draft.showElapsed} onChange={(e) => edit('showElapsed', e.target.checked)} />
              <span>Show elapsed time <small>The timer keeps its original start while you update.</small></span>
            </label>

            <div className="actions">
              <button type="button" className="btn btn-primary" disabled={busy || live} onClick={() => void run('start')}>{busy && !live ? 'Starting…' : 'Start'}</button>
              <button type="button" className="btn" disabled={busy || !live} onClick={() => void run('update')}>Update</button>
              <button type="button" className="btn btn-ghost" disabled={busy || !(live || status.phase === 'connecting')} onClick={() => void run('stop')}>Stop</button>
            </div>

            {banner && (
              <div className={`banner banner-${banner.kind}`} role={banner.kind === 'error' ? 'alert' : 'status'}>
                <strong>{banner.title}</strong>
                {banner.body && <p>{banner.body}</p>}
                {banner.recovery && <p><strong>Next step:</strong> {banner.recovery}</p>}
              </div>
            )}
            <p className="hint">Your draft is saved on this computer as you type, even if Discord is closed. LUXE TOOLS never asks for your Discord password or token.</p>
          </section>

          <Presets draft={draft} onLoad={(d) => { setDraft(d); setBadField(null); setBanner({ kind: 'info', title: 'Preset loaded', body: live ? 'Press Update to send it to Discord.' : 'Press Start to send it to Discord.' }); }} />
        </div>

        <Preview draft={draft} live={live} startedAt={status.startedAt} unsent={unsent} />
      </main>
    </div>
  );
}
