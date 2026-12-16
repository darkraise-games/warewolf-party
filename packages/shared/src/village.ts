import {
  legacyCharacterVariant,
  type CharacterVariant,
  type CharacterGaze,
  type CharacterPose,
} from './appearance';
import type { CharacterLook } from './characterLook';
import type { CharacterPresetSelection } from './characterPresets';
import { GamePhase, GameStatus, type Role } from './enums';
import type { SessionSnapshot } from './session';

export interface VillagePublicPlayer {
  characterPreset?: CharacterPresetSelection;
  characterLook?: CharacterLook;
  characterPose?: CharacterPose;
  characterGaze?: CharacterGaze;
  id: string;
  name: string;
  seat: number;
  isAlive: boolean;
  isConnected: boolean;
  isReady: boolean;
  isBot: boolean;
  avatarIndex: number;
  characterVariant: CharacterVariant;
  publicRole: Role | null;
}

export interface VillagePublicView {
  matchId: string;
  phase: GamePhase;
  round: number;
  revision: number;
  phaseRevision: number;
  players: VillagePublicPlayer[];
  announcements: Array<{ type: string; message: string }>;
  publishedTally: Array<{ playerId: string; voteCount: number }> | null;
}

export type VillageSnapshotInput = Pick<
  SessionSnapshot,
  'game' | 'revision' | 'phaseRevision' | 'announcements'
> & {
  votes: Pick<SessionSnapshot['votes'], 'isRevealed' | 'tally'>;
};

export function buildVillagePublicView(snapshot: VillageSnapshotInput): VillagePublicView {
  const { game } = snapshot;
  return {
    matchId: game.id,
    phase: game.phase,
    round: game.round,
    revision: snapshot.revision,
    phaseRevision: snapshot.phaseRevision,
    players: game.players
      .map((player) => ({
        id: player.id,
        name: player.displayName ?? player.username,
        seat: player.position,
        isAlive: player.isAlive,
        isConnected: player.isConnected,
        isReady: player.isReady,
        isBot: player.isBot === true,
        avatarIndex: player.position % 12,
        characterVariant: player.characterVariant ?? legacyCharacterVariant(player.id),
        ...(player.characterLook === undefined ? {} : { characterLook: player.characterLook }),
        ...(player.characterPreset === undefined
          ? {}
          : { characterPreset: player.characterPreset }),
        ...(player.characterGaze === undefined ? {} : { characterGaze: player.characterGaze }),
        ...(player.characterPose === undefined ? {} : { characterPose: player.characterPose }),
        publicRole:
          game.status === GameStatus.COMPLETED || (!player.isAlive && game.config.revealRoleOnDeath)
            ? player.role
            : null,
      }))
      .sort((a, b) => a.seat - b.seat),
    announcements: snapshot.announcements.map((item) => ({
      type: item.type,
      message: item.message,
    })),
    publishedTally:
      snapshot.votes.isRevealed && snapshot.votes.tally
        ? snapshot.votes.tally.map((item) => ({
            playerId: item.playerId,
            voteCount: item.voteCount,
          }))
        : null,
  };
}

export function layoutVillageSeats(
  players: readonly VillagePublicPlayer[],
  viewport: { width: number; height: number },
): Array<{ playerId: string; x: number; y: number; depth: number }> {
  if (![viewport.width, viewport.height].every((value) => Number.isFinite(value) && value > 0))
    throw new Error('Village viewport must have positive dimensions.');
  const radiusX = viewport.width < viewport.height ? 0.38 : 0.34;
  return [...players]
    .sort((a, b) => a.seat - b.seat)
    .map((player) => {
      const angle = -Math.PI / 2 + ((player.seat % 12) * Math.PI) / 6;
      const x = 0.5 + radiusX * Math.cos(angle),
        y = 0.55 + 0.27 * Math.sin(angle);
      return { playerId: player.id, x, y, depth: y };
    });
}
