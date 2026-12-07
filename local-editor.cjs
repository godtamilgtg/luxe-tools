const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { PresenceService } = require('./dist-electron/electron/presence');
const { PresetStore } = require('./dist-electron/electron/presets');

const port = 47361;
const host = '127.0.0.1';
const origin = 'http://' + host + ':' + port;
const presence = new PresenceService();
const presets = new PresetStore(path.join(process.env.APPDATA, 'LUXE TOOLS', 'presets.json'));
const root = path.join(__dirname, 'dist-renderer');
const files = new Map();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace("connect-src 'none'", "connect-src 'self'")
  .replace('<script type="module"', '<script src="/bridge.js"></script><script type="module"');
files.set('/', ['text/html', html]);
files.set('/bridge.js', ['text/javascript', fs.readFileSync(path.join(__dirname, 'local-bridge.js'))]);
for (const name of fs.readdirSync(path.join(root, 'assets'))) {
  files.set('/assets/' + name, [name.endsWith('.css') ? 'text/css' : 'text/javascript', fs.readFileSync(path.join(root, 'assets', name))]);
}
const methods = new Map([
  ['status', () => presence.getStatus()], ['start', d => presence.start(d)],
  ['update', d => presence.update(d)], ['stop', () => presence.stop()],
  ['list', () => presets.list()], ['save', (n, d) => presets.save(n, d)],
  ['rename', (id, n) => presets.rename(id, n)], ['remove', id => presets.remove(id)]
]);
http.createServer(async (req, res) => {
  function reply(code, type, body) {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  }
  if (req.headers.host !== host + ':' + port) return reply(403, 'text/plain', 'Invalid host');
  const file = files.get(req.url);
  if (req.method === 'GET' && file) return reply(200, ...file);
  if (req.method !== 'POST' || req.url !== '/api' || req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return reply(403, 'text/plain', 'Forbidden');
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 16384) return reply(413, 'text/plain', 'Request too large');
    }
    const { method, args } = JSON.parse(body);
    if (!methods.has(method) || !Array.isArray(args)) return reply(400, 'text/plain', 'Invalid request');
    reply(200, 'application/json', JSON.stringify(await methods.get(method)(...args)));
  } catch {
    reply(400, 'text/plain', 'Request failed');
  }
}).listen(port, host);
