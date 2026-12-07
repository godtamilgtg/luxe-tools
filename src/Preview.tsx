import { useEffect, useState } from 'react';
import type { ActivityDraft } from '../shared/types';

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

interface Props {
  draft: ActivityDraft;
  live: boolean;
  startedAt: number | null;
  unsent: boolean;
}

export default function Preview({ draft, live, startedAt, unsent }: Props) {
  const ticking = draft.showElapsed && live && startedAt !== null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  const elapsed = ticking ? formatElapsed(now - (startedAt as number)) : '00:00';
  const key = draft.largeImageKey.trim().toLowerCase();

  return (
    <section className="preview" aria-labelledby="preview-title">
      <div className="preview-head">
        <h2 id="preview-title">Live preview</h2>
        {unsent && live && <span className="badge badge-warn">Unsent changes</span>}
        {!live && <span className="badge">Not sent</span>}
        {live && !unsent && <span className="badge badge-ok">Matches Discord</span>}
      </div>
      <p className="approx">
        Approximation of the Discord profile card. Discord draws the real card, so spacing, fonts and artwork may differ.
      </p>
      <div className="card" role="img" aria-label="Approximate Discord profile card preview">
        <div className="card-banner" />
        <div className="card-avatar" aria-hidden="true" />
        <div className="card-body">
          <p className="card-name">Your Discord name</p>
          <p className="card-kicker">Playing</p>
          <div className="activity">
            <div className={key ? 'art art-set' : 'art'} title={key ? `Asset key: ${key}` : 'No artwork'}>
              {key ? <span className="art-key">{key}</span> : <span className="art-empty">No art</span>}
            </div>
            <div className="activity-text">
              <p className="app-name">Your application</p>
              {draft.details.trim() && <p className="line">{draft.details.trim()}</p>}
              {draft.state.trim() && <p className="line dim">{draft.state.trim()}</p>}
              {draft.showElapsed && <p className="line gold">{elapsed} elapsed</p>}
              {!draft.details.trim() && !draft.state.trim() && !draft.showElapsed && <p className="line dim">Nothing to show yet</p>}
            </div>
          </div>
        </div>
      </div>
      <ul className="notes">
        <li>The application name comes from your Discord Developer Portal app, not from this editor.</li>
        <li>Artwork is fetched by Discord from your asset key; the tile above is a placeholder.</li>
        {draft.largeImageText.trim() && <li>Hover text: “{draft.largeImageText.trim()}”.</li>}
      </ul>
    </section>
  );
}
