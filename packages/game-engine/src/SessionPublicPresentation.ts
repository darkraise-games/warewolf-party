import { GamePhase, GameStatus, PublicMatchPresentationSchema, PublicPresentationStateSchema, legacyCharacterVariant, type PublicCue, type PublicPresentationState } from '@warewolf-party/shared';

import type { SessionSavedState } from './GameSession';

function cue(state: SessionSavedState): PublicCue | null {
  if (state.manualPause) return null;
  const phase = state.game.phase;
  let clip: PublicCue['clip'], caption: string;
  if (state.game.status === GameStatus.ABANDONED) { clip = 'closed'; caption = 'This party has ended.'; }
  else if (phase === GamePhase.GAME_OVER) { clip = 'results'; caption = 'The match has finished. Review the results.'; }
  else if (phase === GamePhase.DAY_DISCUSSION) { clip = 'discussion'; caption = 'Day begins. Discuss what happened and listen to the village.'; }
  else if (phase === GamePhase.DAY_VOTING) { clip = 'voting'; caption = 'Voting begins. Choose a suspect or abstain.'; }
  else if (phase === GamePhase.HUNTER_SHOT) { clip = 'decision'; caption = 'A final decision is pending. Please wait.'; }
  else if ([GamePhase.NIGHT, GamePhase.WITCH_ACTION, GamePhase.CUPID_LINK].includes(phase)) { clip = 'night'; caption = 'Night begins. Make your choices privately.'; }
  else if ([GamePhase.SETUP, GamePhase.NIGHT_0].includes(phase)) { clip = 'opening'; caption = 'Check your role privately. Keep your screen discreet.'; }
  else return null;
  return { id: `${state.game.id}:${state.phaseRevision}:${clip}`, clip, caption };
}

export function projectSessionPublicPresentation(state: SessionSavedState, previous?: PublicPresentationState, speaker: 'host' | 'display' | 'none' = 'host') {
  if (previous) PublicPresentationStateSchema.parse(previous);
  const content = {
    version: 1 as const, matchId: state.game.id, mode: 'classic' as const,
    phaseRevision: state.phaseRevision, phase: state.game.phase, status: state.game.status, round: state.game.round,
    deadlineAt: state.manualPause ? null : state.deadlineAt, paused: !!state.manualPause, speaker,
    players: state.game.players.map(player => ({
      id: player.id, name: player.displayName ?? player.username, seat: player.position,
      isAlive: player.isAlive, isConnected: player.isConnected, isReady: player.isReady, isBot: player.isBot === true,
      avatarIndex: player.position % 12, characterVariant: player.characterVariant ?? legacyCharacterVariant(player.id),
      ...(player.characterPreset ? { characterPreset: player.characterPreset } : {}),
      ...(player.characterLook ? { characterLook: player.characterLook } : {}),
      publicRole: !player.isAlive && state.game.config.revealRoleOnDeath ? player.role : null,
    })).sort((a, b) => a.seat - b.seat),
    publishedTally: state.lastVote ? state.lastVote.tally.map(item => ({ playerId: item.playerId, voteCount: item.voteCount })) : null,
    announcements: state.announcements.slice(-10).map(item => ({ type: item.type, message: item.message.slice(0, 500) })),
    cue: cue(state), winningTeam: state.game.status === GameStatus.COMPLETED ? state.winResult?.winningTeam ?? null : null,
  };
  const fingerprint = JSON.stringify(content);
  const sameMatch = previous?.matchId === state.game.id;
  const revision = sameMatch && previous ? previous.revision + (previous.fingerprint === fingerprint ? 0 : 1) : 1;
  const presentation = PublicMatchPresentationSchema.parse({ ...content, publicRevision: revision });
  const next = PublicPresentationStateSchema.parse({ version: 1, matchId: state.game.id, revision, fingerprint });
  return { presentation, state: next };
}
