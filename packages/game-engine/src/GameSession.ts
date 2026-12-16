import {
  Edition,
  GameMode,
  GamePhase,
  GameStatus,
  NightActionType,
  Role,
  Team,
  TieBreakRule,
  VoteResult,
  WinCondition,
  SESSION_ROLES,
  PRACTICE_SETTINGS,
  sessionCommandSchema,
  CharacterVariantSchema,
  CharacterLookSchema,
  CharacterPresetSelectionSchema,
  getCharacterPreset,
  CHARACTER_PRESET_IDS,
  legacyCharacterVariant,
  resolveCharacterVariant,
  resolveCharacterGaze,
  resolveCharacterPose,
  CharacterAppearanceSchema,
  DeckPresetSchema,
  getDeckRoleCounts,
  deckHasRole,
  deckMinimumSeats,
  presetDefinition,
  normalizeDeckDefinition,
  MAX_DECK_SEATS,
  type DeckDefinition,
  isPackRole,
  isWolfNature,
  TIMER_DEFAULTS,
  WitchDecisionSchema,
  CupidDecisionSchema,
  FortuneTargetsSchema,
  type CreateSessionOptions,
  type Game,
  type GameAnnouncement,
  type GameSettings,
  type NightAction,
  type Player,
  type SessionCommand,
  type SessionCommandError,
  type SessionCommandResult,
  type SessionConfig,
  type SessionIdentity,
  type SessionPrivateResult,
  type SessionSnapshot,
  type Vote,
  type VoteResolution,
  type WinResult,
  type WitchDecision,
  type SessionWitchState,
  type CupidDecision,
  type SessionLovers,
  requireValue,
  type PublicPresentationState,
} from '@warewolf-party/shared';
import type {
  EffectiveCause,
  MatchTimelineEntry,
  TimelineCursor,
  TimelinePage,
} from '@warewolf-party/shared';

import { chooseBotCommand } from './BotPolicy';
import {
  alphaAvailable,
  alphaConversion,
  assignedRole,
  resolveAlphaConversion,
  validateAlphaState,
  type AlphaChoice,
} from './SessionAlpha';
import {
  beautyAvailable,
  beautyLink,
  resolveBeautyCharm,
  validateBeautyState,
  type BeautyChoice,
} from './SessionBeauty';
import { normalizeSavedSession, initialRole } from './SessionCompatibility';
import { normalizeComposition, sessionHasRole } from './SessionComposition';
import { validateCursedState, type CursedConversion } from './SessionCursed';
import { linkedDeathClosure } from './SessionDeathEffects';
import { validateDiseaseState, type DiseaseTrigger } from './SessionDisease';
import {
  packVictim,
  resolvePackDamage,
  validateElderState,
  type ElderExecution,
  type ElderSurvival,
} from './SessionElder';
import {
  resolvePairFinding,
  resolveSeerFinding,
  observedSeerTeam,
  observedTeam,
} from './SessionInvestigations';
import {
  lookoutDeath,
  lookoutExposed,
  validateLookoutState,
  type LookoutChoice,
} from './SessionLookout';
import {
  packAttackSlots,
  packVictims,
  frozenVictims,
  validatePackState,
  type WolfCubDeath,
} from './SessionPack';
import { projectSessionPublicPresentation } from './SessionPublicPresentation';
import {
  recordTimeline,
  recentPublicTimeline,
  timelineDecision,
  timelinePage,
  validateTimeline,
} from './SessionTimeline';
import {
  validateVigilanteState,
  vigilanteAvailable,
  type VigilanteChoice,
} from './SessionVigilante';
import {
  resolveWhiteKill,
  validateWhiteState,
  whiteTargets,
  type WhiteChoice,
} from './SessionWhite';

type Receipt = {
  playerId: string;
  command: SessionCommand;
  result: Extract<SessionCommandResult, { ok: true }>;
};

// This is an authority-only persistence record, never a client snapshot.
export interface SessionSavedState {
  timelineVersion?: 1;
  timeline?: MatchTimelineEntry[];
  nextTimelineSequence?: number;
  manualPause?: { pausedAt: number; remainingMs: number } | null;
  vigilanteChoices?: VigilanteChoice[];
  cursedConversions?: CursedConversion[];
  diseaseTrigger?: DiseaseTrigger;
  lookoutChoices?: LookoutChoice[];
  assignedRoles?: Array<{ playerId: string; role: Role }>;
  alphaChoices?: AlphaChoice[];
  whiteObjective?: { playerId: string; objective: 'last-survivor' };
  whiteChoices?: WhiteChoice[];
  beautyChoices?: BeautyChoice[];
  wolfCubDeath?: WolfCubDeath;
  elderSurvival?: ElderSurvival;
  elderExecution?: ElderExecution;
  fortuneChoices?: Array<{
    playerId: string;
    round: number;
    phaseRevision: number;
    targetIds: [string, string] | null;
  }>;
  idiotReveal?: {
    playerId: string;
    round: number;
    voteRound: number;
    phaseRevision: number;
    resolution: VoteResolution;
  } | null;
  version: 1 | 2;
  initialAssignments?: Array<{ playerId: string; role: Role }>;
  deckDefinition?: DeckDefinition;
  timelinePartial?: boolean;
  game: Game;
  revision: number;
  phaseRevision: number;
  voteRound: number;
  deadlineAt: number | null;
  phaseStartedAt: number;
  lastNow: number;
  actions: NightAction[];
  votes: Vote[];
  revoteCandidates: string[];
  lastVote: VoteResolution | null;
  protectionHistory: Array<{ playerId: string; round: number; targetId: string | null }>;
  privateResults: Array<{ playerId: string; results: SessionPrivateResult[] }>;
  announcements: GameAnnouncement[];
  winResult: WinResult | null;
  receipts: Receipt[];
  pendingHunterShot?: {
    playerId: string;
    after: 'night' | 'vote' | 'discussion';
    discussionRemainingMs?: number;
  } | null;
  knightChallenge?: {
    playerId: string;
    targetId: string;
    round: number;
    deadPlayerIds: string[];
  } | null;
  witchPotions?: { playerId: string; healAvailable: boolean; poisonAvailable: boolean } | null;
  pendingWitchNight?: {
    actions: NightAction[];
    attackedPlayerId: string | null;
    attackedPlayerIds?: string[];
    decision: WitchDecision | null;
  } | null;
  cupidSelection?: {
    playerId: string;
    decision: CupidDecision | null;
    resolved: boolean;
    openingPhaseRevision?: number;
  } | null;
  lovers?: SessionLovers | null;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
// Cosmetic draws have separate state so admission cannot advance gameplay randomness.
let appearanceSeed = Date.now() >>> 0;
const defaultAppearanceRandom = () => {
  appearanceSeed = (Math.imul(appearanceSeed, 1664525) + 1013904223) >>> 0;
  return appearanceSeed / 4294967296;
};
const activePhases = [
  GamePhase.NIGHT,
  GamePhase.DAY_DISCUSSION,
  GamePhase.DAY_VOTING,
  GamePhase.HUNTER_SHOT,
  GamePhase.WITCH_ACTION,
  GamePhase.CUPID_LINK,
];
const wolfVictim = packVictim;
const actionForRole = (role: Role | null): NightActionType | null => {
  switch (role) {
    case Role.WEREWOLF:
    case Role.WOLF_CUB:
    case Role.BEAUTY_WEREWOLF:
    case Role.ALPHA_WEREWOLF:
    case Role.WHITE_WEREWOLF:
      return NightActionType.WEREWOLF_KILL;
    case Role.SEER:
      return NightActionType.SEER_INVESTIGATE;
    case Role.DOCTOR:
      return NightActionType.DOCTOR_PROTECT;
    case Role.GUARD:
      return NightActionType.GUARD_PROTECT;
    case Role.DEFENDER:
      return NightActionType.DEFENDER_PROTECT;
    default:
      return null;
  }
};

export class GameSession {
  private state: SessionSavedState;

