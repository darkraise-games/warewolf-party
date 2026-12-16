import { Village } from './room.mjs';
import { suspect, reply } from './council.mjs';
import { chooseBotCommand } from '@warewolf-party/game-engine';
import { performance } from 'node:perf_hooks';

// Treat the first seat like a player who hears public statements, never the deal.
// The other seats are controlled by the live room and its normal bot policy.
function simulate(seats, difficulty, seed, deck) {
  let seedState = seed;
  const rng = () => {
    let x = (seedState = (seedState + 0x6d2b79f5) >>> 0);
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const game = new Village('BALANCE', { solo: true, seats, deck, difficulty }, rng);
  game.join('Aster');
  game.handle('p0', { match: 1, type: 'start' });

  for (let steps = 0; steps < 150; steps++) {
    const v = game.view('p0');
    if (v.winResult)
      return { village: v.winResult.winningTeam === 'VILLAGE', round: v.round, steps };
    const send = (m) => game.handle('p0', { ...m, match: 1, rev: v.phaseRevision });
    if (v.phase === 'DAY_DISCUSSION' && v.alive.includes('p0')) {
      const line = reply(v, game.history, rng, difficulty);
      if (line && ['expose', 'clear', 'defend', 'promise', 'accuse'].includes(line.kind))
        send({ type: 'say', kind: line.kind, target: line.target });
    }
    if (v.actionRequired) {
      const a = game.snapshot('p0').actions[0];
      let pick;
      if (v.phase === 'DAY_VOTING')
        pick = suspect(v, game.history, v.legalTargetIds, rng, difficulty);
      else if (v.quick) pick = a.ids[Math.floor(rng() * a.ids.length)];
      else
        pick = chooseBotCommand(
          { ...game.raw('p0'), myPlayer: { ...v.myPlayer, isBot: true } },
          rng,
        )?.targetId;
      if (pick) send({ type: 'act', action: a.label, targets: [pick] });
    }
    send({ type: 'next' });
  }
  throw Error('Unfinished match at seed ' + seed + ' / ' + deck + ' / ' + seats + ' seats');
}

const count = Number(process.argv[2] ?? 25);
if (!Number.isInteger(count) || count < 1 || count > 1000)
  throw Error('Choose 1 to 1000 deals per setup');
const started = performance.now();
const summary = [];
for (const seats of [3, 5, 6, 8, 12])
  for (const difficulty of [0, 1, 2]) {
    const deck = seats < 6 ? 'quick' : 'classic';
    const games = Array.from({ length: count }, (_, n) => simulate(seats, difficulty, n + 1, deck));
    summary.push({
      deck,
      seats,
      difficulty,
      matches: count,
      villageWins: games.filter((g) => g.village).length,
      meanDays: Number((games.reduce((a, g) => a + g.round, 0) / count).toFixed(2)),
      maxDays: Math.max(...games.map((g) => g.round)),
    });
  }
console.table(summary);
console.log(
  'Completed ' +
    summary.length * count +
    ' matches in ' +
    Math.round(performance.now() - started) +
    ' ms',
);
