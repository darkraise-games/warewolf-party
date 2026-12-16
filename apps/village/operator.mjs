import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function secureOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.origin !== value)
    throw Error('Specify an HTTPS origin without a path.');
  return url;
}

export function remoteConfig(env) {
  const game = env.VILLAGE_GAME_ORIGIN ? secureOrigin(env.VILLAGE_GAME_ORIGIN) : undefined;
  const admin = env.VILLAGE_ADMIN_ORIGIN ? secureOrigin(env.VILLAGE_ADMIN_ORIGIN) : undefined;
  if (!game && !admin) {
    if (
      env.VILLAGE_ADMIN_BIND ||
      env.VILLAGE_ADMIN_HASH_FILE ||
      env.VILLAGE_CERTIFICATE ||
      env.VILLAGE_PRIVATE_KEY
    )
      throw Error('Remote configuration is incomplete. Configure the HTTPS origins.');
    return {};
  }
  if (!game || (admin && admin.hostname === game.hostname))
    throw Error('Use separate hostnames for gameplay and administration.');
  const tls = {
    cert: readFileSync(env.VILLAGE_CERTIFICATE),
    key: readFileSync(env.VILLAGE_PRIVATE_KEY),
    minVersion: 'TLSv1.2',
  };
  if (!admin) return { game, tls };
  const digest = readFileSync(env.VILLAGE_ADMIN_HASH_FILE, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid administrator key digest.');
  return { game, tls, admin: { tls, origin: admin.origin, digest } };
}

const login = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Operator sign-in · The Hollow</title><link rel="icon" href="data:,">
<style>*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 55% 0,#363253,#10131f 74%);min-height:100vh;color:#fff0d5;display:grid;place-items:center;font:16px/1.55 system-ui,sans-serif}main{width:min(91%,440px);padding:32px;border:1px solid #675348;border-radius:22px;background:#191d2ef2;box-shadow:0 20px 90px #070c1f70}strong{font-size:12px;letter-spacing:.21em;color:#edbd79}h1{font:700 35px Georgia,serif;margin:8px 0}p{color:#bbbdd2;margin:8px 0 26px}input,button{display:block;width:100%;margin:10px 0 19px;padding:13px;border-radius:9px;font:inherit}input{background:#10131f;color:#fff;border:1px solid #575c77}button{background:#f4c37c;color:#191d2e;font-weight:bold;cursor:pointer;border:0}button:hover{background:#ffdda4}#error{color:#ffb5af;font-size:14px}svg{display:block;margin-bottom:22px}</style>
<main><svg viewBox="0 0 60 60" width="62" aria-hidden="true"><path fill="#efbe74" d="M40 5A24 24 0 1 0 55 39Q21 44 40 5"/><path fill="#85d9c0" d="M32 50 44 29 56 50H32M44 9l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/></svg><strong>THE HOLLOW</strong><h1>Operator sign-in</h1><p>Manage village rooms, player reports and matchmaking.</p>
<form><label>Administrator key<input type="password" name="key" required maxlength="64" autocomplete="current-password"></label><button>Open dashboard</button><div id="error" role="alert"></div></form></main><script src="/login.js"></script></html>`;
function signin() {
  const form = document.querySelector('form');
  form.onsubmit = async (event) => {
    event.preventDefault();
    const error = document.getElementById('error');
    const key = form.elements.key.value.trim();
    form.reset();
    try {
      const response = await fetch('/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      if (response.ok) location.replace('/');
      else
        error.textContent =
          response.status === 429
            ? 'Too many attempts. Try again later.'
            : 'Sign-in failed. Check your administrator key.';
    } catch {
      error.textContent = 'Cannot reach the server.';
    }
  };
}

const cookie = '__Host-village';
const seconds = 8 * 3600;
const header = (id, age) =>
  cookie + '=' + id + '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + age;

export function operator({ digest }, now = Date.now) {
  const sessions = new Map();
  const attempts = new Map();
  const expected = Buffer.from(digest, 'hex');
  return function authorize(req, res, input) {
    const time = now();
    const id = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + '='))
      ?.slice(cookie.length + 1);
    for (const [key, session] of sessions)
      if (time >= session.end || time - session.last >= 30 * 60000) sessions.delete(key);
    const session = sessions.get(id);
    if (req.method === 'POST' && req.url === '/logout') {
      sessions.delete(id);
      res.setHeader('Set-Cookie', header('', 0));
      res.writeHead(204).end();
      return false;
    }
    if (req.method === 'POST' && req.url === '/login') {
      const ip = req.socket.remoteAddress;
      for (const [key, bucket] of attempts) if (time >= bucket.until) attempts.delete(key);
      if (!attempts.has(ip) && attempts.size < 2048)
        attempts.set(ip, { count: 0, until: time + 60000 });
      const bucket = attempts.get(ip);
      if (!bucket || ++bucket.count > 8) {
        res.writeHead(429, { 'Retry-After': '60' }).end();
        return false;
      }
      const key = input?.key;
      if (
        typeof key !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(key) ||
        !timingSafeEqual(expected, createHash('sha256').update(key).digest())
      ) {
        res.writeHead(401).end();
        return false;
      }
      attempts.delete(ip);
      sessions.delete(id);
      if (sessions.size >= 16) sessions.delete(sessions.keys().next().value);
      const sid = randomBytes(32).toString('base64url');
      sessions.set(sid, { last: time, end: time + seconds * 1000 });
      res.setHeader('Set-Cookie', header(sid, seconds));
      res.writeHead(204).end();
      return false;
    }
    if (session) {
      if (req.url !== '/state' || req.method !== 'GET') session.last = time;
      return true;
    }
    if (req.method === 'GET' && req.url === '/')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(login);
    else if (req.method === 'GET' && req.url === '/login.js')
      res
        .writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' })
        .end('(' + signin.toString() + ')()');
    else res.writeHead(401).end();
    return false;
  };
}

export function remoteDashboard() {
  const logout = document.createElement('button');
  logout.textContent = 'Sign out';
  logout.onclick = async () => {
    const r = await fetch('/logout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    if (r.ok) location.replace('/');
  };
  document.querySelector('header').append(logout);
  return async (path, init) => {
    const response = await fetch(path, init);
    if (response.status === 401) location.replace('/');
    return response;
  };
}
