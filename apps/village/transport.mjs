import { community } from './community.mjs';
import { createServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { WebSocketServer } from 'ws';
import { attachAuthority } from './authority.mjs';

export function createVillageServer(webRoot = null, options = {}) {
  const types = {
    '.webmanifest': 'application/manifest+json',
    '.js': 'text/javascript',
    '.wasm': 'application/wasm',
    '.pck': 'application/octet-stream',
    '.html': 'text/html',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
  };
  const remote = options.remote;
  const server = remote?.tls ? httpsServer(remote.tls) : createServer();
  server.on('request', async (req, res) => {
    if (remote?.game && req.headers.host !== remote.game.host) return res.writeHead(403).end();
    const file = req.url === '/' ? 'index.html' : req.url.split('?')[0].slice(1);
    if (webRoot && (file === 'local.js' || /^index[\w.\-]*$/.test(file)) && types[extname(file)]) {
      try {
        const data = await readFile(resolve(webRoot, file));
        res.writeHead(200, { 'Content-Type': types[extname(file)] });
        res.end(data);
        return;
      } catch {}
    }
    res.writeHead(404);
    res.end();
  });
  const sockets = new WebSocketServer({
    server,
    maxPayload: 4096,
    verifyClient: ({ origin, req }) =>
      remote?.game
        ? req.headers.host === remote.game.host && (!origin || origin === remote.game.origin)
        : !origin ||
          origin === 'null' ||
          ['http://', 'https://'].some((p) => origin === p + req.headers.host),
  });
  return attachAuthority(
    server,
    sockets,
    community(options),
    (n) => randomBytes(n).toString('hex'),
    options,
  );
}
