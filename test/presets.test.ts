import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PresetStore } from '../electron/presets';

const draft = { applicationId: '123456789012345678', details: 'Hi', state: '', largeImageKey: '', largeImageText: '', showElapsed: true };
const store = () => new PresetStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'luxe-presets-')), 'presets.json'));

describe('PresetStore', () => {
  it('saves, loads, renames and deletes', () => {
    const s = store();
    const saved = s.save('Work', draft);
    expect(saved.ok && saved.presets).toHaveLength(1);
    const id = s.list().presets[0].id;
    expect(s.rename(id, 'Focus').ok).toBe(true);
    expect(s.list().presets[0]).toMatchObject({ name: 'Focus', draft });
    expect(s.remove(id).ok).toBe(true);
    expect(s.list().presets).toHaveLength(0);
  });
  it('overwrites a same-named preset and rejects duplicate renames and bad names', () => {
    const s = store();
    s.save('A', draft);
    s.save('a', { ...draft, details: 'Changed' });
    expect(s.list().presets).toHaveLength(1);
    expect(s.list().presets[0].draft.details).toBe('Changed');
    s.save('B', draft);
    const b = s.list().presets.find((p) => p.name === 'B')!;
    expect(s.rename(b.id, 'A').ok).toBe(false);
    expect(s.save('   ', draft).ok).toBe(false);
  });
  it('keeps going if the file is corrupt', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luxe-presets-'));
    const file = path.join(dir, 'presets.json');
    fs.writeFileSync(file, '{not json');
    const s = new PresetStore(file);
    expect(s.list().presets).toEqual([]);
    expect(s.save('Fresh', draft).ok).toBe(true);
  });
});
