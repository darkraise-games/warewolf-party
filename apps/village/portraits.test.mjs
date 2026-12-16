import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { catalog } from './room.mjs';

test('every playable role has one local portrait in the source tree', () => {
  const folder = new URL('../../assets/portraits/', import.meta.url);
  const names = catalog.roles.map(({ id }) => id.toLowerCase() + '.png').sort();
  assert.deepEqual(
    readdirSync(folder)
      .filter((name) => name.endsWith('.png'))
      .sort(),
    names,
  );
  for (const name of names) {
    const image = readFileSync(new URL(name, folder));
    assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', name);
    assert.ok(image.readUInt32BE(16) > 0 && image.readUInt32BE(20) > 0, name);
  }
});
