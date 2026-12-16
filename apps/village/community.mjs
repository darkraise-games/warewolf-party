import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const nonce = () => randomBytes(16).toString('hex');
import { communityCore } from './community-core.mjs';
export function community({ file, rankKey } = {}) {
  const ranked = typeof rankKey === 'string' && rankKey.length >= 32;
  return communityCore({
    ranked,
    hash,
    nonce,
    load: () => (file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null),
    save: file
      ? (data) => {
          writeFileSync(file + '.tmp', JSON.stringify(data), { mode: 0o600 });
          renameSync(file + '.tmp', file);
        }
      : null,
    admit(challenge, pass) {
      if (typeof pass !== 'string') throw Error('Sign in to play ranked.');
      const [body, sig, extra] = pass.split('.');
      const valid = createHmac('sha256', rankKey).update(body).digest('base64url');
      if (
        extra !== undefined ||
        !/^[\w-]{43}$/.test(sig ?? '') ||
        !timingSafeEqual(Buffer.from(valid), Buffer.from(sig))
      )
        throw Error('Invalid ranked pass.');
      const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (
        claims.challenge !== challenge ||
        !Number.isSafeInteger(claims.until) ||
        claims.until < Date.now() ||
        !claims.id ||
        !claims.name
      )
        throw Error('Ranked pass expired.');

      return { id: hash('account:' + claims.id), name: String(claims.name).slice(0, 24) };
    },
  });
}
