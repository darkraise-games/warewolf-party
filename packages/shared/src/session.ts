import { z } from 'zod';

import type { CharacterVariant } from './appearance';
import { CharacterLookSchema, type CharacterLook } from './characterLook';
import { CharacterPresetSelectionSchema, type CharacterPresetSelection } from './characterPresets';
import { NightActionType, Role, Team } from './enums';
import { LobbyConfigurationSchema } from './lobbySettings';
import type { MatchTimelineEntry } from './timeline';
import type { GameConfig, GameSettings, GameState, NightAction, WinResult } from './types';

export const SESSION_ROLES = [
  Role.VILLAGER,
  Role.WEREWOLF,
  Role.SEER,
  Role.DOCTOR,
  Role.HUNTER,
  Role.WITCH,
  Role.CUPID,
  Role.TANNER,
  Role.GUARD,
  Role.KNIGHT,
  Role.IDIOT,
  Role.FORTUNE_TELLER,
  Role.DEFENDER,
  Role.ELDER,
  Role.WOLF_CUB,
  Role.BEAUTY_WEREWOLF,
  Role.ALPHA_WEREWOLF,
  Role.WHITE_WEREWOLF,
  Role.LITTLE_GIRL,
  Role.CURSED_VILLAGER,
  Role.VIGILANTE,
  Role.FOOL,
  Role.MILLER,
  Role.DISEASED_VILLAGER,
] as const;
export type SessionRole = (typeof SESSION_ROLES)[number];
export type SessionConfig = GameConfig;
export const PRACTICE_SETTINGS: GameSettings = {
  nightDuration: 20,
  dayDiscussionDuration: 15,
  dayVotingDuration: 20,
  night0Duration: 20,
  gracePeriod: 60,
};

export interface SessionIdentity {
  characterPreset?: CharacterPresetSelection;
  characterLook?: CharacterLook;
  characterVariant?: CharacterVariant;
  id: string;
  username: string;
  displayName?: string | null;
  avatar?: string | null;
}

export interface CreateSessionOptions {
  id: string;
  code: string;
  host: SessionIdentity;
  now: number;
  config?: Partial<SessionConfig>;
  settings?: Partial<GameSettings>;
}

const envelope = {
  commandId: z.string().min(1).max(128),
  matchId: z.string().min(1).max(128),
  phaseRevision: z.number().int().nonnegative(),
};
const target = z.string().min(1).max(128).nullable();

export const WitchDecisionSchema = z.discriminatedUnion('potion', [
  z.object({ potion: z.literal('heal'), targetId: z.string().min(1).max(128).optional() }).strict(),
  z.object({ potion: z.literal('skip') }).strict(),
  z.object({ potion: z.literal('poison'), targetId: z.string().min(1).max(128) }).strict(),
]);
export type WitchDecision = z.infer<typeof WitchDecisionSchema>;
export const PackTargetsSchema = z
  .tuple([target, target])
  .refine(
    ([first, second]) => first === null || second === null || first !== second,
    'Pack targets must be distinct',
  );
export interface SessionPackState {
  attackSlots: 0 | 1 | 2;
  attackSuppressed?: boolean;
  decision: { targetIds: [string | null, string | null] } | null;
  legalTargetIds?: string[];
}
export interface SessionBeautyState {
  charmAvailable: boolean;
  decision: { targetId: string | null } | null;
  linkedPlayerId: string | null;
  legalTargetIds: string[];
}
export interface SessionAlphaState {
  conversionAvailable: boolean;
  decision: { targetId: string | null } | null;
  convertedPlayerId: string | null;
  legalTargetIds: string[];
}
export interface SessionWhiteState {
  objective: 'last-survivor';
  extraKillAvailable: boolean;
  decision: { targetId: string | null } | null;
  legalTargetIds: string[];
}
export interface SessionLookoutState {
  decision: { peek: boolean } | null;
}
export { isPackRole, isWolfNature } from './roleNature';
export const CupidTargetsSchema = z
  .tuple([z.string().min(1).max(128), z.string().min(1).max(128)])
  .refine((ids) => ids[0] !== ids[1], 'Cupid targets must be distinct')
  .nullable();
export const CupidDecisionSchema = z.object({ targetIds: CupidTargetsSchema }).strict();
export type CupidDecision = z.infer<typeof CupidDecisionSchema>;
export const FortuneTargetsSchema = z
  .tuple([z.string().min(1).max(128), z.string().min(1).max(128)])
  .refine((ids) => ids[0] !== ids[1], 'Fortune Teller targets must be distinct')
  .nullable();
