import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { cleanText, sanitizeDraft } from '../shared/validate';
import type { ActivityDraft, Preset, PresetResult } from '../shared/types';

const MAX_PRESETS = 100;

export class PresetStore {
  constructor(private file: string) {}

  private read(): Preset[] {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!Array.isArray(parsed)) throw new Error('bad shape');
      return parsed
        .filter((p): p is Preset => typeof p?.id === 'string' && typeof p?.name === 'string')
        .map((p) => ({ id: p.id, name: cleanText(p.name, 40), draft: sanitizeDraft(p.draft), updatedAt: Number(p.updatedAt) || 0 }));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        try { fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`); } catch { /* ignore */ }
      }
      return [];
    }
  }

  private write(presets: Preset[]): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(presets, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  private static name(raw: unknown): string | null {
    const n = cleanText(raw, 80).trim();
    return n.length >= 1 && n.length <= 40 ? n : null;
  }

  list(): PresetResult {
    return { ok: true, presets: this.read().sort((a, b) => a.name.localeCompare(b.name)) };
  }

  save(rawName: unknown, rawDraft: unknown): PresetResult {
    const presets = this.read();
    const name = PresetStore.name(rawName);
    if (!name) return { ok: false, message: 'Preset names must be 1–40 characters.', presets };
    const draft: ActivityDraft = sanitizeDraft(rawDraft);
    const existing = presets.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) Object.assign(existing, { draft, updatedAt: Date.now() });
    else if (presets.length >= MAX_PRESETS) return { ok: false, message: `You can keep up to ${MAX_PRESETS} presets.`, presets };
    else presets.push({ id: randomUUID(), name, draft, updatedAt: Date.now() });
    this.write(presets);
    return { ok: true, presets, message: existing ? `Updated “${name}”.` : `Saved “${name}”.` };
  }

  rename(id: unknown, rawName: unknown): PresetResult {
    const presets = this.read();
    const name = PresetStore.name(rawName);
    const target = presets.find((p) => p.id === id);
    if (!target) return { ok: false, message: 'That preset no longer exists.', presets };
    if (!name) return { ok: false, message: 'Preset names must be 1–40 characters.', presets };
    if (presets.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase()))
      return { ok: false, message: 'Another preset already uses that name.', presets };
    target.name = name;
    this.write(presets);
    return { ok: true, presets, message: `Renamed to “${name}”.` };
  }

  remove(id: unknown): PresetResult {
    const presets = this.read();
    const next = presets.filter((p) => p.id !== id);
    if (next.length === presets.length) return { ok: false, message: 'That preset no longer exists.', presets };
    this.write(next);
    return { ok: true, presets: next, message: 'Preset deleted.' };
  }
}
