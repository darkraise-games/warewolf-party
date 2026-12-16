import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { html, dashboard } from './dashboard.mjs';
import { operator, remoteDashboard, secureOrigin } from './operator.mjs';

// A port published on Docker host loopback arrives from the bridge inside
// the container. Require the installation password for this listener.
function localOperator(digest) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid local operator digest.');
  const expected = Buffer.from(digest, 'hex');
  return (req, res) => {
    const header = req.headers.authorization || '';
    if (header.startsWith('Basic ')) {
      const value = Buffer.from(header.slice(6), 'base64').toString('utf8');
      if (
        value.startsWith('operator:') &&
        timingSafeEqual(createHash('sha256').update(value.slice(9)).digest(), expected)
      )
        return true;
    }
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Werewolf: Lies by Firelight operator"' }).end();
    return false;
  };
}

export function createManagement(api, remote, localDigest = undefined) {
  const container = localDigest !== undefined;
  if (container && remote) throw Error('Choose one management listener.');
  const authorize = container ? localOperator(localDigest) : remote ? operator(remote) : null;
  const destination = remote ? secureOrigin(remote.origin) : null;
  const server = remote ? httpsServer(remote.tls) : createServer();
  server.on('request', async (req, res) => {
    const host = destination?.host ?? '127.0.0.1:' + server.address().port;
    const origin = destination?.origin ?? 'http://' + host;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (
      (!remote && !container && req.socket.remoteAddress !== '127.0.0.1') ||
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] &&
        !['same-origin', 'none'].includes(req.headers['sec-fetch-site']) &&
        !(remote && req.method === 'GET' && req.url === '/'))
    )
      return res.writeHead(403).end();
    let input;
    if (req.method === 'POST') {
      if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json')
        return res.writeHead(403).end();
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > 1024) return res.writeHead(413).end();
          chunks.push(chunk);
        }
        input = JSON.parse(Buffer.concat(chunks).toString());
      } catch {
        return res.writeHead(400).end();
      }
    } else if (req.method !== 'GET') return res.writeHead(405).end();
    if (authorize && !authorize(req, res, input)) return;
    if (req.method === 'GET' && req.url === '/')
      return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    if (req.method === 'GET' && req.url === '/dashboard.js') {
      const request = remote ? '(' + remoteDashboard.toString() + ')()' : '';
      return res
        .writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        .end('(' + dashboard.toString() + ')(' + request + ')');
    }
    if (req.url !== '/state') return res.writeHead(404).end();
    if (req.method === 'POST') {
      try {
        api.action(input);
      } catch {
        return res.writeHead(400).end();
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(api.snapshot()));
  });
  return server;
}