  constructor(
    options: CreateSessionOptions,
    private readonly random: () => number = Math.random,
    private appearanceRandom: () => number = defaultAppearanceRandom,
  ) {
    this.validateTime(options.now);
    this.validateIdentity(options.host);
    if (!options.id || options.id.length > 128 || !options.code)
      throw new Error('Invalid session identity');
    const config: SessionConfig = {
      edition: Edition.NORMAL,
      mode: GameMode.CLASSIC,
      minPlayers: 6,
      maxPlayers: 12,
      roles: [],
      tieBreakRule: TieBreakRule.REVOTE,
      revealRoleOnDeath: false,
      allowSelfHeal: true,
      allowBots: true,
      practice: false,
      deckPreset: 'classic',
      ...clone(options.config ?? {}),
    };
    normalizeComposition(config);
    const settings: GameSettings = {
      nightDuration: 90,
      night0Duration: 60,
      dayDiscussionDuration: 180,
      dayVotingDuration: 60,
      gracePeriod: 60,
      ...(config.practice ? PRACTICE_SETTINGS : {}),
      ...options.settings,
    };
    this.validateConfig(config, settings);
    const timestamp = new Date(options.now).toISOString();
    this.state = {
      version: 2,
      initialAssignments: [],
      deckDefinition:
        config.deckSelection?.kind === 'custom'
          ? normalizeDeckDefinition(config.deckSelection.definition)
          : presetDefinition(config.deckPreset ?? 'classic', config.maxPlayers),
      timelinePartial: false,
      timeline: [],
      nextTimelineSequence: 1,
      timelineVersion: 1,
      game: {
        id: options.id,
        code: options.code,
        hostId: options.host.id,
        status: GameStatus.LOBBY,
        phase: GamePhase.LOBBY,
        round: 0,
        config,
        settings,
        players: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      revision: 0,
      phaseRevision: 0,
      voteRound: 0,
      deadlineAt: null,
      phaseStartedAt: options.now,
      lastNow: options.now,
      actions: [],
      votes: [],
      revoteCandidates: [],
      lastVote: null,
      protectionHistory: [],
      privateResults: [],
      announcements: [],
      winResult: null,
      receipts: [],
      pendingHunterShot: null,
      witchPotions: null,
      pendingWitchNight: null,
      cupidSelection: null,
      lovers: null,
    };
    this.admit(options.host, options.now);
  }

  static restore(
    saved: SessionSavedState,
    random: () => number = Math.random,
    appearanceRandom: () => number = defaultAppearanceRandom,
  ): GameSession {
    saved = normalizeSavedSession(saved);
    const host = saved.game.players.find((player) => player.id === saved.game.hostId);
    if (!host || host.isBot) throw new Error('Saved host must be a human player');
    const session = new GameSession(
      {
        id: saved.game.id,
        code: saved.game.code,
        host,
        now: saved.lastNow,
        config: saved.game.config,
        settings: saved.game.settings,
      },
      random,
      () => 0,
    );
    // The temporary host is replaced by saved state and must not consume random draws.
    session.appearanceRandom = appearanceRandom;
    const ids = saved.game.players.map((player) => player.id);
    if (
      new Set(ids).size !== ids.length ||
      ids.length > saved.game.config.maxPlayers ||
      !Number.isSafeInteger(saved.revision) ||
      saved.revision < 0 ||
      !Number.isSafeInteger(saved.phaseRevision) ||
      saved.phaseRevision < 0 ||
      ![GamePhase.LOBBY, GamePhase.GAME_OVER, ...activePhases].includes(saved.game.phase)
    ) {
      throw new Error('Invalid saved session');
    }
    for (const player of saved.game.players) {
      session.validateIdentity(player);
      if (!CharacterAppearanceSchema.safeParse(player).success)
        throw new Error('Invalid saved character appearance (pose/gaze)');
      if (player.isBot !== undefined && typeof player.isBot !== 'boolean')
        throw new Error('Invalid saved bot identity');
      if (player.isBot && saved.game.config.allowBots !== true)
        throw new Error('Bots are disabled in this session');
      const unstartedCancellation =
        saved.game.status === GameStatus.ABANDONED && saved.game.round === 0;
      if (
        saved.game.phase !== GamePhase.LOBBY &&
        !unstartedCancellation &&
        (!SESSION_ROLES.includes(player.role as (typeof SESSION_ROLES)[number]) ||
          (!sessionHasRole(saved, requireValue(player.role)) &&
            !saved.alphaChoices?.some(
              (choice) => choice.targetId === player.id && choice.outcome === 'converted',
            ) &&
            !saved.cursedConversions?.some((proof) => proof.playerId === player.id)) ||
          player.team !==
            (player.role === Role.WHITE_WEREWOLF
              ? Team.WHITE_WEREWOLF
              : isPackRole(player.role)
                ? Team.WEREWOLF
                : player.role === Role.FOOL
                  ? Team.FOOL
                  : player.role === Role.TANNER
                    ? Team.TANNER
                    : Team.VILLAGE))
      ) {
        throw new Error('Invalid saved role');
      }
    }
    if (activePhases.includes(saved.game.phase)) {
      const pauseLimit =
        saved.game.phase === GamePhase.NIGHT
          ? saved.game.settings.nightDuration
          : saved.game.phase === GamePhase.DAY_DISCUSSION
            ? saved.game.settings.dayDiscussionDuration
            : saved.game.phase === GamePhase.DAY_VOTING
              ? saved.game.settings.dayVotingDuration
              : saved.game.phase === GamePhase.WITCH_ACTION
                ? TIMER_DEFAULTS.WITCH_ACTION
                : saved.game.phase === GamePhase.CUPID_LINK
                  ? TIMER_DEFAULTS.CUPID_LINK
                  : TIMER_DEFAULTS.HUNTER_SHOT;
      if (saved.manualPause && saved.manualPause.remainingMs > pauseLimit * 1000)
        throw new Error('Saved pause exceeds its phase duration');
      if (saved.manualPause) {
        if (
          saved.deadlineAt !== null ||
          saved.game.status !== GameStatus.IN_PROGRESS ||
          saved.game.config.allowBots === false ||
          !Number.isFinite(saved.manualPause.pausedAt) ||
          saved.manualPause.pausedAt < saved.phaseStartedAt ||
          saved.manualPause.pausedAt > saved.lastNow ||
          !Number.isFinite(saved.manualPause.remainingMs) ||
          saved.manualPause.remainingMs <= 0 ||
          saved.manualPause.remainingMs > 3600000
        )
          throw new Error('Invalid saved manual pause');
      } else {
        if (saved.deadlineAt === null) throw new Error('Active session has no deadline');
        session.validateTime(saved.deadlineAt);
      }
    } else if (saved.manualPause) throw new Error('Inactive session cannot be manually paused');
    const pending = saved.pendingHunterShot ?? null;
    const pendingActor =
      pending && saved.game.players.find((player) => player.id === pending.playerId);
    if (
      (saved.game.phase === GamePhase.HUNTER_SHOT) !== (pending !== null) ||
      (pending &&
        (!pendingActor ||
          pendingActor.isAlive ||
          pendingActor.role !== Role.HUNTER ||
          !['night', 'vote', 'discussion'].includes(pending.after) ||
          (pending.after === 'discussion'
            ? !Number.isSafeInteger(pending.discussionRemainingMs) ||
              requireValue(pending.discussionRemainingMs) < 0 ||
              requireValue(pending.discussionRemainingMs) >
                saved.game.settings.dayDiscussionDuration * 1000 ||
              !saved.knightChallenge?.deadPlayerIds.includes(pending.playerId) ||
              saved.knightChallenge.round !== saved.game.round
            : pending.discussionRemainingMs !== undefined) ||
          saved.game.status !== GameStatus.IN_PROGRESS))
    ) {
      throw new Error('Invalid pending Hunter decision');
    }
    validateAlphaState(saved);
    if (saved.game.round > 0) {
      const assignments = saved.game.players.map((player) => assignedRole(saved, player.id));
      if (
        saved.game.config.roles.reduce((total, entry) => total + entry.count, 0) !==
          assignments.length ||
        SESSION_ROLES.some(
          (role) =>
            assignments.filter((assigned) => assigned === role).length !==
            saved.game.config.roles
              .filter((entry) => entry.role === role)
              .reduce((total, entry) => total + entry.count, 0),
        )
      )
        throw new Error('Saved assignments disagree with configured roles');
    }
    session.validateWitchState(saved);
    session.validateCupidState(saved);
    session.validateProtectionState(saved, Role.GUARD, NightActionType.GUARD_PROTECT);
    session.validateProtectionState(saved, Role.DEFENDER, NightActionType.DEFENDER_PROTECT);
    session.validateInvestigationState(saved);
    session.validateKnightState(saved);
    session.validateIdiotState(saved);
    session.validateFortuneState(saved);
    validateElderState(saved);
    validatePackState(saved);
    validateDiseaseState(saved);
    validateCursedState(saved);
    validateVigilanteState(saved);
    validateBeautyState(saved);
    validateWhiteState(saved);
    validateLookoutState(saved);
    validateTimeline(saved);
    session.state = clone(saved);
    session.state.pendingHunterShot = pending;
    session.state.witchPotions ??= null;
    session.state.pendingWitchNight ??= null;
    session.state.cupidSelection ??= null;
    session.state.lovers ??= null;
    session.state.game.config.deckPreset ??= 'classic';
    session.state.game.config.allowBots ??= false;
    session.state.game.config.practice ??= false;
    for (const player of session.state.game.players) {
      player.isBot ??= false;
      player.characterVariant ??= legacyCharacterVariant(player.id);
      if (player.isBot) {
        player.isReady = true;
        player.isConnected = true;
      }
    }
    return session;
  }

  exportState(): SessionSavedState {
    return clone(this.state);
  }

  publicPresentation(previous?: PublicPresentationState, speaker: 'host' | 'display' | 'none' = 'host') {
    return projectSessionPublicPresentation(this.state, previous, speaker);
  }

  admit(identity: SessionIdentity, now: number): void {
    this.requireTime(now);
    this.validateIdentity(identity);
    if (this.state.game.phase !== GamePhase.LOBBY)
      throw new Error('Admission is closed after start');
    if (this.player(identity.id)) throw new Error('Player already admitted');
    if (this.state.game.players.length >= this.state.game.config.maxPlayers)
      throw new Error('Session is full');
    this.state.game.players.push({
      id: identity.id,
      userId: identity.id,
      username: identity.username,
      displayName: identity.displayName ?? null,
      avatar: identity.avatar ?? null,
      ...(identity.characterLook ? { characterLook: clone(identity.characterLook) } : {}),
      ...(identity.characterPreset ? { characterPreset: clone(identity.characterPreset) } : {}),
      characterVariant:
        (identity.characterPreset
          ? getCharacterPreset(identity.characterPreset).body
          : undefined) ??
        identity.characterLook?.body ??
        identity.characterVariant ??
        resolveCharacterVariant(undefined, this.appearanceRandom),
      characterGaze: resolveCharacterGaze(this.appearanceRandom),
      characterPose: resolveCharacterPose(this.appearanceRandom),
      gameId: this.state.game.id,
      role: null,
      team: null,
      isAlive: true,
      isConnected: true,
      isReady: false,
      position: this.state.game.players.length,
      statusEffects: [],
      isBot: false,
    });
    this.touch(now);
  }

  remove(playerId: string, now: number): void {
    this.requireTime(now);
    if (this.state.game.phase !== GamePhase.LOBBY)
      throw new Error('Players cannot leave an active roster');
    if (playerId === this.state.game.hostId) throw new Error('Host must close the session');
    this.requirePlayer(playerId);
    this.state.game.players = this.state.game.players.filter((player) => player.id !== playerId);
    this.state.game.players.forEach((player, index) => {
      player.position = index;
    });
    this.state.receipts = this.state.receipts.filter((receipt) => receipt.playerId !== playerId);
    this.touch(now);
  }

  addBot(identity: SessionIdentity, now: number): void {
    this.requireTime(now);
    if (this.state.game.config.allowBots !== true)
      throw new Error('Bots are disabled in this session');
    this.admit(identity, now);
    const player = this.requirePlayer(identity.id);
    player.isBot = true;
    if (!player.characterPreset) {
      const presets = CHARACTER_PRESET_IDS.filter(
        (presetId) =>
          getCharacterPreset({ presetId, style: 'game' }).body === player.characterVariant,
      );
      player.characterPreset = {
        presetId: requireValue(presets[Math.floor(player.position / 2) % presets.length]),
        style: 'game',
      };
    }
    player.characterVariant = getCharacterPreset(player.characterPreset).body;
    player.isReady = true;
    this.touch(now);
  }

  removeBot(playerId: string, now: number): void {
    if (!this.requirePlayer(playerId).isBot)
      throw new Error('Only bot seats can be removed with this operation');
    this.remove(playerId, now);
  }

  runBots(now: number, policy: typeof chooseBotCommand = chooseBotCommand): SessionCommandResult[] {
    this.requireTime(now);
    if (this.state.manualPause) return [];
    const results: SessionCommandResult[] = [];
    for (const player of this.state.game.players.filter((player) => player.isBot)) {
      for (
        let slot = 0;
        slot <
        ([Role.BEAUTY_WEREWOLF, Role.ALPHA_WEREWOLF, Role.WHITE_WEREWOLF].some(
          (candidate) => candidate === player.role,
        )
          ? 2
          : 1);
        slot++
      ) {
        const command = policy(this.snapshotFor(player.id, now), this.random);
        if (!command) break;
        const result = this.dispatchCommand(player.id, command, now, true);
        results.push(result);
        if (!result.ok) break;
      }
    }
    return results;
  }

  setConnected(playerId: string, connected: boolean, now: number): void {
    this.requireTime(now);
    const player = this.requirePlayer(playerId);
    if (player.isBot) return;
    if (player.isConnected === connected) return;
    player.isConnected = connected;
    if (!connected && this.state.game.phase === GamePhase.LOBBY) player.isReady = false;
    this.touch(now);
  }

  dispatch(playerId: string, input: SessionCommand, now: number): SessionCommandResult {
    return this.dispatchCommand(playerId, input, now, false);
  }

  private dispatchCommand(
    playerId: string,
    input: SessionCommand,
    now: number,
    authorityBot: boolean,
  ): SessionCommandResult {
    const parsed = sessionCommandSchema.safeParse(input);
    const commandId = typeof input?.commandId === 'string' ? input.commandId : '';
    const fail = (code: SessionCommandError, message: string): SessionCommandResult => ({
      ok: false,
      commandId,
      code,
      message,
      revision: this.state.revision,
      phaseRevision: this.state.phaseRevision,
    });
    if (!parsed.success) return fail('INVALID_COMMAND', 'Malformed session command');
    const command = parsed.data;
    const actor = this.player(playerId);
    if (!actor) return fail('NOT_ADMITTED', 'Player is not admitted to this session');
    if (actor.isBot && !authorityBot)
      return fail('BOT_CONTROLLED', 'Bot seats are controlled by the authority');
    if (command.matchId !== this.state.game.id)
      return fail('WRONG_MATCH', 'Command belongs to another match');
    if (!Number.isFinite(now) || now < this.state.lastNow || now > 8.64e15)
      return fail('INVALID_TIME', 'Authority time must be valid and monotonic');
    const receipt = this.state.receipts.find(
      (entry) => entry.playerId === playerId && entry.command.commandId === command.commandId,
    );
    if (receipt) {
      const previous = sessionCommandSchema.safeParse(receipt.command);
      if (!previous.success || JSON.stringify(previous.data) !== JSON.stringify(command))
        return fail('COMMAND_CONFLICT', 'Command ID already used with another payload');
      return { ...receipt.result, duplicate: true };
    }
    if (this.state.manualPause && command.type !== 'resume-match')
      return fail('MATCH_PAUSED', 'The host has paused this match');
    if (!actor.isConnected) return fail('NOT_CONNECTED', 'Player is disconnected');
    if (command.phaseRevision !== this.state.phaseRevision)
      return fail('STALE_PHASE', 'Phase changed; refresh the snapshot');
    if (this.state.deadlineAt !== null && now >= this.state.deadlineAt)
      return fail('PHASE_EXPIRED', 'The phase deadline has passed');
    const { game } = this.state;
    if (
      [
        'night-action',
        'witch-action',
        'vigilante-shot',
        'fortune-check',
        'cupid-link',
        'knight-challenge',
        'hunter-shot',
      ].includes(command.type) &&
      !this.canUseAbility(actor)
    )
      return fail(
        'ABILITY_UNAVAILABLE',
        'Village special abilities were disabled by the Elder execution',
      );
    const commandRound = game.round,
      commandPhase = game.phase,
      commandTimelineStart = this.state.timeline?.length ?? 0;
    switch (command.type) {
      case 'select-character':
        if (![GamePhase.LOBBY, GamePhase.GAME_OVER].includes(game.phase))
          return fail('WRONG_PHASE', 'Appearance can be changed in the lobby or after the match');
        actor.characterPreset = clone(command.selection);
        actor.characterVariant = getCharacterPreset(command.selection).body;
        break;
      case 'customize-character':
        if (![GamePhase.LOBBY, GamePhase.GAME_OVER].includes(game.phase))
          return fail('WRONG_PHASE', 'Appearance can be changed in the lobby or after the match');
        actor.characterLook = clone(command.look);
        actor.characterVariant = command.look.body;
        break;
      case 'pause-match':
      case 'resume-match':
      case 'advance-discussion': {
        if (actor.id !== game.hostId) return fail('HOST_ONLY', 'Only the host controls pacing');
        if (game.config.allowBots === false)
          return fail('ABILITY_UNAVAILABLE', 'Public room pacing cannot be changed');
        if (game.status !== GameStatus.IN_PROGRESS || !activePhases.includes(game.phase))
          return fail('WRONG_PHASE', 'Pacing requires an active match');
        if (command.type === 'pause-match') {
          if (this.state.manualPause || this.state.deadlineAt === null)
            return fail('WRONG_PHASE', 'The match is already paused');
          this.state.manualPause = { pausedAt: now, remainingMs: this.state.deadlineAt - now };
          this.state.deadlineAt = null;
        } else if (command.type === 'resume-match') {
          if (!this.state.manualPause)
            return fail('WRONG_PHASE', 'The match is not manually paused');
          this.state.deadlineAt = now + this.state.manualPause.remainingMs;
          this.state.phaseStartedAt += now - this.state.manualPause.pausedAt;
          this.state.manualPause = null;
        } else {
          if (game.phase !== GamePhase.DAY_DISCUSSION)
            return fail('WRONG_PHASE', 'Only discussion can advance manually');
          this.state.voteRound = 1;
          this.state.revoteCandidates = [];
          this.enterPhase(GamePhase.DAY_VOTING, now);
        }
        break;
      }
      case 'configure-lobby': {
        if (actor.id !== game.hostId)
          return fail('HOST_ONLY', 'Only the host can configure the lobby');
        if (game.phase !== GamePhase.LOBBY || game.status !== GameStatus.LOBBY)
          return fail('WRONG_PHASE', 'Settings can only change in the lobby');
        if (game.config.allowBots === false)
          return fail('ABILITY_UNAVAILABLE', 'Public room settings cannot be changed');
        const value = command.configuration;
        const { deckSelection } = value;
        if (value.maxPlayers < game.players.length)
          return fail('PLAYER_COUNT', 'Capacity cannot be below admitted seats');
        if (deckSelection.kind === 'custom' && value.maxPlayers !== deckSelection.definition.seats)
          return fail('PLAYER_COUNT', 'Custom capacity must equal the fixed deck size');
        if (
          deckSelection.kind === 'preset' &&
          value.maxPlayers < deckMinimumSeats(deckSelection.presetId)
        )
          return fail('PLAYER_COUNT', 'Capacity is below the preset minimum');
        if (
          game.config.practice
            ? value.nightDuration !== PRACTICE_SETTINGS.nightDuration ||
              value.dayDiscussionDuration !== PRACTICE_SETTINGS.dayDiscussionDuration ||
              value.dayVotingDuration !== PRACTICE_SETTINGS.dayVotingDuration
            : value.nightDuration < 30 ||
              value.dayDiscussionDuration < 60 ||
              value.dayVotingDuration < 30
        )
          return fail(
            'INVALID_COMMAND',
            'Use the established practice timers or normal room duration bounds',
          );
        const nextConfig = {
          ...game.config,
          deckSelection,
          deckPreset:
            deckSelection.kind === 'preset' ? deckSelection.presetId : ('classic' as const),
          minPlayers:
            deckSelection.kind === 'custom'
              ? deckSelection.definition.seats
              : deckMinimumSeats(deckSelection.presetId),
          maxPlayers: value.maxPlayers,
          roles: deckSelection.kind === 'custom' ? deckSelection.definition.roles : [],
          tieBreakRule: value.tieBreakRule,
          revealRoleOnDeath: value.revealRoleOnDeath,
        };
        const nextSettings = {
          ...game.settings,
          nightDuration: value.nightDuration,
          dayDiscussionDuration: value.dayDiscussionDuration,
          dayVotingDuration: value.dayVotingDuration,
        };
        try {
          this.validateConfig(nextConfig, nextSettings);
        } catch (reason) {
          return fail(
            'INVALID_COMMAND',
            reason instanceof Error ? reason.message : 'Invalid lobby settings',
          );
        }
        game.config = clone(nextConfig);
        game.settings = nextSettings;
        this.state.deckDefinition =
          deckSelection.kind === 'custom'
            ? normalizeDeckDefinition(deckSelection.definition)
            : presetDefinition(deckSelection.presetId, value.maxPlayers);
        for (const player of game.players) player.isReady = player.isBot === true;
        this.state.phaseRevision++;
        break;
      }
      case 'ready':
        if (game.phase !== GamePhase.LOBBY)
          return fail('WRONG_PHASE', 'Readiness is only available in the lobby');
        actor.isReady = command.ready;
        break;
      case 'start': {
        if (actor.id !== game.hostId) return fail('HOST_ONLY', 'Only the host can start');
        if (game.phase !== GamePhase.LOBBY) return fail('WRONG_PHASE', 'Match has already started');
        if (
          game.players.length < game.config.minPlayers ||
          game.players.length > game.config.maxPlayers
        )
          return fail('PLAYER_COUNT', 'Player count must match the configured limits');
        if (game.players.some((player) => !player.isReady || !player.isConnected))
          return fail('NOT_READY', 'Every player must be connected and ready');
        const roles = this.roleDeck();
        if (roles.length !== game.players.length)
          return fail('PLAYER_COUNT', 'Role counts must match the roster');
        const reserved = game.config.practiceRole;
        if (reserved) {
          const index = roles.indexOf(reserved);
          if (index < 0)
            return fail('WRONG_ROLE', 'Reserved practice role is absent from this roster');
          roles.splice(index, 1);
        }
        for (let index = roles.length - 1; index > 0; index--) {
          const swap = this.randomIndex(index + 1);
          [roles[index], roles[swap]] = [requireValue(roles[swap]), requireValue(roles[index])];
        }
        if (reserved)
          roles.splice(
            game.players.findIndex((player) => player.id === game.hostId),
            0,
            reserved,
          );
        game.players.forEach((player, index) => {
          player.role = requireValue(roles[index]);
          player.team =
            player.role === Role.WHITE_WEREWOLF
              ? Team.WHITE_WEREWOLF
              : isPackRole(player.role)
                ? Team.WEREWOLF
                : player.role === Role.FOOL
                  ? Team.FOOL
                  : player.role === Role.TANNER
                    ? Team.TANNER
                    : Team.VILLAGE;
        });
        game.config.roles = SESSION_ROLES.map((role) => ({
          role,
          count: roles.filter((value) => value === role).length,
        })).filter((entry) => entry.count > 0);
        this.state.initialAssignments = game.players.map((player) => ({
          playerId: player.id,
          role: requireValue(player.role),
        }));
        this.state.deckDefinition =
          game.config.deckSelection?.kind === 'custom'
            ? normalizeDeckDefinition(game.config.deckSelection.definition)
            : normalizeDeckDefinition({
                version: 1,
                source: 'preset',
                presetId: game.config.deckPreset ?? 'classic',
                name: game.config.deckPreset ?? 'classic',
                seats: roles.length,
                roles: game.config.roles,
              });
        recordTimeline(this.state, {
          kind: 'assignments',
          visibility: 'after-completion',
          outcome: { assignments: this.state.initialAssignments },
        });
        if (sessionHasRole(this.state, Role.ALPHA_WEREWOLF)) {
          this.state.assignedRoles = game.players.map((player) => ({
            playerId: player.id,
            role: requireValue(player.role),
          }));
          this.state.alphaChoices = [];
        }
        const witch = game.players.find((player) => player.role === Role.WITCH);
        this.state.witchPotions = witch
          ? { playerId: witch.id, healAvailable: true, poisonAvailable: true }
          : null;
        const cupid = game.players.find((player) => player.role === Role.CUPID);
        if (sessionHasRole(this.state, Role.WHITE_WEREWOLF)) {
          this.state.whiteObjective = {
            playerId: requireValue(
              game.players.find((player) => player.role === Role.WHITE_WEREWOLF),
            ).id,
            objective: 'last-survivor',
          };
          this.state.whiteChoices = [];
        }
        if (sessionHasRole(this.state, Role.LITTLE_GIRL)) this.state.lookoutChoices = [];
        if (game.players.some((player) => player.role === Role.BEAUTY_WEREWOLF))
          this.state.beautyChoices = [];
        this.state.cupidSelection = cupid
          ? {
              playerId: cupid.id,
              decision: null,
              resolved: false,
              openingPhaseRevision: this.state.phaseRevision + 1,
            }
          : null;
        game.status = GameStatus.IN_PROGRESS;
        game.round = 1;
        this.enterPhase(cupid ? GamePhase.CUPID_LINK : GamePhase.NIGHT, now);
        break;
      }
      case 'cupid-link': {
        if (game.phase !== GamePhase.CUPID_LINK)
          return fail('WRONG_PHASE', 'Linking is only available during opening decisions');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot link lovers');
        if (actor.role !== Role.CUPID || this.state.cupidSelection?.playerId !== actor.id)
          return fail('WRONG_ROLE', 'Only Cupid can link lovers');
        if (this.state.cupidSelection.decision)
          return fail('ALREADY_SUBMITTED', 'Opening decision already submitted');
        if (command.targetIds && command.targetIds.some((id) => !this.targets(actor).includes(id)))
          return fail('INVALID_TARGET', 'Choose two living players');
        this.state.cupidSelection.decision = { targetIds: command.targetIds };
        if (command.targetIds) {
          const pair = command.targetIds.map((id) => this.requirePlayer(id));
          this.state.lovers = {
            playerIds: command.targetIds,
            objective:
              requireValue(pair[0]).team === requireValue(pair[1]).team ? 'team' : 'last-pair',
          };
        }
        break;
      }
      case 'lookout-peek': {
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Peeking requires the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot peek');
        if (actor.role !== Role.LITTLE_GIRL) return fail('WRONG_ROLE', 'Only the Lookout can peek');
        if (!this.canUseAbility(actor))
          return fail('ABILITY_UNAVAILABLE', 'Village abilities are disabled');
        if (this.state.lookoutChoices?.some((choice) => choice.round === game.round))
          return fail('ALREADY_SUBMITTED', 'Lookout decision already submitted');
        const roll = command.peek ? this.random() : null;
        if (roll !== null && (!Number.isFinite(roll) || roll < 0 || roll >= 1))
          throw new Error('Random input must be in [0, 1)');
        (this.state.lookoutChoices ??= []).push({
          playerId: actor.id,
          round: game.round,
          phaseRevision: this.state.phaseRevision,
          peek: command.peek,
          roll,
          observedPackIds: command.peek
            ? game.players.filter((p) => p.isAlive && isPackRole(p.role)).map((p) => p.id)
            : [],
          outcome: null,
        });
        break;
      }
      case 'fortune-check':
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Pair checks require the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot check pairs');
        if (actor.role !== Role.FORTUNE_TELLER)
          return fail('WRONG_ROLE', 'Only the Fortune Teller can compare pairs');
        if (this.fortuneChoice(actor.id))
          return fail('ALREADY_SUBMITTED', 'Pair decision already submitted');
        if (command.targetIds?.some((id) => !this.targets(actor).includes(id)))
          return fail('INVALID_TARGET', 'Choose two other living players');
        (this.state.fortuneChoices ??= []).push({
          playerId: actor.id,
          round: game.round,
          phaseRevision: this.state.phaseRevision,
          targetIds: command.targetIds,
        });
        break;
      case 'vigilante-shot': {
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Shots require the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot shoot');
        if (actor.role !== Role.VIGILANTE) return fail('WRONG_ROLE', 'Only Vigilante can shoot');
        if (this.state.vigilanteChoices?.some((c) => c.round === game.round))
          return fail('ALREADY_SUBMITTED', 'Shot decision already submitted');
        if (!vigilanteAvailable(this.state))
          return fail('ABILITY_UNAVAILABLE', 'Your shot has been spent');
        if (
          command.targetId !== null &&
          !game.players.some((p) => p.isAlive && p.id === command.targetId && p.id !== actor.id)
        )
          return fail('INVALID_TARGET', 'Choose another living player');
        (this.state.vigilanteChoices ??= []).push({
          playerId: actor.id,
          round: game.round,
          phaseRevision: this.state.phaseRevision,
          targetId: command.targetId,
          outcome: null,
        });
        break;
      }
      case 'white-kill': {
        if (game.phase !== GamePhase.NIGHT) return fail('WRONG_PHASE', 'Not the night phase');
        if (actor.role !== Role.WHITE_WEREWOLF)
          return fail('WRONG_ROLE', 'Only White Werewolf can betray the pack');
        if (this.state.whiteChoices?.some((choice) => choice.round === game.round))
          return fail('ALREADY_SUBMITTED', 'Betrayal decision already submitted');
        const targets = whiteTargets(this.state, actor.id);
        if (!targets.length)
          return fail(
            'ABILITY_UNAVAILABLE',
            'Betrayal requires an even night and another living wolf',
          );
        if (command.targetId !== null && !targets.includes(command.targetId))
          return fail('INVALID_TARGET', 'Choose another living wolf');
        (this.state.whiteChoices ??= []).push({
          playerId: actor.id,
          round: game.round,
          phaseRevision: this.state.phaseRevision,
          targetId: command.targetId,
          outcome: null,
        });
        break;
      }
      case 'alpha-convert': {
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Conversion requires the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot convert');
        if (actor.role !== Role.ALPHA_WEREWOLF)
          return fail('WRONG_ROLE', 'Only Alpha Werewolf can convert');
        if (this.state.alphaChoices?.some((choice) => choice.round === game.round))
          return fail('ALREADY_SUBMITTED', 'Conversion decision already submitted');
        if (!alphaAvailable(this.state))
          return fail('ABILITY_UNAVAILABLE', 'Conversion has been spent');
        const target = command.targetId === null ? null : this.player(command.targetId);
        if (
          command.targetId !== null &&
          (!target?.isAlive || target.id === actor.id || target.team !== Team.VILLAGE)
        )
          return fail('INVALID_TARGET', 'Choose another living village player');
        (this.state.alphaChoices ??= []).push({
          playerId: actor.id,
          round: game.round,
          phaseRevision: this.state.phaseRevision,
          targetId: command.targetId,
          targetRole: target?.role ?? null,
          outcome: null,
        });
        break;
      }
      case 'beauty-charm': {
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Charm requires the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot charm');
        if (actor.role !== Role.BEAUTY_WEREWOLF)
          return fail('WRONG_ROLE', 'Only Beauty Werewolf can charm');
        if (this.state.beautyChoices?.some((choice) => choice.round === game.round))
          return fail('ALREADY_SUBMITTED', 'Charm decision already submitted');
        if (!beautyAvailable(this.state))
          return fail('ABILITY_UNAVAILABLE', 'Charm has been spent');
        if (
          command.targetId !== null &&
          !game.players.some(
            (player) => player.id === command.targetId && player.isAlive && player.id !== actor.id,
          )
        )
          return fail('INVALID_TARGET', 'Choose another living player');
        (this.state.beautyChoices ??= []).push({
          playerId: actor.id,
          round: game.round,
          phaseRevision: this.state.phaseRevision,
          targetId: command.targetId,
          outcome: null,
        });
        break;
      }
      case 'night-action':
        if (isPackRole(actor.role) && packAttackSlots(this.state) === 0)
          return fail('ABILITY_UNAVAILABLE', 'The collective pack attack is unavailable tonight');
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Night actions require the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot act');
        if (actionForRole(actor.role) !== command.actionType)
          return fail('WRONG_ROLE', 'Action is not available to your role');
        if (this.state.actions.some((action) => action.actorId === actor.id))
          return fail('ALREADY_SUBMITTED', 'Night action already submitted');
        if (command.targetId !== null && !this.targets(actor).includes(command.targetId))
          return fail('INVALID_TARGET', 'Target is not legal for this action');
        this.state.actions.push({
          actorId: actor.id,
          type: command.actionType,
          targetId: command.targetId,
        });
        break;
      case 'pack-attack':
        if (game.phase !== GamePhase.NIGHT)
          return fail('WRONG_PHASE', 'Pack attacks require the night phase');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot attack');
        if (!isPackRole(actor.role)) return fail('WRONG_ROLE', 'Only pack members can attack');
        if (packAttackSlots(this.state) !== 2)
          return fail(
            'ABILITY_UNAVAILABLE',
            'Two attack slots are available only on the rage night',
          );
        if (this.state.actions.some((action) => action.actorId === actor.id))
          return fail('ALREADY_SUBMITTED', 'Pack ballot already submitted');
        if (command.targetIds.some((id) => id !== null && !this.targets(actor).includes(id)))
          return fail('INVALID_TARGET', 'Choose living targets outside the pack');
        this.state.actions.push({
          actorId: actor.id,
          type: NightActionType.WEREWOLF_KILL,
          targetId: command.targetIds[0],
          secondaryTargetId: command.targetIds[1],
        });
        break;
      case 'witch-action': {
        if (game.phase !== GamePhase.WITCH_ACTION)
          return fail('WRONG_PHASE', 'Potions require the private night decision stage');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot use potions');
        if (actor.role !== Role.WITCH) return fail('WRONG_ROLE', 'Only the Witch can use potions');
        const pending = requireValue(this.state.pendingWitchNight);
        const potions = requireValue(this.state.witchPotions);
        if (pending.decision)
          return fail('ALREADY_SUBMITTED', 'Night potion decision already submitted');
        if (command.potion === 'heal') {
          if (!potions.healAvailable)
            return fail('POTION_UNAVAILABLE', 'Healing potion has been spent');
          const victims = frozenVictims(pending);
          const targetId = command.targetId ?? (victims.length === 1 ? victims[0] : null);
          if (
            !targetId ||
            !victims.includes(targetId) ||
            (!game.config.allowSelfHeal && targetId === actor.id)
          )
            return fail('INVALID_TARGET', 'There is no permitted healing target');
          potions.healAvailable = false;
          pending.decision =
            command.targetId === undefined
              ? { potion: 'heal' }
              : { potion: 'heal', targetId: command.targetId };
        } else if (command.potion === 'poison') {
          if (!potions.poisonAvailable)
            return fail('POTION_UNAVAILABLE', 'Poison potion has been spent');
          if (!this.targets(actor).includes(command.targetId))
            return fail('INVALID_TARGET', 'Target is not legal for poison');
          potions.poisonAvailable = false;
          pending.decision = { potion: 'poison', targetId: command.targetId };
        } else pending.decision = { potion: 'skip' };
        break;
      }
      case 'vote':
        if (game.phase !== GamePhase.DAY_VOTING) return fail('WRONG_PHASE', 'Voting is not open');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot vote');
        if (!this.canVote(actor))
          return fail('VOTE_UNAVAILABLE', 'You survived execution but permanently lost your vote');
        if (this.state.votes.some((vote) => vote.voterId === actor.id))
          return fail('ALREADY_SUBMITTED', 'Vote already submitted');
        if (command.targetId !== null && !this.targets(actor).includes(command.targetId))
          return fail('INVALID_TARGET', 'Target is not eligible for this vote');
        this.state.votes.push({ voterId: actor.id, targetId: command.targetId, round: game.round });
        break;
      case 'knight-challenge': {
        if (game.phase !== GamePhase.DAY_DISCUSSION)
          return fail('WRONG_PHASE', 'Challenges require day discussion');
        if (!actor.isAlive) return fail('DEAD_PLAYER', 'Eliminated players cannot challenge');
        if (actor.role !== Role.KNIGHT) return fail('WRONG_ROLE', 'Only the Knight can challenge');
        if (this.state.knightChallenge)
          return fail('ALREADY_SUBMITTED', 'Your challenge has been spent');
        if (!this.targets(actor).includes(command.targetId))
          return fail('INVALID_TARGET', 'Choose another living player');
        const remaining = requireValue(this.state.deadlineAt) - now;
        const target = this.requirePlayer(command.targetId);
        const deadPlayerIds = this.eliminate(
          isWolfNature(target.role) ? [target.id] : [target.id, actor.id],
          new Map(
            [target.id, ...(!isWolfNature(target.role) ? [actor.id] : [])].map((id) => [
              id,
              [{ type: 'knight' as const, actorId: actor.id }],
            ]),
          ),
        );
        this.state.knightChallenge = {
          playerId: actor.id,
          targetId: target.id,
          round: game.round,
          deadPlayerIds,
        };
        this.addResult(actor.id, {
          type: 'challenge',
          targetId: target.id,
          round: game.round,
          deadPlayerIds,
        });
        this.state.announcements.push({
          type: 'knight-result',
          message: `${actor.displayName ?? actor.username} revealed as Knight and challenged ${target.displayName ?? target.username}. ${deadPlayerIds.map((id) => this.requirePlayer(id).displayName ?? this.requirePlayer(id).username).join(' and ')} ${deadPlayerIds.length === 1 ? 'was' : 'were'} eliminated.`,
          data: { playerId: actor.id, targetId: target.id, deadPlayerIds, round: game.round },
        });
        const hunter =
          deadPlayerIds.find((id) => this.requirePlayer(id).role === Role.HUNTER) ?? null;
        if (this.beginHunterShot(hunter, 'discussion', now, remaining)) break;
        this.finishIfWon(now);
        break;
      }
      case 'hunter-shot':
        if (game.phase !== GamePhase.HUNTER_SHOT)
          return fail('WRONG_PHASE', 'No final decision is pending');
        if (
          actor.role !== Role.HUNTER ||
          actor.isAlive ||
          this.state.pendingHunterShot?.playerId !== actor.id
        )
          return fail('WRONG_ROLE', 'This decision is not available to your role');
        if (command.targetId !== null && !this.targets(actor).includes(command.targetId))
          return fail('INVALID_TARGET', 'Choose a living player');
        this.resolveHunterShot(command.targetId, now);
        break;
    }
    this.touch(now);
    const result: Extract<SessionCommandResult, { ok: true }> = {
      ok: true,
      commandId,
      duplicate: false,
      revision: this.state.revision,
      phaseRevision: this.state.phaseRevision,
    };
    const decision = timelineDecision(command);
    if (decision)
      recordTimeline(
        this.state,
        {
          kind: 'decision',
          visibility: 'after-completion',
          actorId: playerId,
          outcome: decision,
          round: commandRound,
          phase: commandPhase,
          phaseRevision: command.phaseRevision,
        },
        commandTimelineStart,
      );
    if (
      command.type === 'pause-match' ||
      command.type === 'resume-match' ||
      command.type === 'advance-discussion'
    )
      recordTimeline(
        this.state,
        {
          kind: 'pacing',
          visibility: 'public',
          actorId: playerId,
          round: commandRound,
          phase: commandPhase,
          phaseRevision: command.phaseRevision,
          outcome: {
            operation: command.type,
            paused: !!this.state.manualPause,
            remainingMs:
              this.state.manualPause?.remainingMs ??
              Math.max(0, (this.state.deadlineAt ?? now) - now),
          },
        },
        commandTimelineStart,
      );
    this.state.receipts.push({ playerId, command, result });
    // Old-phase retries remain stale after this bounded receipt window expires.
    if (this.state.receipts.length > 2048) this.state.receipts.shift();
    return { ...result };
  }

  cancel(now: number): void {
    this.requireTime(now);
    if (this.state.game.status === GameStatus.COMPLETED)
      throw new Error('Completed games cannot be cancelled');
    if (this.state.game.status === GameStatus.ABANDONED) return;
    this.state.manualPause = null;
    this.state.game.status = GameStatus.ABANDONED;
    this.state.game.phase = GamePhase.GAME_OVER;
    this.state.deadlineAt = null;
    this.state.pendingHunterShot = null;
    this.state.pendingWitchNight = null;
    if (this.state.cupidSelection) this.state.cupidSelection.resolved = true;
    this.state.phaseRevision++;
    this.touch(now);
  }

  tick(now: number): boolean {
    this.requireTime(now);
    if (this.state.manualPause || this.state.deadlineAt === null || now < this.state.deadlineAt)
      return false;
    switch (this.state.game.phase) {
      case GamePhase.CUPID_LINK:
        requireValue(this.state.cupidSelection).resolved = true;
        this.enterPhase(GamePhase.NIGHT, now);
        break;
      case GamePhase.NIGHT: {
        if (sessionHasRole(this.state, Role.WITCH)) {
          const victims = packVictims(this.state.actions);
          this.state.pendingWitchNight = {
            actions: clone(this.state.actions),
            attackedPlayerId: victims.length === 1 ? requireValue(victims[0]) : null,
            ...(sessionHasRole(this.state, Role.WOLF_CUB) ? { attackedPlayerIds: victims } : {}),
            decision: null,
          };
          this.enterPhase(GamePhase.WITCH_ACTION, now);
        } else this.finishNight(this.resolveNight(), now);
        break;
      }
      case GamePhase.WITCH_ACTION: {
        const pending = requireValue(this.state.pendingWitchNight);
        this.state.pendingWitchNight = null;
        this.finishNight(this.resolveNight(pending.actions, pending.decision), now);
        break;
      }
      case GamePhase.DAY_DISCUSSION:
        this.state.voteRound = 1;
        this.state.revoteCandidates = [];
        this.enterPhase(GamePhase.DAY_VOTING, now);
        break;
      case GamePhase.DAY_VOTING:
        this.resolveVote(now);
        break;
      case GamePhase.HUNTER_SHOT:
        this.resolveHunterShot(null, now);
        break;
      default:
        return false;
    }
    this.touch(now);
    return true;
  }

  snapshotFor(playerId: string, now: number): SessionSnapshot {
    this.validateTime(now);
    const me = this.requirePlayer(playerId);
    const { game } = this.state;
    const visiblePlayers = game.players.map((player) => ({
      ...player,
      statusEffects: [],
      role:
        player.id === playerId ||
        this.state.knightChallenge?.playerId === player.id ||
        this.state.idiotReveal?.playerId === player.id ||
        game.status === GameStatus.COMPLETED ||
        (!player.isAlive && game.config.revealRoleOnDeath)
          ? player.role
          : null,
      team:
        player.id === playerId ||
        this.state.knightChallenge?.playerId === player.id ||
        this.state.idiotReveal?.playerId === player.id ||
        game.status === GameStatus.COMPLETED ||
        (!player.isAlive && game.config.revealRoleOnDeath)
          ? player.team
          : null,
    }));
    const myAction = this.state.actions.find((action) => action.actorId === playerId) ?? null;
    const myVote = this.state.votes.find((vote) => vote.voterId === playerId);
    const nightAction =
      this.canUseAbility(me) &&
      game.phase === GamePhase.NIGHT &&
      actionForRole(me.role) !== null &&
      (!isPackRole(me.role) || packAttackSlots(this.state) > 0);
    const fortune =
      me.role === Role.FORTUNE_TELLER &&
      this.canUseAbility(me) &&
      game.status === GameStatus.IN_PROGRESS &&
      [GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(game.phase)
        ? {
            decision: this.fortuneChoice(me.id)
              ? { targetIds: requireValue(this.fortuneChoice(me.id)).targetIds }
              : null,
          }
        : null;
    const fortuneAction = game.phase === GamePhase.NIGHT && fortune !== null && !fortune.decision;
    const charmChoice = this.state.beautyChoices?.find((choice) => choice.round === game.round);
    const beauty =
      me.role === Role.BEAUTY_WEREWOLF
        ? {
            charmAvailable: beautyAvailable(this.state),
            decision: charmChoice ? { targetId: charmChoice.targetId } : null,
            linkedPlayerId: beautyLink(this.state),
            legalTargetIds:
              game.phase === GamePhase.NIGHT &&
              me.isAlive &&
              me.isConnected &&
              !charmChoice &&
              beautyAvailable(this.state) &&
              (this.state.deadlineAt === null || now < this.state.deadlineAt)
                ? game.players
                    .filter((player) => player.isAlive && player.id !== me.id)
                    .map((player) => player.id)
                : [],
          }
        : undefined;
    const charmAction =
      game.phase === GamePhase.NIGHT &&
      beauty !== undefined &&
      beauty.charmAvailable &&
      !beauty.decision;
    const conversionChoice = this.state.alphaChoices?.find((choice) => choice.round === game.round);
    const alpha =
      me.role === Role.ALPHA_WEREWOLF
        ? {
            conversionAvailable: alphaAvailable(this.state),
            decision: conversionChoice ? { targetId: conversionChoice.targetId } : null,
            convertedPlayerId: alphaConversion(this.state)?.targetId ?? null,
            legalTargetIds:
              game.phase === GamePhase.NIGHT &&
              me.isAlive &&
              me.isConnected &&
              !conversionChoice &&
              alphaAvailable(this.state) &&
              (this.state.deadlineAt === null || now < this.state.deadlineAt)
                ? game.players
                    .filter(
                      (player) =>
                        player.isAlive && player.team === Team.VILLAGE && player.id !== me.id,
                    )
                    .map((player) => player.id)
                : [],
          }
        : undefined;
    const conversionAction =
      game.phase === GamePhase.NIGHT &&
      alpha !== undefined &&
      alpha.conversionAvailable &&
      !alpha.decision;
    const whiteChoice = this.state.whiteChoices?.find((choice) => choice.round === game.round);
    const betrayalTargets = whiteTargets(this.state, me.id);
    const white =
      me.role === Role.WHITE_WEREWOLF
        ? {
            objective: 'last-survivor' as const,
            extraKillAvailable: betrayalTargets.length > 0,
            decision: whiteChoice ? { targetId: whiteChoice.targetId } : null,
            legalTargetIds:
              game.phase === GamePhase.NIGHT &&
              me.isAlive &&
              me.isConnected &&
              !whiteChoice &&
              (this.state.deadlineAt === null || now < this.state.deadlineAt)
                ? betrayalTargets
                : [],
          }
        : undefined;
    const betrayalAction =
      game.phase === GamePhase.NIGHT && white?.extraKillAvailable && !white.decision;
    const lookoutChoice = this.state.lookoutChoices?.find((choice) => choice.round === game.round);
    const lookout =
      me.role === Role.LITTLE_GIRL
        ? { decision: lookoutChoice ? { peek: lookoutChoice.peek } : null }
        : undefined;
    const lookoutAction =
      game.phase === GamePhase.NIGHT &&
      lookout !== undefined &&
      this.canUseAbility(me) &&
      !lookout.decision;
    const hunterShot =
      game.phase === GamePhase.HUNTER_SHOT && this.state.pendingHunterShot?.playerId === me.id;
    const knightAction =
      game.phase === GamePhase.DAY_DISCUSSION &&
      me.role === Role.KNIGHT &&
      this.canUseAbility(me) &&
      !this.state.knightChallenge;
    const witch = this.witchState(me);
    const cupid =
      this.state.cupidSelection?.playerId === me.id && game.status === GameStatus.IN_PROGRESS
        ? {
            decision: this.state.cupidSelection.decision,
            resolved: this.state.cupidSelection.resolved,
          }
        : null;
    const cupidAction = game.phase === GamePhase.CUPID_LINK && cupid !== null && !cupid.decision;
    const pair = this.state.lovers;
    const lover =
      pair?.playerIds.includes(me.id) && game.status !== GameStatus.ABANDONED
        ? {
            partnerId: requireValue(pair.playerIds.find((id) => id !== me.id)),
            objective: pair.objective,
          }
        : null;
    const witchAction =
      game.phase === GamePhase.WITCH_ACTION &&
      witch !== null &&
      !witch.decision &&
      (witch.healAvailable || witch.poisonAvailable);
    const vigilanteChoice = this.state.vigilanteChoices?.find((c) => c.round === game.round);
    const vigilante =
      me.role === Role.VIGILANTE
        ? {
            shotAvailable: vigilanteAvailable(this.state),
            decision: vigilanteChoice ? { targetId: vigilanteChoice.targetId } : null,
            legalTargetIds:
              game.phase === GamePhase.NIGHT &&
              me.isAlive &&
              me.isConnected &&
              this.canUseAbility(me) &&
              vigilanteAvailable(this.state) &&
              !vigilanteChoice
                ? game.players.filter((p) => p.isAlive && p.id !== me.id).map((p) => p.id)
                : [],
          }
        : undefined;
    const vigilanteAction =
      game.phase === GamePhase.NIGHT &&
      vigilante?.shotAvailable &&
      !vigilante.decision &&
      this.canUseAbility(me);
    const actionRequired =
      !this.state.manualPause &&
      me.isConnected &&
      (this.state.deadlineAt === null || now < this.state.deadlineAt) &&
      (hunterShot ||
        (me.isAlive && cupidAction) ||
        witchAction ||
        (me.isAlive &&
          (vigilanteAction ||
            lookoutAction ||
            betrayalAction ||
            conversionAction ||
            charmAction ||
            fortuneAction ||
            knightAction ||
            (nightAction && !myAction) ||
            (game.phase === GamePhase.DAY_VOTING && this.canVote(me) && !myVote))));
    const durationMs =
      this.state.deadlineAt === null ? 0 : this.state.deadlineAt - this.state.phaseStartedAt;
    return clone({
      game: {
        ...game,
        config: {
          ...game.config,
          practiceRole: playerId === game.hostId ? game.config.practiceRole : undefined,
        },
        players: visiblePlayers,
      },
      myPlayer: requireValue(visiblePlayers.find((player) => player.id === playerId)),
      myRole: me.role,
      myTeam: me.team,
      paused: !!this.state.manualPause,
      ...(this.state.manualPause ? { pausedRemainingMs: this.state.manualPause.remainingMs } : {}),
      recentEvents: recentPublicTimeline(this.state),
      timelinePartial: this.state.timelinePartial,
      actionRequired,
      actionPrompt: actionRequired
        ? lookoutAction
          ? 'Peek with a sealed 30% exposure risk, or skip. Survive to receive pack identities at dawn.'
          : white && game.phase === GamePhase.NIGHT
            ? 'Win alone as the last survivor. Confirm your pack ballot and even-night betrayal separately, or skip.'
            : alpha && game.phase === GamePhase.NIGHT
              ? 'Confirm your pack ballot and optional one-use conversion separately, or skip either decision.'
              : beauty && game.phase === GamePhase.NIGHT
                ? 'Confirm your pack ballot and optional one-use charm separately, or skip either decision.'
                : fortuneAction
                  ? 'Choose two other living players to compare their factions, or skip.'
                  : knightAction
                    ? 'Optionally challenge another living player once per match. If they are not a wolf, you both die.'
                    : cupidAction
                      ? 'Choose two distinct players to link, or skip.'
                      : witchAction
                        ? 'Use one potion, or save both for another night.'
                        : hunterShot
                          ? 'Choose a living player for your final shot, or skip.'
                          : nightAction
                            ? this.actionPrompt(me.role)
                            : 'Choose a player to eliminate, or abstain.'
        : null,
      timer:
        this.state.deadlineAt === null
          ? null
          : {
              phase: game.phase,
              endsAt: new Date(this.state.deadlineAt).toISOString(),
              durationMs,
              remainingMs: Math.max(0, this.state.deadlineAt - Math.max(now, this.state.lastNow)),
            },
      votes: {
        eligibleVoterIds: game.players
          .filter((player) => this.canVote(player))
          .map((player) => player.id),
        round: this.state.voteRound,
        hasVoted: this.state.votes.map((vote) => vote.voterId),
        myVote: myVote?.targetId ?? null,
        tally: this.state.lastVote?.tally ?? null,
        isRevealed: this.state.lastVote !== null,
      },
      chat: [],
      announcements: this.state.announcements,
      alivePlayerIds: game.players.filter((player) => player.isAlive).map((player) => player.id),
      deadPlayerIds: game.players.filter((player) => !player.isAlive).map((player) => player.id),
      revision: this.state.revision,
      phaseRevision: this.state.phaseRevision,
      voteRound: this.state.voteRound,
      deadlineAt: this.state.deadlineAt,
      privateResults:
        this.state.privateResults.find((entry) => entry.playerId === playerId)?.results ?? [],
      werewolfPlayerIds: isPackRole(me.role)
        ? game.players.filter((player) => isPackRole(player.role)).map((player) => player.id)
        : [],
      legalTargetIds: actionRequired ? this.targets(me) : [],
      submittedAction: myAction,
      winResult: this.state.winResult,
      witch,
      ...(alpha ? { alpha } : {}),
      ...(white ? { white } : {}),
      ...(lookout ? { lookout } : {}),
      ...(vigilante ? { vigilante } : {}),
      ...(beauty ? { beauty } : {}),
      ...(isPackRole(me.role)
        ? {
            pack: {
              attackSlots: packAttackSlots(this.state),
              ...(packAttackSlots(this.state) === 0 ? { attackSuppressed: true } : {}),
              legalTargetIds:
                game.phase === GamePhase.NIGHT && me.isAlive && !myAction ? this.targets(me) : [],
              decision: myAction
                ? { targetIds: [myAction.targetId, myAction.secondaryTargetId ?? null] }
                : null,
            },
          }
        : {}),
      fortune,
      knight: me.role === Role.KNIGHT ? { used: !!this.state.knightChallenge } : null,
      idiot: me.role === Role.IDIOT ? { revealed: !!this.state.idiotReveal } : null,
      elder:
        me.role === Role.ELDER
          ? { extraLifeAvailable: !this.state.elderSurvival && this.canUseAbility(me) }
          : null,
      villageAbilitiesSuppressed: !!this.state.elderExecution,
      cupid,
      lover,
      revealedLovers: game.status === GameStatus.COMPLETED ? (pair ?? null) : null,
    });
  }

  private fortuneChoice(playerId: string) {
    return this.state.fortuneChoices?.find(
      (choice) => choice.playerId === playerId && choice.round === this.state.game.round,
    );
  }

  private validateFortuneState(saved: SessionSavedState): void {
    const fail = () => {
      throw new Error('Invalid saved Fortune Teller decision or finding');
    };
    const choices = saved.fortuneChoices ?? [];
    if (!Array.isArray(choices)) fail();
    const pairsEqual = (a: [string, string] | null, b: [string, string] | null) =>
      a === null ? b === null : b !== null && a[0] === b[0] && a[1] === b[1];
    const keys = new Set<string>();
    for (const choice of choices) {
      const actor = saved.game.players.find((p) => p.id === choice.playerId);
      const parsed = FortuneTargetsSchema.safeParse(choice.targetIds);
      const key = `${choice.playerId}:${choice.round}`;
      if (
        !actor ||
        assignedRole(saved, actor.id) !== Role.FORTUNE_TELLER ||
        !parsed.success ||
        keys.has(key) ||
        !Number.isSafeInteger(choice.round) ||
        choice.round < 1 ||
        choice.round > saved.game.round ||
        !Number.isSafeInteger(choice.phaseRevision) ||
        choice.phaseRevision < 1 ||
        choice.phaseRevision > saved.phaseRevision ||
        choice.targetIds?.some(
          (id) => id === actor.id || !saved.game.players.some((p) => p.id === id),
        )
      )
        fail();
      keys.add(key);
      const outcomes = saved.privateResults.flatMap((entry) =>
        entry.results.filter(
          (r) =>
            r.type === 'pair-investigation' &&
            entry.playerId === choice.playerId &&
            r.round === choice.round,
        ),
      );
      const unresolved =
        choice.round === saved.game.round &&
        [GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase);
      if (
        outcomes.length > 1 ||
        (unresolved && outcomes.length !== 0) ||
        (!unresolved && saved.game.status !== GameStatus.ABANDONED && outcomes.length !== 1) ||
        (unresolved &&
          choice.targetIds?.some((id) => !saved.game.players.find((p) => p.id === id)?.isAlive))
      )
        fail();
    }
    for (const receipt of saved.receipts.filter((r) => r.command.type === 'fortune-check')) {
      const parsed = sessionCommandSchema.safeParse(receipt.command);
      if (
        !parsed.success ||
        parsed.data.type !== 'fortune-check' ||
        parsed.data.matchId !== saved.game.id
      )
        fail();
      const input = parsed.data as Extract<SessionCommand, { type: 'fortune-check' }>;
      const choice = choices.find(
        (c) => c.playerId === receipt.playerId && c.phaseRevision === input.phaseRevision,
      );
      if (!choice || !pairsEqual(choice.targetIds, input.targetIds)) fail();
    }
    for (const entry of saved.privateResults) {
      for (const result of entry.results) {
        if (result.type !== 'pair-investigation') continue;
        const choice = choices.find(
          (c) => c.playerId === entry.playerId && c.round === result.round,
        );
        const parsed = FortuneTargetsSchema.safeParse(result.targetIds);
        const shielded = result.targetIds?.some((id) =>
          saved.privateResults.some(
            (entry) =>
              initialRole(saved, entry.playerId) === Role.DEFENDER &&
              entry.results.some(
                (finding) =>
                  finding.type === 'protection' &&
                  finding.round === result.round &&
                  finding.targetId === id,
              ),
          ),
        );
        const expected =
          !result.targetIds || shielded
            ? 'unavailable'
            : observedTeam(saved, result.targetIds[0], result.round) ===
                observedTeam(saved, result.targetIds[1], result.round)
              ? 'same'
              : 'different';
        if (
          !choice ||
          !parsed.success ||
          !pairsEqual(choice.targetIds, result.targetIds) ||
          !['same', 'different', 'unavailable'].includes(result.result) ||
          result.result !== expected
        )
          fail();
      }
    }
  }

  private resolveNight(
    actions = this.state.actions,
    decision: WitchDecision | null = null,
  ): string[] {
    const { game } = this.state;
    const sourceRoles = new Map(game.players.map((player) => [player.id, player.role]));
    actions = actions.filter((action) => this.canUseAbility(this.requirePlayer(action.actorId)));
    const attackedIds = packVictims(actions);
    const attackedId = attackedIds.length === 1 ? requireValue(attackedIds[0]) : null;
    const healedId = decision?.potion === 'heal' ? (decision.targetId ?? attackedId) : null;
    const protections = actions.filter(
      (action) =>
        action.type === NightActionType.DOCTOR_PROTECT ||
        action.type === NightActionType.GUARD_PROTECT,
    );
    const protectedIds = new Set(
      protections.flatMap((action) => (action.targetId ? [action.targetId] : [])),
    );
    const shieldedIds = new Set(
      actions
        .filter(
          (action) => action.type === NightActionType.DEFENDER_PROTECT && action.targetId !== null,
        )
        .map((action) => requireValue(action.targetId)),
    );
    const charmChoice = this.state.beautyChoices?.find((choice) => choice.round === game.round);
    const conversionChoice = this.state.alphaChoices?.find((choice) => choice.round === game.round);
    let convertedId: string | null = null;
    if (conversionChoice) {
      conversionChoice.outcome = resolveAlphaConversion(conversionChoice.targetId, shieldedIds);
      if (conversionChoice.targetId !== null) {
        conversionChoice.defenderAction = clone(
          actions.find(
            (action) =>
              action.type === NightActionType.DEFENDER_PROTECT &&
              action.targetId === conversionChoice.targetId,
          ) ?? null,
        );
        conversionChoice.sourceAction = clone(
          actions.find((action) => action.actorId === conversionChoice.targetId) ?? null,
        );
      }
      if (conversionChoice.outcome === 'converted') {
        convertedId = requireValue(conversionChoice.targetId);
        const target = this.requirePlayer(convertedId);
        target.role = Role.WEREWOLF;
        target.team = Team.WEREWOLF;
        this.addResult(target.id, { type: 'converted', round: game.round });
      }
      this.addResult(conversionChoice.playerId, {
        type: 'conversion',
        round: game.round,
        targetId: conversionChoice.targetId,
        outcome: conversionChoice.outcome,
      });
    }
    const cursedIds: string[] = [];
    for (const target of game.players.filter(
      (player) =>
        player.isAlive && player.role === Role.CURSED_VILLAGER && this.canUseAbility(player),
    )) {
      if (
        !attackedIds.includes(target.id) ||
        shieldedIds.has(target.id) ||
        protectedIds.has(target.id) ||
        healedId === target.id
      )
        continue;
      const phaseRevision =
        this.state.phaseRevision - (game.phase === GamePhase.WITCH_ACTION ? 1 : 0);
      this.state.cursedConversions = [
        {
          playerId: target.id,
          round: game.round,
          phaseRevision,
          actions: clone(actions),
          decision: clone(decision),
        },
      ];
      target.role = Role.WEREWOLF;
      target.team = Team.WEREWOLF;
      cursedIds.push(target.id);
      this.addResult(target.id, { type: 'converted', source: 'cursed', round: game.round });
    }
    if (this.state.lovers) {
      const pair = this.state.lovers.playerIds.map((id) => this.requirePlayer(id));
      this.state.lovers.objective =
        requireValue(pair[0]).team === requireValue(pair[1]).team ? 'team' : 'last-pair';
    }
    if (charmChoice) {
      charmChoice.outcome = resolveBeautyCharm(charmChoice.targetId, shieldedIds);
      if (charmChoice.targetId !== null) {
        charmChoice.defenderAction = clone(
          actions.find(
            (action) =>
              action.type === NightActionType.DEFENDER_PROTECT &&
              action.targetId === charmChoice.targetId,
          ) ?? null,
        );
      }
      this.addResult(charmChoice.playerId, {
        type: 'charm',
        round: game.round,
        targetId: charmChoice.targetId,
        outcome: charmChoice.outcome,
      });
    }
    const elder = game.players.find((player) => player.isAlive && player.role === Role.ELDER);
    const damages = attackedIds.map((id) =>
      resolvePackDamage({
        attackedId: id,
        blockedIds: new Set([
          ...shieldedIds,
          ...protectedIds,
          ...cursedIds,
          ...(convertedId ? [convertedId] : []),
        ]),
        healed: healedId === id,
        elderId: elder && !this.state.elderSurvival && this.canUseAbility(elder) ? elder.id : null,
      }),
    );
    const killedIds = damages.flatMap((damage) => (damage.victimId ? [damage.victimId] : []));
    if (damages.some((damage) => damage.elderLifeUsed) && elder) {
      this.state.elderSurvival = {
        playerId: elder.id,
        round: game.round,
        phaseRevision: this.state.phaseRevision - (game.phase === GamePhase.WITCH_ACTION ? 1 : 0),
        actions: clone(actions),
        decision: clone(decision),
      };
      this.addResult(elder.id, { type: 'elder-survival', round: game.round });
    }
    const whiteChoice = this.state.whiteChoices?.find((choice) => choice.round === game.round);
    let betrayedId: string | null = null;
    if (whiteChoice) {
      whiteChoice.outcome = resolveWhiteKill(whiteChoice.targetId, shieldedIds);
      if (whiteChoice.targetId !== null)
        whiteChoice.defenderAction = clone(
          actions.find(
            (action) =>
              action.type === NightActionType.DEFENDER_PROTECT &&
              action.targetId === whiteChoice.targetId,
          ) ?? null,
        );
      if (whiteChoice.outcome === 'killed') betrayedId = whiteChoice.targetId;
      this.addResult(whiteChoice.playerId, {
        type: 'betrayal',
        round: game.round,
        targetId: whiteChoice.targetId,
        outcome: whiteChoice.outcome,
      });
    }
    const shot = this.state.vigilanteChoices?.find((c) => c.round === game.round);
    const shotDeaths: string[] = [];
    if (shot) {
      shot.outcome =
        shot.targetId === null ? 'skipped' : shieldedIds.has(shot.targetId) ? 'blocked' : 'killed';
      shot.recoil =
        shot.outcome === 'killed' &&
        !isWolfNature(this.requirePlayer(requireValue(shot.targetId)).role);
      if (shot.outcome === 'killed') shotDeaths.push(requireValue(shot.targetId));
      if (shot.recoil) shotDeaths.push(shot.playerId);
      this.addResult(shot.playerId, {
        type: 'vigilante-shot',
        round: game.round,
        targetId: shot.targetId,
        outcome: shot.outcome,
        recoil: shot.recoil,
      });
    }
    const directDeaths = [
      ...shotDeaths,
      ...(this.state.lookoutChoices ?? [])
        .filter((choice) => choice.round === game.round)
        .map((choice) => lookoutDeath(choice, shieldedIds)),
      betrayedId,
      ...killedIds,
      decision?.potion === 'poison' && !shieldedIds.has(decision.targetId)
        ? decision.targetId
        : null,
    ].filter((id): id is string => id !== null);
    for (const player of game.players.filter((value) => value.isAlive)) {
      if (!this.canUseAbility(player)) continue;
      const sourceRole = requireValue(sourceRoles.get(player.id));
      const action = actions.find((value) => value.actorId === player.id);
      if (sourceRole === Role.SEER && action?.targetId) {
        this.addResult(player.id, {
          type: 'investigation',
          round: game.round,
          targetId: action.targetId,
          team: resolveSeerFinding(
            this.requirePlayer(action.targetId),
            shieldedIds,
            !!this.state.elderExecution,
          ),
        });
      }
      if ([Role.DOCTOR, Role.GUARD, Role.DEFENDER].includes(sourceRole)) {
        this.state.protectionHistory = this.state.protectionHistory.filter(
          (entry) => entry.playerId !== player.id,
        );
        this.state.protectionHistory.push({
          playerId: player.id,
          round: game.round,
          targetId: action?.targetId ?? null,
        });
        this.addResult(player.id, {
          type: 'protection',
          round: game.round,
          targetId: action?.targetId ?? null,
          saved:
            sourceRole === Role.DEFENDER
              ? action?.targetId !== null &&
                action?.targetId !== undefined &&
                (attackedIds.includes(action.targetId) ||
                  (decision?.potion === 'poison' && decision.targetId === action.targetId))
              : action?.targetId != null && attackedIds.includes(action.targetId),
        });
      }
      if (isPackRole(sourceRole))
        this.addResult(player.id, {
          type: 'attack',
          round: game.round,
          targetId: attackedId,
          killed: killedIds.length > 0,
          ...(sessionHasRole(this.state, Role.WOLF_CUB)
            ? { targetIds: attackedIds, killedPlayerIds: killedIds }
            : {}),
        });
      if (sourceRole === Role.WITCH)
        this.addResult(player.id, {
          type: 'potion',
          round: game.round,
          potion: decision?.potion ?? 'skip',
          targetId:
            decision?.potion === 'poison'
              ? decision.targetId
              : decision?.potion === 'heal'
                ? healedId
                : null,
          saved: decision?.potion === 'heal' && healedId !== null,
        });
    }
    for (const choice of this.state.fortuneChoices ?? []) {
      if (choice.round !== game.round) continue;
      if (!this.canUseAbility(this.requirePlayer(choice.playerId))) continue;
      this.addResult(choice.playerId, {
        type: 'pair-investigation',
        round: game.round,
        targetIds: choice.targetIds,
        result: choice.targetIds
          ? resolvePairFinding(
              [this.requirePlayer(choice.targetIds[0]), this.requirePlayer(choice.targetIds[1])],
              shieldedIds,
            )
          : 'unavailable',
      });
    }
    const causes = new Map<string, EffectiveCause[]>();
    const cause = (id: string | null, value: EffectiveCause) => {
      if (id) causes.set(id, [...(causes.get(id) ?? []), value]);
    };
    for (const id of killedIds) cause(id, { type: 'pack' });
    if (decision?.potion === 'poison' && !shieldedIds.has(decision.targetId))
      cause(decision.targetId, {
        type: 'poison',
        actorId: requireValue(this.state.witchPotions).playerId,
      });
    cause(betrayedId, { type: 'white', actorId: whiteChoice?.playerId });
    for (const choice of this.state.lookoutChoices ?? [])
      if (choice.round === game.round)
        cause(lookoutDeath(choice, shieldedIds), { type: 'exposure', actorId: choice.playerId });
    if (shot?.outcome === 'killed')
      cause(shot.targetId, { type: 'vigilante', actorId: shot.playerId });
    if (shot?.recoil)
      cause(shot.playerId, { type: 'recoil', sourceId: requireValue(shot.targetId) });
    const deadPlayerIds = this.eliminate(directDeaths, causes);
    const diseased = deadPlayerIds.find(
      (id) =>
        killedIds.includes(id) &&
        this.requirePlayer(id).role === Role.DISEASED_VILLAGER &&
        this.canUseAbility(this.requirePlayer(id)),
    );
    if (diseased && !this.state.diseaseTrigger) {
      const phaseRevision =
        this.state.phaseRevision - (game.phase === GamePhase.WITCH_ACTION ? 1 : 0);
      this.state.diseaseTrigger = {
        playerId: diseased,
        round: game.round,
        phaseRevision,
        usedRound: null,
        actions: clone(actions),
        decision: clone(decision),
      };
      this.addResult(diseased, { type: 'disease-triggered', round: game.round, phaseRevision });
    }
    for (const choice of this.state.lookoutChoices ?? []) {
      if (choice.round !== game.round) continue;
      if (lookoutExposed(choice)) {
        choice.defenderAction = clone(
          actions.find(
            (action) =>
              action.type === NightActionType.DEFENDER_PROTECT &&
              action.targetId === choice.playerId,
          ) ?? null,
        );
        for (const playerId of choice.observedPackIds)
          this.addResult(playerId, {
            type: 'lookout-exposure',
            round: game.round,
            playerId: choice.playerId,
          });
      }
      choice.outcome = !choice.peek
        ? 'skipped'
        : this.requirePlayer(choice.playerId).isAlive
          ? 'survived'
          : 'dead';
      if (choice.outcome === 'survived')
        this.addResult(choice.playerId, {
          type: 'peek',
          round: game.round,
          playerIds: [...choice.observedPackIds],
        });
    }
    this.state.announcements = [
      {
        type: 'night-result',
        message: deadPlayerIds.length
          ? `${deadPlayerIds.map((id) => this.requirePlayer(id).displayName ?? this.requirePlayer(id).username).join(' and ')} died during the night.`
          : 'Everyone survived the night.',
        data: { deadPlayerIds, round: game.round },
      },
    ];
    return deadPlayerIds;
  }

  timelineFor(playerId: string, cursor: TimelineCursor | null = null, limit = 10): TimelinePage {
    return timelinePage(this.state, playerId, cursor, limit);
  }

  private finishNight(deadPlayerIds: string[], now: number): void {
    const hunter = deadPlayerIds.find((id) => this.requirePlayer(id).role === Role.HUNTER) ?? null;
    if (!this.beginHunterShot(hunter, 'night', now) && !this.finishIfWon(now))
      this.enterPhase(GamePhase.DAY_DISCUSSION, now);
  }

  private eliminate(directIds: string[], causes = new Map<string, EffectiveCause[]>()): string[] {
    const pair = this.state.lovers?.playerIds;
    const beauty = this.state.game.players.find((player) => player.role === Role.BEAUTY_WEREWOLF);
    const linked = beautyLink(this.state);
    const links: Array<[string, string]> = pair
      ? [
          [pair[0], pair[1]],
          [pair[1], pair[0]],
        ]
      : [];
    if (beauty && linked) links.push([beauty.id, linked]);
    const deaths = new Set(
      linkedDeathClosure(
        directIds,
        new Set(
          this.state.game.players.filter((player) => player.isAlive).map((player) => player.id),
        ),
        links,
      ),
    );
    for (const [source, target] of links) {
      if (!deaths.has(source) || !deaths.has(target) || directIds.includes(target)) continue;
      const type = pair?.includes(source) && pair.includes(target) ? 'heartbreak' : 'charm';
      const values = causes.get(target) ?? [];
      values.push({ type, sourceId: source });
      causes.set(target, values);
    }
    deaths.forEach((id) => {
      recordTimeline(this.state, {
        kind: 'death',
        visibility: 'after-completion',
        targetIds: [id],
        outcome: { causes: causes.get(id) ?? [{ type: 'execution' }] },
      });
      if (this.requirePlayer(id).role === Role.WOLF_CUB && !this.state.wolfCubDeath) {
        this.state.wolfCubDeath = {
          playerId: id,
          round: this.state.game.round,
          phaseRevision: this.state.phaseRevision,
          usedRound: null,
        };
        this.addResult(id, {
          type: 'wolf-cub-death',
          round: this.state.game.round,
          phaseRevision: this.state.phaseRevision,
        });
      }
      this.requirePlayer(id).isAlive = false;
    });
    if (deaths.size)
      recordTimeline(this.state, {
        kind: 'announcement',
        visibility: 'public',
        targetIds: [...deaths],
        outcome: {
          message: `${[...deaths].map((id) => this.requirePlayer(id).displayName ?? this.requirePlayer(id).username).join(' and ')} died.`,
        },
      });
    return [...deaths];
  }

  private witchState(actor: Player): SessionWitchState | null {
    const potions = this.state.witchPotions;
    if (
      !potions ||
      actor.role !== Role.WITCH ||
      potions.playerId !== actor.id ||
      !actor.isAlive ||
      !this.canUseAbility(actor) ||
      this.state.game.status !== GameStatus.IN_PROGRESS
    )
      return null;
    const pending = this.state.pendingWitchNight;
    const attackVisible = pending !== null && pending !== undefined && potions.healAvailable;
    const victims = pending ? frozenVictims(pending) : [];
    const healTargets = victims.filter(
      (id) => this.state.game.config.allowSelfHeal || id !== actor.id,
    );
    return {
      healAvailable: potions.healAvailable,
      poisonAvailable: potions.poisonAvailable,
      attackVisible,
      attackedPlayerId: attackVisible ? pending.attackedPlayerId : null,
      ...(sessionHasRole(this.state, Role.WOLF_CUB)
        ? {
            attackedPlayerIds: attackVisible ? victims : [],
            healTargetIds: attackVisible ? healTargets : [],
          }
        : {}),
      canHeal: !!pending && potions.healAvailable && healTargets.length > 0,
      decision: pending?.decision ?? null,
    };
  }

  private resolveVote(now: number): void {
    const tally = this.state.game.players
      .filter((player) => player.isAlive && this.canExecute(player))
      .map((player) => {
        const voters = this.state.votes
          .filter((vote) => vote.targetId === player.id)
          .map((vote) => vote.voterId);
        return { playerId: player.id, voteCount: voters.length, voters };
      });
    const maximum = Math.max(0, ...tally.map((entry) => entry.voteCount));
    const tied =
      maximum === 0
        ? []
        : tally.filter((entry) => entry.voteCount === maximum).map((entry) => entry.playerId);
    const shouldRevote =
      tied.length > 1 &&
      this.state.voteRound === 1 &&
      this.state.game.config.tieBreakRule === TieBreakRule.REVOTE;
    let eliminatedId = tied.length === 1 ? requireValue(tied[0]) : null;
    if (
      tied.length > 1 &&
      this.state.voteRound === 1 &&
      this.state.game.config.tieBreakRule === TieBreakRule.RANDOM
    )
      eliminatedId = requireValue(tied[this.randomIndex(tied.length)]);
    this.state.lastVote = {
      result: shouldRevote
        ? VoteResult.REVOTE
        : eliminatedId
          ? VoteResult.ELIMINATED
          : VoteResult.NO_ELIMINATION,
      eliminatedId,
      tally,
      tiedPlayerIds: tied.length > 1 ? tied : undefined,
    };
    this.state.announcements = [
      {
        type: 'vote-result',
        message: shouldRevote
          ? 'The vote is tied. Vote again between the tied players.'
          : eliminatedId
            ? `${this.requirePlayer(eliminatedId).displayName ?? this.requirePlayer(eliminatedId).username} was eliminated.`
            : 'No player was eliminated.',
        data: { eliminatedId, round: this.state.game.round, voteRound: this.state.voteRound },
      },
    ];
    if (shouldRevote) {
      recordTimeline(this.state, {
        kind: 'vote',
        visibility: 'public',
        outcome: this.state.lastVote,
      });
      this.state.voteRound = 2;
      this.state.revoteCandidates = tied;
      this.enterPhase(GamePhase.DAY_VOTING, now);
      return;
    }
    if (
      eliminatedId &&
      this.requirePlayer(eliminatedId).role === Role.IDIOT &&
      this.canUseAbility(this.requirePlayer(eliminatedId)) &&
      !this.state.idiotReveal
    ) {
      this.state.lastVote.result = VoteResult.IDIOT_REVEALED;
      this.state.lastVote.eliminatedId = null;
      this.state.lastVote.revealedPlayerId = eliminatedId;
      this.state.idiotReveal = {
        playerId: eliminatedId,
        round: this.state.game.round,
        voteRound: this.state.voteRound,
        phaseRevision: this.state.phaseRevision,
        resolution: clone(this.state.lastVote),
      };
      this.addResult(eliminatedId, {
        type: 'idiot-reveal',
        round: this.state.game.round,
        voteRound: this.state.voteRound,
      });
      requireValue(this.state.announcements[0]).message =
        `${this.requirePlayer(eliminatedId).displayName ?? this.requirePlayer(eliminatedId).username} revealed as Idiot, survived execution and lost their vote.`;
      requireValue(this.state.announcements[0]).data = {
        ...requireValue(this.state.announcements[0]).data,
        eliminatedId: null,
        revealedPlayerId: eliminatedId,
      };
      eliminatedId = null;
    }
    recordTimeline(this.state, {
      kind: 'vote',
      visibility: 'public',
      outcome: this.state.lastVote,
    });
    const deadPlayerIds = this.eliminate(eliminatedId ? [eliminatedId] : []);
    if (
      eliminatedId &&
      this.requirePlayer(eliminatedId).role === Role.ELDER &&
      deadPlayerIds.includes(eliminatedId)
    ) {
      this.state.elderExecution = {
        playerId: eliminatedId,
        round: this.state.game.round,
        voteRound: this.state.voteRound,
        phaseRevision: this.state.phaseRevision,
        resolution: clone(this.state.lastVote),
      };
      recordTimeline(this.state, {
        kind: 'suppression',
        visibility: 'public',
        outcome: { ability: 'village', active: true },
      });
      this.addResult(eliminatedId, {
        type: 'elder-execution',
        round: this.state.game.round,
        voteRound: this.state.voteRound,
      });
      this.state.announcements.push({
        type: 'elder-execution',
        message:
          'The Elder was executed. Village special abilities are disabled for the rest of the match.',
        data: { round: this.state.game.round },
      });
    }
    requireValue(this.state.announcements[0]).data = {
      ...requireValue(this.state.announcements[0]).data,
      deadPlayerIds,
    };
    if (deadPlayerIds.length > 1)
      requireValue(this.state.announcements[0]).message =
        `${deadPlayerIds.map((id) => this.requirePlayer(id).displayName ?? this.requirePlayer(id).username).join(' and ')} were eliminated.`;
    if (
      eliminatedId &&
      this.requirePlayer(eliminatedId).role === Role.FOOL &&
      this.state.game.round >= 2
    ) {
      this.complete(
        {
          condition: WinCondition.FOOL_WIN,
          winningTeam: Team.FOOL,
          winnerIds: [eliminatedId],
          reason: 'The primary village execution eliminated the Fool in round two or later.',
        },
        now,
      );
      return;
    }
    if (eliminatedId && this.requirePlayer(eliminatedId).role === Role.TANNER) {
      this.complete(
        {
          condition: WinCondition.TANNER_WIN,
          winningTeam: Team.TANNER,
          winnerIds: [eliminatedId],
          reason: 'The resolved village vote eliminated the Tanner.',
        },
        now,
      );
      return;
    }
    if (
      this.beginHunterShot(
        deadPlayerIds.find((id) => this.requirePlayer(id).role === Role.HUNTER) ?? null,
        'vote',
        now,
      )
    )
      return;
    if (!this.finishIfWon(now)) {
      this.state.game.round++;
      this.state.revoteCandidates = [];
      this.enterPhase(GamePhase.NIGHT, now);
    }
  }

  private beginHunterShot(
    playerId: string | null,
    after: 'night' | 'vote' | 'discussion',
    now: number,
    discussionRemainingMs?: number,
  ): boolean {
    if (
      !playerId ||
      this.requirePlayer(playerId).role !== Role.HUNTER ||
      !this.canUseAbility(this.requirePlayer(playerId))
    )
      return false;
    this.state.pendingHunterShot = {
      playerId,
      after,
      ...(after === 'discussion' ? { discussionRemainingMs } : {}),
    };
    this.enterPhase(GamePhase.HUNTER_SHOT, now);
    return true;
  }

  private resolveHunterShot(targetId: string | null, now: number): void {
    const pending = this.state.pendingHunterShot;
    if (!pending) throw new Error('No pending Hunter decision');
    this.state.pendingHunterShot = null;
    const deadPlayerIds = this.eliminate(
      targetId ? [targetId] : [],
      new Map(targetId ? [[targetId, [{ type: 'hunter', actorId: pending.playerId }]]] : []),
    );
    this.state.announcements.push({
      type: 'hunter-result',
      message: targetId
        ? `${deadPlayerIds.map((id) => this.requirePlayer(id).displayName ?? this.requirePlayer(id).username).join(' and ')} ${deadPlayerIds.length === 1 ? 'was' : 'were'} eliminated by a final shot.`
        : 'Eliminations are resolved.',
      data: { deadPlayerIds, round: this.state.game.round },
    });
    if (this.finishIfWon(now)) return;
    if (pending.after === 'night') this.enterPhase(GamePhase.DAY_DISCUSSION, now);
    else if (pending.after === 'discussion') {
      this.enterPhase(GamePhase.DAY_DISCUSSION, now);
      this.state.deadlineAt = now + requireValue(pending.discussionRemainingMs);
    } else {
      this.state.game.round++;
      this.state.revoteCandidates = [];
      this.enterPhase(GamePhase.NIGHT, now);
    }
  }

  private finishIfWon(now: number): boolean {
    const alive = this.state.game.players.filter((player) => player.isAlive);
    const wolves = alive.filter((player) => isWolfNature(player.role)).length;
    const white = alive.find((player) => player.role === Role.WHITE_WEREWOLF);
    if (white && alive.length === 1) {
      this.complete(
        {
          condition: WinCondition.WHITE_WEREWOLF_WIN,
          winningTeam: Team.WHITE_WEREWOLF,
          winnerIds: [white.id],
          reason: 'The White Werewolf is the last survivor.',
        },
        now,
      );
      return true;
    }
    const mixedPair: string[] =
      this.state.lovers?.objective === 'last-pair' ? this.state.lovers.playerIds : [];
    if (
      mixedPair.length &&
      alive.length === 2 &&
      mixedPair.every((id) => alive.some((player) => player.id === id))
    ) {
      this.complete(
        {
          condition: WinCondition.LOVERS_WIN,
          winningTeam: Team.LOVERS,
          winnerIds: mixedPair,
          reason: 'The mixed-alignment lovers are the final two survivors.',
        },
        now,
      );
      return true;
    }
    const loyalWolves = alive.filter(
      (player) => player.team === Team.WEREWOLF && !mixedPair.includes(player.id),
    ).length;
    const opposition = alive.filter(
      (player) =>
        !(player.team === Team.WEREWOLF && !mixedPair.includes(player.id)) && this.canVote(player),
    ).length;
    const winningTeam =
      wolves === 0
        ? Team.VILLAGE
        : !white && loyalWolves > 0 && loyalWolves >= opposition
          ? Team.WEREWOLF
          : null;
    if (!winningTeam) return false;
    this.complete(
      {
        condition:
          winningTeam === Team.VILLAGE ? WinCondition.VILLAGE_WIN : WinCondition.WEREWOLF_WIN,
        winningTeam,
        winnerIds: this.state.game.players
          .filter((player) => player.team === winningTeam && !mixedPair.includes(player.id))
          .map((player) => player.id),
        reason:
          winningTeam === Team.VILLAGE
            ? 'All werewolves have been eliminated.'
            : 'Loyal werewolves equal or outnumber the remaining opponents.',
      },
      now,
    );
    return true;
  }

  private complete(result: WinResult, now: number): void {
    this.state.winResult = result;
    recordTimeline(this.state, { kind: 'victory', visibility: 'public', outcome: result });
    this.state.game.status = GameStatus.COMPLETED;
    this.enterPhase(GamePhase.GAME_OVER, now);
  }

  private enterPhase(phase: GamePhase, now: number): void {
    if (phase === GamePhase.NIGHT && this.state.diseaseTrigger?.round === this.state.game.round - 1)
      this.state.diseaseTrigger.usedRound = this.state.game.round;
    if (phase === GamePhase.NIGHT && this.state.wolfCubDeath?.round === this.state.game.round - 1)
      this.state.wolfCubDeath.usedRound = this.state.game.round;
    this.state.game.phase = phase;
    this.state.phaseRevision++;
    recordTimeline(this.state, { kind: 'phase', visibility: 'public', outcome: { phase } });
    if (phase === GamePhase.NIGHT && this.state.diseaseTrigger?.usedRound === this.state.game.round)
      recordTimeline(this.state, {
        kind: 'suppression',
        visibility: 'public',
        outcome: { ability: 'pack', active: true },
      });
    this.state.phaseStartedAt = now;
    const { settings } = this.state.game;
    const seconds =
      phase === GamePhase.CUPID_LINK
        ? TIMER_DEFAULTS.CUPID_LINK
        : phase === GamePhase.WITCH_ACTION
          ? TIMER_DEFAULTS.WITCH_ACTION
          : phase === GamePhase.HUNTER_SHOT
            ? TIMER_DEFAULTS.HUNTER_SHOT
            : phase === GamePhase.NIGHT
              ? settings.nightDuration
              : phase === GamePhase.DAY_DISCUSSION
                ? settings.dayDiscussionDuration
                : phase === GamePhase.DAY_VOTING
                  ? settings.dayVotingDuration
                  : null;
    this.state.deadlineAt = seconds === null ? null : now + seconds * 1000;
    this.state.actions = [];
    this.state.votes = [];
    if (
      phase === GamePhase.DAY_DISCUSSION ||
      (phase === GamePhase.DAY_VOTING && this.state.voteRound === 1)
    )
      this.state.lastVote = null;
  }

  private targets(actor: Player): string[] {
    if (this.state.game.phase !== GamePhase.DAY_VOTING && !this.canUseAbility(actor)) return [];
    if (
      this.state.game.phase === GamePhase.HUNTER_SHOT &&
      this.state.pendingHunterShot?.playerId === actor.id
    ) {
      return this.state.game.players.filter((player) => player.isAlive).map((player) => player.id);
    }
    if (!actor.isAlive) return [];
    const alive = this.state.game.players.filter((player) => player.isAlive);
    if (
      this.state.game.phase === GamePhase.DAY_DISCUSSION &&
      actor.role === Role.KNIGHT &&
      !this.state.knightChallenge
    )
      return alive.filter((player) => player.id !== actor.id).map((player) => player.id);
    if (
      this.state.game.phase === GamePhase.CUPID_LINK &&
      this.state.cupidSelection?.playerId === actor.id &&
      !this.state.cupidSelection.decision
    )
      return alive.map((player) => player.id);
    if (
      this.state.game.phase === GamePhase.WITCH_ACTION &&
      actor.role === Role.WITCH &&
      this.state.witchPotions?.poisonAvailable &&
      !this.state.pendingWitchNight?.decision
    )
      return alive.filter((player) => player.id !== actor.id).map((player) => player.id);
    if (this.state.game.phase === GamePhase.DAY_VOTING)
      return alive
        .filter(
          (player) =>
            this.canExecute(player) &&
            (this.state.revoteCandidates.length === 0 ||
              this.state.revoteCandidates.includes(player.id)),
        )
        .map((player) => player.id);
    if (this.state.game.phase !== GamePhase.NIGHT) return [];
    if (isPackRole(actor.role) && packAttackSlots(this.state) === 0) return [];
    switch (actor.role) {
      case Role.WEREWOLF:
      case Role.WOLF_CUB:
      case Role.BEAUTY_WEREWOLF:
      case Role.ALPHA_WEREWOLF:
      case Role.WHITE_WEREWOLF:
        return alive.filter((player) => !isPackRole(player.role)).map((player) => player.id);
      case Role.SEER:
      case Role.FORTUNE_TELLER:
        return alive.filter((player) => player.id !== actor.id).map((player) => player.id);
      case Role.GUARD:
      case Role.DEFENDER:
      case Role.DOCTOR: {
        const previous = this.state.protectionHistory.find(
          (entry) => entry.playerId === actor.id && entry.round === this.state.game.round - 1,
        );
        return alive
          .filter(
            (player) =>
              ((actor.role === Role.DOCTOR && this.state.game.config.allowSelfHeal) ||
                player.id !== actor.id) &&
              player.id !== previous?.targetId,
          )
          .map((player) => player.id);
      }
      default:
        return [];
    }
  }

  private roleDeck(): Role[] {
    const count = this.state.game.players.length;
    const configured = this.state.game.config.roles;
    if (configured.length > 0)
      return configured.flatMap((entry) => Array<Role>(entry.count).fill(entry.role));
    return getDeckRoleCounts(this.state.game.config.deckPreset ?? 'classic', count).flatMap(
      (entry) => Array<Role>(entry.count).fill(entry.role),
    );
  }

  private validateKnightState(saved: SessionSavedState): void {
    const challenge = saved.knightChallenge ?? null;
    const results = saved.privateResults.flatMap((entry) =>
      entry.results
        .filter((result) => result.type === 'challenge')
        .map((result) => ({ playerId: entry.playerId, result })),
    );
    const receipts = saved.receipts.filter((entry) => entry.command.type === 'knight-challenge');
    const invalid = () => {
      throw new Error('Invalid saved Knight challenge');
    };
    if (!challenge) {
      if (results.length || receipts.length) invalid();
      return;
    }
    const actor = saved.game.players.find((player) => player.id === challenge.playerId);
    const target = saved.game.players.find((player) => player.id === challenge.targetId);
    if (
      !actor ||
      assignedRole(saved, actor.id) !== Role.KNIGHT ||
      !target ||
      target.id === actor.id ||
      target.isAlive ||
      !Number.isSafeInteger(challenge.round) ||
      challenge.round < 1 ||
      challenge.round > saved.game.round ||
      !Array.isArray(challenge.deadPlayerIds) ||
      challenge.deadPlayerIds.length !== (isWolfNature(target.role) ? 1 : 2) ||
      new Set(challenge.deadPlayerIds).size !== challenge.deadPlayerIds.length ||
      !challenge.deadPlayerIds.includes(target.id) ||
      challenge.deadPlayerIds.some(
        (id) => !saved.game.players.some((player) => player.id === id && !player.isAlive),
      ) ||
      (!isWolfNature(target.role) &&
        (!challenge.deadPlayerIds.includes(actor.id) || actor.isAlive)) ||
      results.length !== 1 ||
      requireValue(results[0]).playerId !== actor.id ||
      requireValue(results[0]).result.targetId !== challenge.targetId ||
      requireValue(results[0]).result.round !== challenge.round ||
      requireValue(results[0]).result.deadPlayerIds.length !== challenge.deadPlayerIds.length ||
      requireValue(results[0]).result.deadPlayerIds.some(
        (id, index) => id !== challenge.deadPlayerIds[index],
      )
    )
      invalid();
    if (
      receipts.some(
        (entry) =>
          entry.playerId !== challenge.playerId ||
          entry.command.type !== 'knight-challenge' ||
          entry.command.targetId !== challenge.targetId,
      )
    )
      invalid();
  }

  private canVote(player: Player): boolean {
    return player.isAlive && this.state.idiotReveal?.playerId !== player.id;
  }

  private canExecute(player: Player): boolean {
    return !this.canUseAbility(player) || this.state.idiotReveal?.playerId !== player.id;
  }

  private canUseAbility(player: Player): boolean {
    return player.team !== Team.VILLAGE || !this.state.elderExecution;
  }

  private validateIdiotState(saved: SessionSavedState): void {
    const reveal = saved.idiotReveal ?? null;
    const outcomes = saved.privateResults.flatMap((entry) =>
      entry.results
        .filter((result) => result.type === 'idiot-reveal')
        .map((result) => ({ playerId: entry.playerId, result })),
    );
    const invalid: () => never = () => {
      throw new Error('Invalid saved Idiot reveal');
    };
    if (!reveal) {
      if (outcomes.length || saved.lastVote?.result === VoteResult.IDIOT_REVEALED) invalid();
      return;
    }
    const actor = saved.game.players.find((player) => player.id === reveal.playerId);
    if (
      !actor ||
      assignedRole(saved, actor.id) !== Role.IDIOT ||
      !Number.isSafeInteger(reveal.round) ||
      reveal.round < 1 ||
      reveal.round > saved.game.round ||
      ![1, 2].includes(reveal.voteRound) ||
      !Number.isSafeInteger(reveal.phaseRevision) ||
      reveal.phaseRevision < 1 ||
      reveal.phaseRevision >= saved.phaseRevision ||
      !reveal.resolution ||
      reveal.resolution.result !== VoteResult.IDIOT_REVEALED ||
      reveal.resolution.eliminatedId !== null ||
      reveal.resolution.revealedPlayerId !== actor.id ||
      !Array.isArray(reveal.resolution.tally) ||
      !reveal.resolution.tally.length ||
      outcomes.length !== 1 ||
      requireValue(outcomes[0]).playerId !== actor.id ||
      requireValue(outcomes[0]).result.round !== reveal.round ||
      requireValue(outcomes[0]).result.voteRound !== reveal.voteRound
    )
      invalid();
    const tally = reveal.resolution.tally;
    const ids = new Set(saved.game.players.map((player) => player.id));
    if (
      new Set(tally.map((entry) => entry.playerId)).size !== tally.length ||
      tally.some(
        (entry) =>
          !ids.has(entry.playerId) ||
          !Array.isArray(entry.voters) ||
          !Number.isSafeInteger(entry.voteCount) ||
          entry.voteCount < 0 ||
          entry.voteCount !== entry.voters.length ||
          entry.voters.some((id) => !ids.has(id)),
      )
    )
      invalid();
    const voters = tally.flatMap((entry) => entry.voters);
    if (new Set(voters).size !== voters.length) invalid();
    for (const receipt of saved.receipts.filter(
      (entry) =>
        entry.command.type === 'vote' && entry.command.phaseRevision === reveal.phaseRevision,
    )) {
      const parsed = sessionCommandSchema.safeParse(receipt.command);
      if (!parsed.success || parsed.data.type !== 'vote' || parsed.data.matchId !== saved.game.id)
        invalid();
      const targetId = parsed.data.targetId;
      if (
        targetId === null
          ? voters.includes(receipt.playerId)
          : !tally.find((entry) => entry.playerId === targetId)?.voters.includes(receipt.playerId)
      )
        invalid();
    }
    const maximum = Math.max(...tally.map((entry) => entry.voteCount));
    const leaders = tally
      .filter((entry) => entry.voteCount === maximum)
      .map((entry) => entry.playerId);
    if (
      maximum < 1 ||
      !leaders.includes(reveal.playerId) ||
      (leaders.length > 1 &&
        (saved.game.config.tieBreakRule !== TieBreakRule.RANDOM || reveal.voteRound !== 1)) ||
      (leaders.length > 1
        ? reveal.resolution.tiedPlayerIds?.length !== leaders.length ||
          leaders.some((id) => !requireValue(reveal.resolution.tiedPlayerIds).includes(id))
        : reveal.resolution.tiedPlayerIds !== undefined)
    )
      invalid();
    if (saved.votes.some((vote) => vote.voterId === actor.id || vote.targetId === actor.id))
      invalid();
  }

  private addResult(playerId: string, result: SessionPrivateResult): void {
    recordTimeline(this.state, {
      kind: 'finding',
      visibility: 'after-completion',
      actorId: playerId,
      outcome: result,
    });
    let entry = this.state.privateResults.find((value) => value.playerId === playerId);
    if (!entry) {
      entry = { playerId, results: [] };
      this.state.privateResults.push(entry);
    }
    entry.results.push(result);
  }

  private actionPrompt(role: Role | null): string {
    switch (role) {
      case Role.WOLF_CUB:
      case Role.BEAUTY_WEREWOLF:
      case Role.ALPHA_WEREWOLF:
      case Role.WHITE_WEREWOLF:
      case Role.WEREWOLF:
        return 'Choose a village player to attack. Tied wolf choices cause no attack.';
      case Role.SEER:
        return 'Choose another player to learn whether they are a werewolf.';
      case Role.GUARD:
        return 'Choose another player to protect from wolf attacks. You cannot protect yourself or the same player on consecutive nights.';
      case Role.DEFENDER:
        return 'Shield another player from hostile night effects and investigations. You cannot shield yourself or the same player on consecutive nights.';
      case Role.DOCTOR:
        return 'Choose a player to protect. You cannot protect the same player on consecutive nights.';
      default:
        return '';
    }
  }

  private randomIndex(length: number): number {
    const value = this.random();
    if (!Number.isFinite(value) || value < 0 || value >= 1)
      throw new Error('Random input must be in [0, 1)');
    return Math.floor(value * length);
  }

  private validateConfig(config: SessionConfig, settings: GameSettings): void {
    if (!DeckPresetSchema.safeParse(config.deckPreset ?? 'classic').success)
      throw new Error('Invalid deck preset');
    if (config.allowBots !== undefined && typeof config.allowBots !== 'boolean')
      throw new Error('Invalid bot capability');
    if (config.practice !== undefined && typeof config.practice !== 'boolean')
      throw new Error('Invalid practice option');
    if (config.practice && config.allowBots === false)
      throw new Error('Practice requires a private bot-enabled room');
    if (
      !Number.isInteger(config.minPlayers) ||
      !Number.isInteger(config.maxPlayers) ||
      config.minPlayers < 6 ||
      config.maxPlayers > (config.deckSelection?.kind === 'custom' ? MAX_DECK_SEATS : 12) ||
      config.minPlayers > config.maxPlayers
    )
      throw new Error('Session capacity is outside the deck limits');
    if (
      config.practiceRole !== undefined &&
      (!config.practice ||
        config.allowBots !== true ||
        !SESSION_ROLES.includes(config.practiceRole) ||
        !(
          config.deckSelection?.kind === 'custom'
            ? config.deckSelection.definition.roles
            : getDeckRoleCounts(config.deckPreset ?? 'classic', config.maxPlayers)
        ).some((entry) => entry.role === config.practiceRole && entry.count > 0))
    )
      throw new Error(
        'Role reservation requires a private practice deck containing the chosen role',
      );
    if (!Object.values(TieBreakRule).includes(config.tieBreakRule))
      throw new Error('Invalid tie rule');
    if (
      config.edition !== Edition.NORMAL ||
      ![GameMode.CLASSIC, GameMode.QUICK_PLAY, GameMode.CUSTOM, GameMode.SPEED].includes(
        config.mode,
      )
    )
      throw new Error('Unsupported session mode or edition');
    if (typeof config.allowSelfHeal !== 'boolean' || typeof config.revealRoleOnDeath !== 'boolean')
      throw new Error('Invalid game rules');
    if (
      !Array.isArray(config.roles) ||
      config.roles.some(
        (entry) =>
          !SESSION_ROLES.includes(entry.role as (typeof SESSION_ROLES)[number]) ||
          !Number.isInteger(entry.count) ||
          entry.count < 1 ||
          entry.count > MAX_DECK_SEATS ||
          (config.deckSelection?.kind !== 'custom' &&
            !deckHasRole(config.deckPreset ?? 'classic', entry.role)),
      )
    )
      throw new Error('Only supported deck roles are available');
    if (config.roles.length && config.deckSelection?.kind !== 'custom') {
      const total = config.roles.reduce((sum, entry) => sum + entry.count, 0);
      const count = (role: Role) =>
        config.roles
          .filter((entry) => entry.role === role)
          .reduce((sum, entry) => sum + entry.count, 0);
      if (
        total < config.minPlayers ||
        total > config.maxPlayers ||
        [
          Role.SEER,
          Role.DOCTOR,
          Role.WITCH,
          Role.HUNTER,
          Role.CUPID,
          Role.TANNER,
          Role.GUARD,
          Role.KNIGHT,
          Role.IDIOT,
          Role.FORTUNE_TELLER,
          Role.DEFENDER,
          Role.ELDER,
          Role.LITTLE_GIRL,
          Role.MILLER,
          Role.DISEASED_VILLAGER,
        ].some(
          (role) => count(role) !== (deckHasRole(config.deckPreset ?? 'classic', role) ? 1 : 0),
        ) ||
        count(Role.WOLF_CUB) !==
          (deckHasRole(config.deckPreset ?? 'classic', Role.WOLF_CUB) ? 1 : 0) ||
        count(Role.BEAUTY_WEREWOLF) !==
          (deckHasRole(config.deckPreset ?? 'classic', Role.BEAUTY_WEREWOLF) ? 1 : 0) ||
        count(Role.ALPHA_WEREWOLF) !==
          (deckHasRole(config.deckPreset ?? 'classic', Role.ALPHA_WEREWOLF) ? 1 : 0) ||
        count(Role.WHITE_WEREWOLF) !==
          (deckHasRole(config.deckPreset ?? 'classic', Role.WHITE_WEREWOLF) ? 1 : 0) ||
        count(Role.WEREWOLF) +
          count(Role.WOLF_CUB) +
          count(Role.BEAUTY_WEREWOLF) +
          count(Role.ALPHA_WEREWOLF) +
          count(Role.WHITE_WEREWOLF) <
          1 ||
        ([
          'wolf-cub',
          'beauty-werewolf',
          'alpha-werewolf',
          'white-werewolf',
          'investigation',
          'protection',
          'pack-intrigue',
        ].includes(config.deckPreset ?? '') &&
          count(Role.WEREWOLF) +
            count(Role.WOLF_CUB) +
            count(Role.BEAUTY_WEREWOLF) +
            count(Role.ALPHA_WEREWOLF) +
            count(Role.WHITE_WEREWOLF) !==
            Math.floor(total / 4)) ||
        (count(Role.WEREWOLF) +
          count(Role.WOLF_CUB) +
          count(Role.BEAUTY_WEREWOLF) +
          count(Role.ALPHA_WEREWOLF) +
          count(Role.WHITE_WEREWOLF)) *
          2 >=
          total
      )
        throw new Error('Role composition does not match the deck');
    }
    if (
      Object.values(settings).some((value) => !Number.isFinite(value) || value < 1 || value > 3600)
    )
      throw new Error('Phase durations must be between 1 and 3600 seconds');
  }

  private validateIdentity(identity: SessionIdentity): void {
    if (
      !identity ||
      typeof identity.id !== 'string' ||
      !identity.id.trim() ||
      identity.id.length > 128 ||
      typeof identity.username !== 'string' ||
      !identity.username.trim() ||
      identity.username.length > 64
    )
      throw new Error('Invalid player identity');
    if (
      identity.characterVariant !== undefined &&
      !CharacterVariantSchema.safeParse(identity.characterVariant).success
    )
      throw new Error('Invalid character variant');
    if (
      identity.characterLook !== undefined &&
      !CharacterLookSchema.safeParse(identity.characterLook).success
    )
      throw new Error('Invalid character look');
    if (
      identity.characterPreset !== undefined &&
      !CharacterPresetSelectionSchema.safeParse(identity.characterPreset).success
    )
      throw new Error('Invalid character preset');
  }

  private validateWitchState(saved: SessionSavedState): void {
    const potions = saved.witchPotions ?? null;
    const pending = saved.pendingWitchNight ?? null;
    const startedWitch = sessionHasRole(saved, Role.WITCH) && saved.game.round > 0;
    if (!startedWitch) {
      if (potions || pending || saved.game.phase === GamePhase.WITCH_ACTION)
        throw new Error('Unexpected Witch state');
      return;
    }
    const witches = saved.game.players.filter(
      (player) => assignedRole(saved, player.id) === Role.WITCH,
    );
    if (
      !potions ||
      witches.length !== 1 ||
      potions.playerId !== requireValue(witches[0]).id ||
      typeof potions.healAvailable !== 'boolean' ||
      typeof potions.poisonAvailable !== 'boolean'
    )
      throw new Error('Invalid Witch inventory');
    const witch = requireValue(witches[0]);
    for (const potion of ['heal', 'poison'] as const) {
      const uses = saved.receipts.filter(
        (receipt) =>
          receipt.playerId === witch.id &&
          receipt.command.type === 'witch-action' &&
          receipt.command.potion === potion,
      ).length;
      const available = potion === 'heal' ? potions.healAvailable : potions.poisonAvailable;
      const outcomes =
        saved.privateResults
          .find((entry) => entry.playerId === witch.id)
          ?.results.filter((result) => result.type === 'potion' && result.potion === potion)
          .length ?? 0;
      const pendingUse = pending?.decision?.potion === potion ? 1 : 0;
      if (
        uses > 1 ||
        outcomes + pendingUse > 1 ||
        available !== !(uses > 0 || outcomes > 0 || pendingUse > 0)
      )
        throw new Error('Witch inventory disagrees with accepted decisions');
    }
    if ((saved.game.phase === GamePhase.WITCH_ACTION) !== (pending !== null))
      throw new Error('Invalid pending Witch stage');
    if (!pending) return;
    if (
      saved.game.status !== GameStatus.IN_PROGRESS ||
      !Array.isArray(pending.actions) ||
      pending.actions.length > saved.game.players.length ||
      saved.actions.length !== 0
    )
      throw new Error('Invalid frozen night');
    const actors = new Set<string>();
    for (const action of pending.actions) {
      const actor = saved.game.players.find((player) => player.id === action.actorId);
      const target = saved.game.players.find((player) => player.id === action.targetId);
      const parsed = sessionCommandSchema.safeParse({
        commandId: 'restore',
        matchId: saved.game.id,
        phaseRevision: saved.phaseRevision,
        type: 'night-action',
        actionType: action.type,
        targetId: action.targetId,
      });
      if (
        !parsed.success ||
        !actor?.isAlive ||
        actors.has(actor.id) ||
        actionForRole(actor.role) !== action.type ||
        (action.targetId !== null &&
          (!target?.isAlive ||
            (isPackRole(actor.role) && isPackRole(target.role)) ||
            (actor.role === Role.SEER && target.id === actor.id)))
      )
        throw new Error('Invalid frozen night action');
      actors.add(actor.id);
    }
    if (wolfVictim(pending.actions) !== pending.attackedPlayerId)
      throw new Error('Invalid frozen wolf attack');
    const receipt = saved.receipts.find(
      (entry) =>
        entry.playerId === witch.id &&
        entry.command.type === 'witch-action' &&
        entry.command.phaseRevision === saved.phaseRevision,
    );
    if (pending.decision === null) {
      if (receipt) throw new Error('Accepted potion decision is missing');
      return;
    }
    const parsed = WitchDecisionSchema.safeParse(pending.decision);
    if (!parsed.success || !witch.isAlive || !receipt || receipt.command.type !== 'witch-action')
      throw new Error('Invalid saved potion decision');
    const decision = parsed.data;
    if (
      receipt.command.potion !== decision.potion ||
      (decision.potion === 'heal' &&
        (receipt.command.potion !== 'heal' || receipt.command.targetId !== decision.targetId)) ||
      (decision.potion === 'poison' &&
        (receipt.command.potion !== 'poison' || receipt.command.targetId !== decision.targetId))
    )
      throw new Error('Potion decision disagrees with receipt');
    if (
      decision.potion === 'heal' &&
      (potions.healAvailable ||
        !(
          decision.targetId ??
          (frozenVictims(pending).length === 1 ? pending.attackedPlayerId : null)
        ) ||
        !frozenVictims(pending).includes(
          decision.targetId ?? requireValue(pending.attackedPlayerId),
        ) ||
        (!saved.game.config.allowSelfHeal &&
          (decision.targetId ?? pending.attackedPlayerId) === witch.id))
    )
      throw new Error('Invalid saved healing');
    if (
      decision.potion === 'poison' &&
      (potions.poisonAvailable ||
        decision.targetId === witch.id ||
        !saved.game.players.some((player) => player.id === decision.targetId && player.isAlive))
    )
      throw new Error('Invalid saved poison');
  }

  private validateProtectionState(
    saved: SessionSavedState,
    role: Role.GUARD | Role.DEFENDER,
    actionType: NightActionType.GUARD_PROTECT | NightActionType.DEFENDER_PROTECT,
  ): void {
    const label = role === Role.GUARD ? 'Guard' : 'Defender';
    if (!sessionHasRole(saved, role) || saved.game.round === 0) return;
    const protectors = saved.game.players.filter(
      (player) => assignedRole(saved, player.id) === role,
    );
    if (protectors.length !== 1) throw new Error(`Invalid ${label} role`);
    const protector = requireValue(protectors[0]);
    const outcomes =
      saved.privateResults
        .find((entry) => entry.playerId === protector.id)
        ?.results.filter(
          (result): result is Extract<SessionPrivateResult, { type: 'protection' }> =>
            result.type === 'protection',
        ) ?? [];
    const validTarget = (id: string | null) =>
      id === null || (id !== protector.id && saved.game.players.some((player) => player.id === id));
    if (
      outcomes.some(
        (result, index) =>
          result.round !== index + 1 ||
          !validTarget(result.targetId) ||
          typeof result.saved !== 'boolean' ||
          (result.targetId !== null && result.targetId === outcomes[index - 1]?.targetId),
      )
    )
      throw new Error(`Invalid ${label} protection outcomes`);
    const history = saved.protectionHistory.filter((entry) => entry.playerId === protector.id);
    const latest = outcomes.at(-1);
    if (
      history.length !== (latest ? 1 : 0) ||
      (latest &&
        (requireValue(history[0]).round !== latest.round ||
          requireValue(history[0]).targetId !== latest.targetId))
    )
      throw new Error(`${label} history disagrees with completed protection`);
    const completedRound = latest?.round ?? 0;
    if (completedRound > saved.game.round) throw new Error(`Invalid ${label} history round`);
    if (protector.isAlive && protector.role === role && !saved.elderExecution) {
      const previousNight = [GamePhase.NIGHT, GamePhase.WITCH_ACTION].includes(saved.game.phase);
      const expectedRound = saved.game.round - (previousNight ? 1 : 0);
      if (saved.game.status === GameStatus.ABANDONED) {
        if (completedRound < saved.game.round - 1)
          throw new Error(`Missing ${label} protection history`);
      } else if (completedRound !== expectedRound)
        throw new Error(`Missing ${label} protection history`);
    }
    const frozen = saved.game.phase === GamePhase.WITCH_ACTION;
    if (saved.game.phase !== GamePhase.NIGHT && !frozen) return;
    const actions = frozen ? requireValue(saved.pendingWitchNight).actions : saved.actions;
    const guardActions = actions.filter(
      (action) =>
        (action.actorId === protector.id && action.type !== NightActionType.WEREWOLF_KILL) ||
        action.type === actionType,
    );
    const phaseRevision = saved.phaseRevision - (frozen ? 1 : 0);
    const receipts = saved.receipts.filter(
      (entry) =>
        entry.playerId === protector.id &&
        entry.command.type === 'night-action' &&
        entry.command.actionType === actionType &&
        entry.command.phaseRevision === phaseRevision,
    );
    if (guardActions.length > 1 || receipts.length !== guardActions.length)
      throw new Error(`${label} decision disagrees with receipt`);
    const action = guardActions[0];
    if (!action) return;
    const receipt = requireValue(receipts[0]);
    const command = sessionCommandSchema.safeParse(receipt.command);
    const previousTarget = latest?.round === saved.game.round - 1 ? latest.targetId : null;
    if (
      !protector.isAlive ||
      action.actorId !== protector.id ||
      action.type !== actionType ||
      !command.success ||
      command.data.type !== 'night-action' ||
      command.data.actionType !== actionType ||
      command.data.matchId !== saved.game.id ||
      command.data.targetId !== action.targetId ||
      !validTarget(action.targetId) ||
      (action.targetId !== null &&
        (action.targetId === previousTarget ||
          !saved.game.players.some((player) => player.id === action.targetId && player.isAlive)))
    )
      throw new Error(`Invalid saved ${label} protection`);
  }

  private validateInvestigationState(saved: SessionSavedState): void {
    const defenderDeck = sessionHasRole(saved, Role.DEFENDER);
    const shields = saved.privateResults.flatMap((entry) =>
      assignedRole(saved, entry.playerId) === Role.DEFENDER
        ? entry.results.filter((result) => result.type === 'protection')
        : [],
    );
    const seen = new Set<string>();
    for (const entry of saved.privateResults)
      for (const result of entry.results) {
        if (result.type !== 'investigation') continue;
        const actor = saved.game.players.find((player) => player.id === entry.playerId);
        const shielded = shields.some(
          (shield) => shield.round === result.round && shield.targetId === result.targetId,
        );
        const key = `${entry.playerId}:${result.round}`;
        if (
          !actor ||
          assignedRole(saved, actor.id) !== Role.SEER ||
          !Number.isSafeInteger(result.round) ||
          result.round < 1 ||
          result.round > saved.game.round ||
          result.targetId === actor.id ||
          !saved.game.players.some((player) => player.id === result.targetId) ||
          seen.has(key) ||
          (result.team !== null && ![Team.VILLAGE, Team.WEREWOLF].includes(result.team)) ||
          (result.team === null) !== shielded ||
          (!defenderDeck && result.team === null) ||
          (!sessionHasRole(saved, Role.ALPHA_WEREWOLF) &&
            !shielded &&
            result.team !== observedSeerTeam(saved, result.targetId, result.round))
        )
          throw new Error('Invalid saved shielded investigation');
        seen.add(key);
      }
    const seer = saved.game.players.find((player) => assignedRole(saved, player.id) === Role.SEER);
    if (!seer) return;
    const findings = saved.privateResults
      .flatMap((entry) =>
        entry.playerId === seer.id
          ? entry.results.filter((result) => result.type === 'investigation')
          : [],
      )
      .sort((a, b) => a.round - b.round);
    const pendingRevision =
      saved.game.phase === GamePhase.NIGHT
        ? saved.phaseRevision
        : saved.game.phase === GamePhase.WITCH_ACTION
          ? saved.phaseRevision - 1
          : null;
    if (pendingRevision !== null) {
      const actions = (
        saved.game.phase === GamePhase.WITCH_ACTION
          ? (saved.pendingWitchNight?.actions ?? [])
          : saved.actions
      ).filter((action) => action.type === NightActionType.SEER_INVESTIGATE);
      const pendingReceipts = saved.receipts.filter(
        (entry) =>
          entry.playerId === seer.id &&
          entry.command.type === 'night-action' &&
          entry.command.actionType === NightActionType.SEER_INVESTIGATE &&
          entry.command.phaseRevision === pendingRevision,
      );
      if (actions.length > 1 || actions.length !== pendingReceipts.length)
        throw new Error('Saved Seer action disagrees with receipt');
      const action = actions[0],
        receipt = pendingReceipts[0];
      if (action && receipt) {
        const parsed = sessionCommandSchema.safeParse(receipt.command);
        if (
          !seer.isAlive ||
          seer.role !== Role.SEER ||
          action.actorId !== seer.id ||
          !parsed.success ||
          parsed.data.type !== 'night-action' ||
          parsed.data.matchId !== saved.game.id ||
          parsed.data.targetId !== action.targetId ||
          action.secondaryTargetId !== undefined ||
          (action.targetId !== null &&
            !saved.game.players.some(
              (player) => player.id === action.targetId && player.isAlive && player.id !== seer.id,
            ))
        )
          throw new Error('Saved Seer action disagrees with receipt');
      }
    }
    const receipts = saved.receipts
      .filter(
        (entry) =>
          entry.playerId === seer.id &&
          entry.command.type === 'night-action' &&
          entry.command.actionType === NightActionType.SEER_INVESTIGATE &&
          entry.command.targetId !== null &&
          entry.command.phaseRevision !== pendingRevision,
      )
      .sort((a, b) => a.command.phaseRevision - b.command.phaseRevision);
    const last = receipts.at(-1);
    // Cancellation drops the frozen night; version-1 saves retain its receipt but no finding.
    if (
      saved.game.status === GameStatus.ABANDONED &&
      last &&
      (saved.phaseRevision - last.command.phaseRevision === 1 ||
        (sessionHasRole(saved, Role.WITCH) &&
          saved.phaseRevision - last.command.phaseRevision === 2)) &&
      !findings.some((finding) => finding.round === saved.game.round)
    )
      receipts.pop();
    if (
      (saved.receipts.length < 2048 && receipts.length !== findings.length) ||
      receipts.length > findings.length
    )
      throw new Error('Saved Seer findings disagree with receipts');
    const retainedFindings = findings.slice(findings.length - receipts.length);
    for (let index = 0; index < receipts.length; index++) {
      const receipt = requireValue(receipts[index]),
        finding = requireValue(retainedFindings[index]);
      const parsed = sessionCommandSchema.safeParse(receipt.command);
      if (
        !parsed.success ||
        parsed.data.type !== 'night-action' ||
        parsed.data.matchId !== saved.game.id ||
        finding.type !== 'investigation' ||
        parsed.data.targetId !== finding.targetId
      )
        throw new Error('Saved Seer findings disagree with receipts');
    }
  }

  private validateCupidState(saved: SessionSavedState): void {
    const selection = saved.cupidSelection ?? null,
      lovers = saved.lovers ?? null;
    const started = sessionHasRole(saved, Role.CUPID) && saved.game.round > 0;
    if (!started) {
      if (selection || lovers || saved.game.phase === GamePhase.CUPID_LINK)
        throw new Error('Unexpected Cupid state');
      return;
    }
    const actors = saved.game.players.filter(
      (player) => assignedRole(saved, player.id) === Role.CUPID,
    );
    if (
      !selection ||
      actors.length !== 1 ||
      selection.playerId !== requireValue(actors[0]).id ||
      typeof selection.resolved !== 'boolean'
    )
      throw new Error('Invalid Cupid inventory');
    const opening = saved.game.phase === GamePhase.CUPID_LINK;
    if (
      opening === selection.resolved ||
      (opening &&
        (saved.game.round !== 1 ||
          !requireValue(actors[0]).isAlive ||
          saved.game.status !== GameStatus.IN_PROGRESS))
    )
      throw new Error('Invalid Cupid opening stage');
    const receipts = saved.receipts.filter((receipt) => receipt.command.type === 'cupid-link');
    if (
      receipts.length > 1 ||
      receipts.some(
        (receipt) =>
          receipt.playerId !== selection.playerId ||
          receipt.command.phaseRevision !== (selection.openingPhaseRevision ?? 1),
      )
    )
      throw new Error('Invalid Cupid receipts');
    if (selection.decision === null) {
      if (lovers || receipts.length) throw new Error('Accepted Cupid decision is missing');
      return;
    }
    const parsed = CupidDecisionSchema.safeParse(selection.decision);
    if (!parsed.success) throw new Error('Invalid Cupid decision');
    const receipt = receipts[0];
    if (receipt) {
      const command = sessionCommandSchema.safeParse(receipt.command);
      if (
        !command.success ||
        command.data.type !== 'cupid-link' ||
        command.data.matchId !== saved.game.id ||
        JSON.stringify(command.data.targetIds) !== JSON.stringify(parsed.data.targetIds)
      )
        throw new Error('Cupid decision disagrees with receipt');
    } else if (
      opening ||
      saved.receipts.length !== 2048 ||
      saved.receipts.some(
        (entry) => entry.command.phaseRevision <= (selection.openingPhaseRevision ?? 1),
      )
    ) {
      throw new Error('Cupid decision receipt is missing');
    }
    const ids = parsed.data.targetIds;
    if (ids === null) {
      if (lovers) throw new Error('Skipped Cupid has a pair');
      return;
    }
    const pair = ids.map((id) => saved.game.players.find((player) => player.id === id));
    if (
      !lovers ||
      !pair[0] ||
      !pair[1] ||
      JSON.stringify(lovers.playerIds) !== JSON.stringify(ids) ||
      lovers.objective !== (pair[0].team === pair[1].team ? 'team' : 'last-pair') ||
      (opening && pair.some((player) => !requireValue(player).isAlive)) ||
      pair[0].isAlive !== pair[1].isAlive
    )
      throw new Error('Invalid saved lover pair');
  }

  private validateTime(now: number): void {
    if (!Number.isFinite(now) || now < 0 || now > 8.64e15)
      throw new Error('Invalid authority time');
  }

  private requireTime(now: number): void {
    this.validateTime(now);
    if (now < this.state.lastNow) throw new Error('Authority time must be monotonic');
  }

  private touch(now: number): void {
    this.state.lastNow = now;
    this.state.revision++;
    this.state.game.updatedAt = new Date(now).toISOString();
  }

  private player(playerId: string): Player | undefined {
    return this.state.game.players.find((player) => player.id === playerId);
  }

  private requirePlayer(playerId: string): Player {
    const player = this.player(playerId);
    if (!player) throw new Error('Player is not admitted to this session');
    return player;
  }
}