export interface SessionFortuneState {
  decision: { targetIds: z.infer<typeof FortuneTargetsSchema> } | null;
}
export interface SessionCupidState {
  decision: CupidDecision | null;
  resolved: boolean;
}
export interface SessionLoverState {
  partnerId: string;
  objective: 'team' | 'last-pair';
}
export interface SessionLovers {
  playerIds: [string, string];
  objective: 'team' | 'last-pair';
}

export const sessionCommandSchema = z.union([
  z.discriminatedUnion('type', [
    z.object({ ...envelope, type: z.literal('ready'), ready: z.boolean() }).strict(),
    z
      .object({
        ...envelope,
        type: z.literal('select-character'),
        selection: CharacterPresetSelectionSchema,
      })
      .strict(),
    z
      .object({ ...envelope, type: z.literal('customize-character'), look: CharacterLookSchema })
      .strict(),
    z.object({ ...envelope, type: z.literal('start') }).strict(),
    ...(['pause-match', 'resume-match', 'advance-discussion'] as const).map((type) =>
      z.object({ ...envelope, type: z.literal(type) }).strict(),
    ),
    z
      .object({
        ...envelope,
        type: z.literal('vigilante-shot'),
        targetId: z.string().min(1).max(128).nullable(),
      })
      .strict(),
    z
      .object({
        ...envelope,
        type: z.literal('configure-lobby'),
        configuration: LobbyConfigurationSchema,
      })
      .strict(),
    z
      .object({
        ...envelope,
        type: z.literal('night-action'),
        actionType: z.enum([
          NightActionType.WEREWOLF_KILL,
          NightActionType.SEER_INVESTIGATE,
          NightActionType.DOCTOR_PROTECT,
          NightActionType.GUARD_PROTECT,
          NightActionType.DEFENDER_PROTECT,
        ]),
        targetId: target,
      })
      .strict(),
    z.object({ ...envelope, type: z.literal('vote'), targetId: target }).strict(),
    z.object({ ...envelope, type: z.literal('beauty-charm'), targetId: target }).strict(),
    z.object({ ...envelope, type: z.literal('alpha-convert'), targetId: target }).strict(),
    z.object({ ...envelope, type: z.literal('white-kill'), targetId: target }).strict(),
    z.object({ ...envelope, type: z.literal('lookout-peek'), peek: z.boolean() }).strict(),
    z
      .object({ ...envelope, type: z.literal('pack-attack'), targetIds: PackTargetsSchema })
      .strict(),
    z.object({ ...envelope, type: z.literal('hunter-shot'), targetId: target }).strict(),
    z
      .object({
        ...envelope,
        type: z.literal('knight-challenge'),
        targetId: z.string().min(1).max(128),
      })
      .strict(),
    z
      .object({ ...envelope, type: z.literal('cupid-link'), targetIds: CupidTargetsSchema })
      .strict(),
    z
      .object({ ...envelope, type: z.literal('fortune-check'), targetIds: FortuneTargetsSchema })
      .strict(),
  ]),
  z.discriminatedUnion('potion', [
    z
      .object({
        ...envelope,
        type: z.literal('witch-action'),
        potion: z.literal('heal'),
        targetId: z.string().min(1).max(128).optional(),
      })
      .strict(),
    z.object({ ...envelope, type: z.literal('witch-action'), potion: z.literal('skip') }).strict(),
    z
      .object({
        ...envelope,
        type: z.literal('witch-action'),
        potion: z.literal('poison'),
        targetId: z.string().min(1).max(128),
      })
      .strict(),
  ]),
]);

export type SessionCommand = z.infer<typeof sessionCommandSchema>;
export type SessionDecisionSlot = 'pack' | 'charm' | 'conversion' | 'betrayal';
export function sessionDecisionSlot(command: SessionCommand): SessionDecisionSlot | null {
  if (command.type === 'beauty-charm') return 'charm';
  if (command.type === 'alpha-convert') return 'conversion';
  if (command.type === 'white-kill') return 'betrayal';
  if (
    command.type === 'pack-attack' ||
    (command.type === 'night-action' && command.actionType === NightActionType.WEREWOLF_KILL)
  )
    return 'pack';
  return null;
}
export type SessionCommandError =
  | 'INVALID_COMMAND'
  | 'NOT_ADMITTED'
  | 'NOT_CONNECTED'
  | 'WRONG_MATCH'
  | 'BOT_CONTROLLED'
  | 'STALE_PHASE'
  | 'PHASE_EXPIRED'
  | 'WRONG_PHASE'
  | 'HOST_ONLY'
  | 'NOT_READY'
  | 'PLAYER_COUNT'
  | 'DEAD_PLAYER'
  | 'VOTE_UNAVAILABLE'
  | 'WRONG_ROLE'
  | 'INVALID_TARGET'
  | 'ALREADY_SUBMITTED'
  | 'COMMAND_CONFLICT'
  | 'INVALID_TIME'
  | 'POTION_UNAVAILABLE'
  | 'ABILITY_UNAVAILABLE'
  | 'MATCH_PAUSED';

