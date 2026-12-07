import { useCallback, useEffect, useState } from 'react';
import type { ActivityDraft, Preset, PresetResult } from '../shared/types';

interface Props {
  draft: ActivityDraft;
  onLoad: (d: ActivityDraft, name: string) => void;
}

export default function Presets({ draft, onLoad }: Props) {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [name, setName] = useState('');
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const apply = useCallback((r: PresetResult) => {
    setPresets(r.presets);
    if (r.message) setNote({ ok: r.ok, text: r.message });
    return r.ok;
  }, []);

  useEffect(() => {
    void window.luxe.presets.list().then((r) => setPresets(r.presets));
  }, []);

  const save = async () => {
    const fallback = draft.details.trim().slice(0, 40) || 'Untitled preset';
    if (apply(await window.luxe.presets.save(name.trim() || fallback, draft))) setName('');
  };

  return (
    <section className="panel" aria-labelledby="presets-title">
      <h2 id="presets-title">Presets</h2>
      <div className="row">
        <label className="sr-only" htmlFor="preset-name">Preset name</label>
        <input id="preset-name" value={name} maxLength={40} placeholder="Preset name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save()} />
        <button type="button" className="btn" onClick={() => void save()}>Save current</button>
      </div>
      {note && <p className={note.ok ? 'hint ok' : 'hint err'} role="status">{note.text}</p>}
      {presets.length === 0 ? (
        <p className="hint">No presets yet. Saving stores your fields on this computer only.</p>
      ) : (
        <ul className="preset-list">
          {presets.map((p) => (
            <li key={p.id}>
              {renaming?.id === p.id ? (
                <>
                  <input aria-label={`New name for ${p.name}`} autoFocus value={renaming.value} maxLength={40} onChange={(e) => setRenaming({ id: p.id, value: e.target.value })} />
                  <button type="button" className="btn btn-sm" onClick={async () => { if (apply(await window.luxe.presets.rename(p.id, renaming.value))) setRenaming(null); }}>Save</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRenaming(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <span className="preset-name" title={p.name}>{p.name}</span>
                  <button type="button" className="btn btn-sm" onClick={() => { onLoad(p.draft, p.name); setNote({ ok: true, text: `Loaded “${p.name}”.` }); }}>Load</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setRenaming({ id: p.id, value: p.name }); setConfirmId(null); }}>Rename</button>
                  {confirmId === p.id ? (
                    <button type="button" className="btn btn-sm btn-danger" onClick={async () => { apply(await window.luxe.presets.remove(p.id)); setConfirmId(null); }} onBlur={() => setConfirmId(null)} autoFocus>Confirm delete</button>
                  ) : (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmId(p.id)}>Delete</button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
