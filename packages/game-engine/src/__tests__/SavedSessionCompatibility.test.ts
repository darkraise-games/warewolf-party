import { readFileSync } from 'node:fs';

import { requireValue } from '@warewolf-party/shared';
import { describe, expect, it } from 'vitest';

import { GameSession, type SessionSavedState } from '../GameSession';

const fixtures = JSON.parse(
  readFileSync(new URL('./fixtures/pre-expansion-sessions.json', import.meta.url), 'utf8'),
) as Record<string, SessionSavedState>;

describe('pre-expansion persisted sessions', () => {
  it.each(Object.keys(fixtures))(
    'restores the frozen %s assignment and accepted effects',
    (preset) => {
      const saved = requireValue(fixtures[preset]);
      const restored = GameSession.restore(saved).exportState();
      for (const key of [
        'game',
        'receipts',
        'privateResults',
        'witchPotions',
        'protectionHistory',
        'lovers',
        'pendingHunterShot',
        'deadlineAt',
      ] as const)
        expect(restored[key]).toEqual(saved[key]);
      for (const receipt of saved.receipts) {
        if (receipt.command.type === 'ready') continue;
        expect(
          GameSession.restore(saved).dispatch(receipt.playerId, receipt.command, saved.lastNow),
        ).toMatchObject({ ok: true, duplicate: true });
      }
    },
  );
});