export type SessionCommandResult =
  | { ok: true; commandId: string; duplicate: boolean; revision: number; phaseRevision: number }
  | {
      ok: false;
      commandId: string;
      code: SessionCommandError;
      message: string;
      revision: number;
      phaseRevision: number;
    };

export interface SessionVigilanteState {
  shotAvailable: boolean;
  decision: { targetId: string | null } | null;
  legalTargetIds: string[];
}
export type SessionPrivateResult =
  | {
      type: 'vigilante-shot';
      round: number;
      targetId: string | null;
      outcome: 'killed' | 'blocked' | 'skipped';
      recoil: boolean;
    }
  | { round: number; type: 'disease-triggered'; phaseRevision: number }
  | { round: number; type: 'peek'; playerIds: string[] }
  | { round: number; type: 'lookout-exposure'; playerId: string }
  | {
      round: number;
      type: 'conversion';
      targetId: string | null;
      outcome: 'converted' | 'blocked' | 'skipped';
    }
  | { round: number; type: 'converted'; source?: 'alpha' | 'cursed' }
  | {
      type: 'betrayal';
      round: number;
      targetId: string | null;
      outcome: 'killed' | 'blocked' | 'skipped';
    }
  | {
      round: number;
      type: 'charm';
      targetId: string | null;
      outcome: 'linked' | 'blocked' | 'skipped';
    }
  | { round: number; type: 'wolf-cub-death'; phaseRevision: number }
  | { round: number; type: 'elder-survival' }
  | { round: number; type: 'elder-execution'; voteRound: number }
  | {
      round: number;
      type: 'pair-investigation';
      targetIds: [string, string] | null;
      result: 'same' | 'different' | 'unavailable';
    }
  | { round: number; type: 'idiot-reveal'; voteRound: number }
  | { round: number; type: 'challenge'; targetId: string; deadPlayerIds: string[] }
  | { round: number; type: 'investigation'; targetId: string; team: Team | null }
  | { round: number; type: 'protection'; targetId: string | null; saved: boolean }
  | {
      round: number;
      type: 'attack';
      targetId: string | null;
      killed: boolean;
      targetIds?: string[];
      killedPlayerIds?: string[];
    }
  | {
      round: number;
      type: 'potion';
      potion: WitchDecision['potion'];
      targetId: string | null;
      saved: boolean;
    };

export interface SessionWitchState {
  healAvailable: boolean;
  poisonAvailable: boolean;
  attackVisible: boolean;
  attackedPlayerId: string | null;
  attackedPlayerIds?: string[];
  healTargetIds?: string[];
  canHeal: boolean;
  decision: WitchDecision | null;
}

export interface SessionSnapshot extends GameState {
  recentEvents?: MatchTimelineEntry[];
  timelinePartial?: boolean;
  paused?: boolean;
  pausedRemainingMs?: number;
  vigilante?: SessionVigilanteState;
  lookout?: SessionLookoutState;
  alpha?: SessionAlphaState;
  white?: SessionWhiteState;
  beauty?: SessionBeautyState;
  pack?: SessionPackState | null;
  elder?: { extraLifeAvailable: boolean } | null;
  villageAbilitiesSuppressed?: boolean;
  fortune?: SessionFortuneState | null;
  idiot?: { revealed: boolean } | null;
  knight?: { used: boolean } | null;
  cupid?: SessionCupidState | null;
  lover?: SessionLoverState | null;
  revealedLovers?: SessionLovers | null;
  witch?: SessionWitchState | null;
  revision: number;
  phaseRevision: number;
  voteRound: number;
  deadlineAt: number | null;
  privateResults: SessionPrivateResult[];
  werewolfPlayerIds: string[];
  legalTargetIds: string[];
  submittedAction: NightAction | null;
  winResult: WinResult | null;
}
