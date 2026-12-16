import type {
  CharacterVariant,
  GenderPreference,
  CharacterGaze,
  CharacterPose,
} from './appearance';
import type { CharacterLook } from './characterLook';
import type { CharacterPresetSelection } from './characterPresets';
import type { DeckSelection } from './deckDefinition';
import type { DeckPreset } from './decks';
import {
  ChatChannel,
  DeathCause,
  Edition,
  GameMode,
  GamePhase,
  GameStatus,
  MessageType,
  NightActionType,
  Role,
  RoleCategory,
  Team,
  TieBreakRule,
  VoteResult,
  WinCondition,
} from './enums';

// ===== User Types =====
export interface User {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
  avatar: string | null;
  stats: UserStats;
  settings: UserSettings;
  createdAt: string;
  updatedAt: string;
}

export interface UserStats {
  gamesPlayed: number;
  gamesWon: number;
  winRate: number;
  favoriteRole: Role | null;
  totalKills: number;
  totalSaves: number;
  longestStreak: number;
}

export interface UserSettings {
  characterPreset?: CharacterPresetSelection;
  characterLook?: CharacterLook;
  gender?: GenderPreference;
  language: string;
  volume: number;
  textSize: 'small' | 'medium' | 'large';
  colorblindMode: boolean;
  notifications: boolean;
  soundEnabled: boolean;
}

// ===== Auth Types =====
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
}

// ===== Game Types =====
export interface GameConfig {
  practiceRole?: Role;
  deckSelection?: DeckSelection;
  deckPreset?: DeckPreset;
  allowBots?: boolean;
  practice?: boolean;
  edition: Edition;
  mode: GameMode;
  maxPlayers: number;
  minPlayers: number;
  roles: RoleConfig[];
  tieBreakRule: TieBreakRule;
  revealRoleOnDeath: boolean;
  allowSelfHeal: boolean;
}

export interface RoleConfig {
  role: Role;
  count: number;
}

export interface GameSettings {
  nightDuration: number;
  dayDiscussionDuration: number;
  dayVotingDuration: number;
  night0Duration: number;
  gracePeriod: number;
}

export interface Game {
  id: string;
  code: string;
  hostId: string;
  status: GameStatus;
  phase: GamePhase;
  round: number;
  config: GameConfig;
  settings: GameSettings;
  players: Player[];
  createdAt: string;
  updatedAt: string;
}

export interface Player {
  characterPreset?: CharacterPresetSelection;
  characterPose?: CharacterPose;
  characterGaze?: CharacterGaze;
  characterVariant?: CharacterVariant;
  characterLook?: CharacterLook;
  isBot?: boolean;
  id: string;
  userId: string;
  username: string;
  displayName: string | null;
  avatar: string | null;
  gameId: string;
  role: Role | null;
  team: Team | null;
  isAlive: boolean;
  isConnected: boolean;
  isReady: boolean;
  position: number;
  statusEffects: StatusEffect[];
}

export interface StatusEffect {
  type: string;
  duration: number | null;
  data?: Record<string, unknown>;
}

// ===== Night Action Types =====
export interface NightAction {
  type: NightActionType;
  actorId: string;
  targetId: string | null;
  secondaryTargetId?: string | null;
  data?: Record<string, unknown>;
}

export interface NightResolutionResult {
  deaths: Death[];
  protections: string[];
  investigations: Investigation[];
  conversions: Conversion[];
  announcements: GameAnnouncement[];
}

export interface Death {
  playerId: string;
  cause: DeathCause;
  killedBy: string | null;
}

export interface Investigation {
  investigatorId: string;
  targetId: string;
  result: Team;
}

export interface Conversion {
  converterId: string;
  targetId: string;
  fromRole: Role;
  toRole: Role;
}

// ===== Vote Types =====
export interface Vote {
  voterId: string;
  targetId: string | null;
  round: number;
}

export interface VoteResolution {
  revealedPlayerId?: string;
  result: VoteResult;
  eliminatedId: string | null;
  tally: VoteTally[];
  tiedPlayerIds?: string[];
}

export interface VoteTally {
  playerId: string;
  voteCount: number;
  voters: string[];
}

// ===== Chat Types =====
export interface ChatMessage {
  id: string;
  gameId: string;
  senderId: string;
  senderName: string;
  content: string;
  type: MessageType;
  channel: ChatChannel;
  timestamp: string;
}

// ===== Game Event Types =====
export interface GameEvent {
  id: string;
  gameId: string;
  type: string;
  round: number;
  phase: GamePhase;
  actorId: string | null;
  targetId: string | null;
  data: Record<string, unknown>;
  visibleTo: string[];
  timestamp: string;
}

export interface GameAnnouncement {
  type: string;
  message: string;
  data?: Record<string, unknown>;
}

// ===== Role Definition =====
export interface RoleDefinition {
  id: string;
  name: string;
  role: Role;
  team: Team;
  category: RoleCategory;
  edition: Edition;
  description: string;
  abilities: RoleAbility[];
  nightOrder: number;
}

export interface RoleAbility {
  name: string;
  description: string;
  actionType: NightActionType;
  usesPerGame: number | null;
  isPassive: boolean;
}

// ===== Win Condition =====
export interface WinResult {
  condition: WinCondition;
  winningTeam: Team;
  winnerIds: string[];
  reason: string;
}

// ===== State =====
export interface GameState {
  game: Game;
  myPlayer: Player | null;
  myRole: Role | null;
  myTeam: Team | null;
  actionRequired: boolean;
  actionPrompt: string | null;
  timer: TimerState | null;
  votes: PublicVoteState;
  chat: ChatMessage[];
  announcements: GameAnnouncement[];
  alivePlayerIds: string[];
  deadPlayerIds: string[];
}

export interface TimerState {
  phase: GamePhase;
  endsAt: string;
  durationMs: number;
  remainingMs: number;
}

export interface PublicVoteState {
  eligibleVoterIds?: string[];
  round: number;
  hasVoted: string[];
  myVote: string | null;
  tally: VoteTally[] | null;
  isRevealed: boolean;
}

// ===== Friend Types =====
export interface FriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface Friend {
  id: string;
  userId: string;
  username: string;
  displayName: string | null;
  avatar: string | null;
  isOnline: boolean;
  currentGameId: string | null;
}

// ===== Leaderboard =====
export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  avatar: string | null;
  gamesPlayed: number;
  gamesWon: number;
  winRate: number;
}

// ===== API Responses =====
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface ApiError {
  success: false;
  error: string;
  message: string;
  statusCode: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
