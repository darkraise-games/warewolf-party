import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { request } from 'node:https';
import { remoteConfig } from './operator.mjs';
import { createManagement } from './management.mjs';
import { createVillageServer } from './transport.mjs';

test('Dedicated game and management listeners require distinct origins for remote operation', () => {
  assert.deepEqual(remoteConfig({}), {});
  assert.throws(() => remoteConfig({ VILLAGE_ADMIN_BIND: '127.0.0.1' }), /incomplete/);
  assert.throws(
    () =>
      remoteConfig({
        VILLAGE_GAME_ORIGIN: 'https://party.local',
        VILLAGE_ADMIN_ORIGIN: 'https://party.local:17972',
      }),
    /separate/,
  );
});

test('Compose operator password protects the dashboard and actions on the private port', async (t) => {
  const password = randomBytes(32).toString('hex');
  const digest = createHash('sha256').update(password).digest('hex');
  assert.throws(() => createManagement({}, undefined, ''), /digest/);
  let active = true;
  const api = {
    snapshot: () => ({ active }),
    action: (value) => {
      active = value.enabled;
    },
  };
  const admin = createManagement(api, undefined, digest);
  admin.listen(0, '127.0.0.1');
  await once(admin, 'listening');
  t.after(() => admin.close());
  const origin = 'http://127.0.0.1:' + admin.address().port;
  const url = origin + '/state';
  const authorization = 'Basic ' + Buffer.from('operator:' + password).toString('base64');
  const headers = { origin, 'content-type': 'application/json' };
  const req = { method: 'POST', body: JSON.stringify({ enabled: false }) };
  assert.equal((await fetch(url, { ...req, headers })).status, 401);
  assert.equal(active, true);
  const read = await fetch(url, { headers: { authorization } });
  assert.deepEqual(await read.json(), { active: true });
  const result = await fetch(url, { ...req, headers: { ...headers, authorization } });
  assert.deepEqual(await result.json(), { active: false });
});

test('Standalone HTTPS dashboard supports a complete operator visit alongside the game', async (t) => {
  const openssl =
    process.platform === 'win32' && existsSync('C:/Program Files/Git/usr/bin/openssl.exe')
      ? 'C:/Program Files/Git/usr/bin/openssl.exe'
      : 'openssl';
  if (spawnSync(openssl, ['version']).error?.code === 'ENOENT') return t.skip('No OpenSSL CLI');
  const tmp = mkdtempSync(join(tmpdir(), 'hollow-dashboard-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const key = join(tmp, 'localhost.key'),
    cert = join(tmp, 'localhost.crt'),
    file = join(tmp, 'operator.sha256');
  const local = spawnSync(
    openssl,
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-days',
      '1',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { encoding: 'utf8' },
  );
  assert.equal(local.status, 0, local.stderr);
  const operator = randomBytes(32).toString('base64url');
  writeFileSync(file, createHash('sha256').update(operator).digest('hex'));
  const remote = remoteConfig({
    VILLAGE_GAME_ORIGIN: 'https://127.0.0.1',
    VILLAGE_ADMIN_ORIGIN: 'https://localhost',
    VILLAGE_CERTIFICATE: cert,
    VILLAGE_PRIVATE_KEY: key,
    VILLAGE_ADMIN_HASH_FILE: file,
  });
  const game = createVillageServer(tmp, { remote });
  const admin = createManagement(game.management, remote.admin);
  for (const server of [game, admin]) {
    server.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
  }
  writeFileSync(join(tmp, 'index.html'), 'Game');
  const visit = (server, path, body, cookie) =>
    new Promise((resolve, reject) => {
      const origin = server === admin ? remote.admin.origin : remote.game.origin;
      const headers = { host: new URL(origin).host, origin, 'content-type': 'application/json' };
      if (cookie) headers.cookie = cookie;
      const req = request(
        {
          host: '127.0.0.1',
          port: server.address().port,
          ca: readFileSync(cert),
          path,
          method: body ? 'POST' : 'GET',
          headers,
          agent: false,
        },
        (res) => {
          let data = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              data,
              cookie: res.headers['set-cookie']?.[0].split(';')[0],
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(body ? JSON.stringify(body) : undefined);
    });
  assert.equal((await visit(game, '/')).data, 'Game');
  assert.match((await visit(admin, '/')).data, /Operator sign-in/);
  const access = await visit(admin, '/login', { key: operator });
  assert.equal(access.status, 204);
  assert.ok(access.cookie);
  const panel = await visit(admin, '/', null, access.cookie);
  assert.match(panel.data, /Village management/i);
  const snapshot = await visit(admin, '/state', null, access.cookie);
  assert.equal(snapshot.status, 200);
  assert.deepEqual(JSON.parse(snapshot.data).rooms, []);
  assert.equal((await visit(admin, '/logout', {}, access.cookie)).status, 204);
  assert.match((await visit(admin, '/')).data, /Operator sign-in/);
});
