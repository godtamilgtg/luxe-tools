import { describe, expect, it } from 'vitest';
import { validateForSend } from '../shared/validate';

const good = { applicationId: '123456789012345678', details: 'Building', state: 'Working', largeImageKey: 'My-Art', largeImageText: 'Art', showElapsed: true };

describe('validateForSend', () => {
  it('accepts a valid draft, trimming and lowercasing the asset key', () => {
    const r = validateForSend({ ...good, details: '  Building  ' });
    expect(r.ok && r.draft.details).toBe('Building');
    expect(r.ok && r.draft.largeImageKey).toBe('my-art');
  });
  it('rejects malformed Application IDs', () => {
    for (const id of ['', 'abc', '12345', '1234567890123456789012', ' 12 ']) {
      const r = validateForSend({ ...good, applicationId: id });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.field).toBe('applicationId');
    }
  });
  it('enforces 2–128 character text and URL-free asset keys', () => {
    expect(validateForSend({ ...good, details: 'x' }).ok).toBe(false);
    expect(validateForSend({ ...good, state: 'x'.repeat(129) }).ok).toBe(false);
    expect(validateForSend({ ...good, largeImageKey: 'https://evil.example/a.png' }).ok).toBe(false);
  });
  it('rejects wrong types and non-objects', () => {
    expect(validateForSend(null).ok).toBe(false);
    expect(validateForSend({ ...good, details: 5 }).ok).toBe(false);
    expect(validateForSend({ ...good, showElapsed: 'yes' }).ok).toBe(false);
  });
  it('requires something to show', () => {
    expect(validateForSend({ ...good, details: '', state: '', largeImageKey: '', showElapsed: false }).ok).toBe(false);
  });
});
