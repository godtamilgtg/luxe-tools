import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { encodeFrame, OP } from '../electron/discord';

export interface FakeOptions {
  validId?: (id: string) => boolean;
  silent?: boolean;
  rejectActivity?: boolean;
  ackDelayMs?: number;
}

/** A stand-in for Discord's IPC pipe that speaks the documented framing. Not a real Discord client. */
export async function fakeDiscord(opts: FakeOptions = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'luxe-ipc-'));
  const sock = path.join(dir, 'discord-ipc-0');
  const received: any[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer((s) => {
    sockets.add(s);
    let buf = Buffer.alloc(0);
    s.on('data', (d: Buffer | string) => {
      buf = Buffer.concat([buf, typeof d === 'string' ? Buffer.from(d) : d]);
      while (buf.length >= 8) {
        const op = buf.readUInt32LE(0), len = buf.readUInt32LE(4);
        if (buf.length < 8 + len) break;
        const msg = JSON.parse(buf.subarray(8, 8 + len).toString());
        buf = buf.subarray(8 + len);
        if (op === OP.HANDSHAKE) {
          if (opts.validId && !opts.validId(msg.client_id)) {
            s.write(encodeFrame(OP.CLOSE, { code: 4000, message: 'Invalid Client ID' }));
            s.end();
          } else s.write(encodeFrame(OP.FRAME, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: '1', username: 'tester' } } }));
        } else if (op === OP.FRAME) {
          received.push(msg);
          if (opts.silent) continue;
          const reply = opts.rejectActivity
            ? { cmd: msg.cmd, evt: 'ERROR', data: { code: 4000, message: 'bad activity' }, nonce: msg.nonce }
            : { cmd: msg.cmd, evt: null, data: msg.args?.activity ?? null, nonce: msg.nonce };
          setTimeout(() => s.write(encodeFrame(OP.FRAME, reply)), opts.ackDelayMs ?? 0);
        }
      }
    });
    s.on('close', () => sockets.delete(s));
  });
  await new Promise<void>((r) => server.listen(sock, r));
  return {
    paths: [sock],
    received,
    killConnections: () => sockets.forEach((s) => s.destroy()),
    close: () => new Promise<void>((r) => { sockets.forEach((s) => s.destroy()); server.close(() => r()); })
  };
}
