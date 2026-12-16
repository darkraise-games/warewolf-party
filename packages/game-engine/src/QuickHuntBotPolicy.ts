import { requireValue, type QuickHuntSnapshot, type QuickHuntCommand } from '@warewolf-party/shared';

export function chooseQuickHuntBotCommand(view: QuickHuntSnapshot, random: () => number): QuickHuntCommand | null {
  const choices = view.match.players.filter(player => player.id !== view.myPlayerId).map(player => player.id);
  const phase = view.match.phase;
  if (!((phase === 'night' && view.myRole === 'scout' && !view.scoutSubmitted) || (phase === 'voting' && !view.voted))) return null;
  const sample = random(); if (!Number.isFinite(sample) || sample < 0 || sample >= 1) throw new Error('Invalid bot randomness');
  const targetId = requireValue(choices[Math.floor(sample * choices.length)]);
  return { mode: 'quick-hunt', version: 1, matchId: view.match.id, phaseRevision: view.phaseRevision, commandId: `bot:${view.myPlayerId}:${view.phaseRevision}`, type: phase === 'night' ? 'scout' : 'vote', targetId };
}
