const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Simulator } = require('./simulator');

function createServer() {
  const sessions = new Map();
  let counter = 0;
  return http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        if (!['GET', 'POST'].includes(req.method)) return send(405, { error: 'Unsupported method' });
        if (req.method === 'POST' && req.headers.origin !== `http://${req.headers.host}`) return send(403, { error: 'Same-origin mutation required' });
        let sessionId = /(?:^|; )botlord=(\d+)/.exec(req.headers.cookie || '')?.[1];
        if (!sessions.has(sessionId)) {
          sessionId = String(++counter);
          if (sessions.size >= 32) sessions.delete(sessions.keys().next().value);
          sessions.set(sessionId, new Simulator());
          res.setHeader('Set-Cookie', `botlord=${sessionId}; HttpOnly; SameSite=Strict; Path=/`);
        }
        const engine = sessions.get(sessionId);
        if (req.method === 'GET') {
          if (!['/api/state', '/api/export'].includes(url.pathname)) return send(404, { error: 'Unknown operation' });
          return send(200, engine.state());
        }
        if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'Expected application/json' });
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (Buffer.byteLength(raw) > 8192) return send(413, { error: 'Body exceeds 8192 bytes' });
        }
        let input;
        try {
          input = JSON.parse(raw);
          if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
        } catch {
          return send(400, { error: 'Expected a JSON object' });
        }
        if (url.pathname === '/api/submit') {
          const result = engine.submit(input);
          return send(result.errors ? 422 : 200, result);
        }
        if (url.pathname === '/api/rotate') return send(200, { state: engine.rotate() });
        if (url.pathname === '/api/advance') return send(200, { state: engine.advance(input.seconds) });
        if (url.pathname === '/api/reset') {
          engine.reset();
          return send(200, { state: engine.state() });
        }
        return send(404, { error: 'Unknown operation' });
      }
      if (req.method !== 'GET') return send(405, { error: 'Unsupported method' });
      const files = {
        '/': 'index.html',
        '/styles.css': 'styles.css',
        '/workspace.css': 'workspace.css',
        '/evidence.css': 'evidence.css',
        '/responsive.css': 'responsive.css',
        '/app.js': 'app.js',
        '/api.js': 'api.js',
        '/workspace.js': 'workspace.js',
        '/details.js': 'details.js'
      };
      const file = files[url.pathname];
      if (!file) return send(404, { error: 'Asset not found' });
      const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
      const body = await fs.readFile(path.join(__dirname, '..', 'public', file));
      res.writeHead(200, { 'Content-Type': `${types[path.extname(file)]}; charset=utf-8` });
      res.end(body);
    } catch (error) {
      send(400, { error: error.message });
    }
  });
}

module.exports = { createServer };
