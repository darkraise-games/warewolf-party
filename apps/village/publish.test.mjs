import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { publish } from './publish.mjs';

test('game delivery skips identical files, updates changed builds and preserves unrelated files', async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'werewolf-publish-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const root = join(work, 'Games Test');
  const folder = join(root, 'Werewolf-Party', 'android');
  const apk = 'WerewolfLiesByFirelight-debug.apk';
  const target = join(folder, apk);
  mkdirSync(join(work, 'android'));
  await assert.rejects(publish('Android', work, root), /ENOENT/);
  assert.equal(existsSync(root), false);
  writeFileSync(join(work, 'android', apk), 'one');
  writeFileSync(join(work, 'android', 'stale.apk'), 'old');
  await publish('Android', work, root);
  assert.equal(readFileSync(target, 'utf8'), 'one');
  assert.equal(existsSync(join(folder, 'stale.apk')), false);

  writeFileSync(join(folder, 'notes.txt'), 'keep');
  utimesSync(target, 1234567890, 1234567890);
  const stamp = statSync(target).mtimeMs;
  await publish('Android', work, root);
  assert.equal(statSync(target).mtimeMs, stamp);
  writeFileSync(join(work, 'android', apk), 'two');
  await publish('Android', work, root);
  assert.equal(readFileSync(target, 'utf8'), 'two');
  assert.equal(readFileSync(join(folder, 'notes.txt'), 'utf8'), 'keep');
});
