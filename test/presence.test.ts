import { afterEach, describe, expect, it } from 'vitest';
import { PresenceService } from '../electron/presence';
import { fakeDiscord } from './helpers';

const draft = { applicationId: '123456789012345678', details: 'Building', state: 'Working', largeImageKey: 'art', largeImageText: 'Art', showElapsed: true };
let cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => { for (const c of cleanup) await c(); cleanup = []; });

async function setup(opts = {}, svcOpts = {}) {
  const fake = await fakeDiscord(opts);
  cleanup.push(fake.close);
  let t = 1_700_000_000_000;
  const svc = new PresenceService({ paths: fake.paths, pid: 4242, now: () => (t += 5000), timeoutMs: 400, ...svcOpts });
  return { fake, svc };
}

describe('PresenceService', () => {
  it('only reports success after Discord acknowledges SET_ACTIVITY', async () => {
    const { fake, svc } = await setup({ ackDelayMs: 80 });
    const r = await svc.start(draft);
    expect(r.ok).toBe(true);
    expect(svc.getStatus().phase).toBe('live');
    expect(svc.getStatus().user).toBe('tester');
    const msg = fake.received[0];
    expect(msg.cmd).toBe('SET_ACTIVITY');
    expect(msg.args.pid).toBe(4242);
    expect(msg.args.activity).toMatchObject({ details: 'Building', state: 'Working', assets: { large_image: 'art', large_text: 'Art' } });
    expect(typeof msg.args.activity.timestamps.start).toBe('number');
  });

  it('preserves the original start time on update', async () => {
    const { fake, svc } = await setup();
    await svc.start(draft);
    const r = await svc.update({ ...draft, details: 'Changed' });
    expect(r.ok).toBe(true);
    expect(fake.received).toHaveLength(2);
    expect(fake.received[1].args.activity.details).toBe('Changed');
    expect(fake.received[1].args.activity.timestamps.start).toBe(fake.received[0].args.activity.timestamps.start);
    // toggling elapsed off and back on still uses the original start
    await svc.update({ ...draft, showElapsed: false });
    expect(fake.received[2].args.activity.timestamps).toBeUndefined();
    await svc.update(draft);
    expect(fake.received[3].args.activity.timestamps.start).toBe(fake.received[0].args.activity.timestamps.start);
  });

  it('reports DISCORD_NOT_RUNNING with a recovery step when no pipe exists', async () => {
    const svc = new PresenceService({ paths: ['/tmp/definitely-not-a-discord-pipe'], timeoutMs: 300 });
    const r = await svc.start(draft);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('DISCORD_NOT_RUNNING');
      expect(r.error.recovery).toMatch(/Open the Discord desktop app/);
    }
    expect(svc.getStatus().phase).toBe('error');
  });

  it('reports INVALID_APP_ID when Discord rejects the client id', async () => {
    const { svc } = await setup({ validId: () => false });
    const r = await svc.start(draft);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('INVALID_APP_ID');
      expect(r.error.recovery).toMatch(/Developer Portal/);
    }
  });

  it('does not claim success when Discord never acknowledges', async () => {
    const { svc } = await setup({ silent: true });
    const r = await svc.start(draft);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('TIMEOUT');
    expect(svc.getStatus().phase).not.toBe('live');
  });

  it('surfaces an activity rejected by Discord', async () => {
    const { svc } = await setup({ rejectActivity: true });
    const r = await svc.start(draft);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('REJECTED');
  });

  it('stop clears the activity and returns to idle', async () => {
    const { fake, svc } = await setup();
    await svc.start(draft);
    const r = await svc.stop();
    expect(r.ok).toBe(true);
    expect(fake.received.at(-1).args.activity).toBeUndefined();
    expect(svc.getStatus().phase).toBe('idle');
  });

  it('guards update without a session and application id changes', async () => {
    const { svc } = await setup();
    const early = await svc.update(draft);
    expect(!early.ok && early.error.code).toBe('NO_SESSION');
    await svc.start(draft);
    const changed = await svc.update({ ...draft, applicationId: '999999999999999999' });
    expect(!changed.ok && changed.error.field).toBe('applicationId');
    const again = await svc.start(draft);
    expect(!again.ok && again.error.code).toBe('SESSION_ACTIVE');
  });

  it('notices when Discord quits mid-session', async () => {
    const { fake, svc } = await setup();
    await svc.start(draft);
    fake.killConnections();
    await new Promise((r) => setTimeout(r, 100));
    expect(svc.getStatus().phase).toBe('error');
    expect(svc.getStatus().recovery).toMatch(/Reopen Discord/);
  });

  it('rejects invalid input before touching Discord', async () => {
    const { fake, svc } = await setup();
    const r = await svc.start({ ...draft, applicationId: 'nope' });
    expect(r.ok).toBe(false);
    expect(fake.received).toHaveLength(0);
  });
});
