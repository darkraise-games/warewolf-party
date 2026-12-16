import type { GamePhase } from './enums';
import type { QuickHuntSnapshot, QuickHuntCommand } from './quickHunt';
import type { SessionCommand, SessionCommandResult, SessionSnapshot } from './session';
import type {
  ChatMessage,
  GameAnnouncement,
  GameState,
  NightAction,
  Player,
  Vote,
  VoteResolution,
  WinResult,
} from './types';

// ===== Client -> Server Events =====
export interface ClientToServerEvents {
  'quick-hunt:command': (data: { gameId: string; command: QuickHuntCommand }, acknowledgement: (result: SessionCommandResult) => void) => void;
  'game:command': (data: { gameId: string; command: SessionCommand }, acknowledgement: (result: SessionCommandResult) => void) => void;
  'game:join': (data: { gameId: string }) => void;
  'game:leave': (data: { gameId: string }) => void;
  'game:player:ready': (data: { gameId: string; ready: boolean }) => void;
  'game:player:add-ai': (data: { gameId: string }) => void;
  'game:start': (data: { gameId: string }) => void;
  'game:action': (data: { gameId: string; action: NightAction }) => void;
  'game:vote:cast': (data: { gameId: string; vote: Vote }) => void;
  'game:chat:message': (data: { gameId: string; content: string; channel: string }) => void;
  'game:reconnect': (data: { gameId: string }) => void;
}

// ===== Server -> Client Events =====
export interface ServerToClientEvents {
  'quick-hunt:state': (data: QuickHuntSnapshot) => void;
  // Connection
  'connection:authenticated': (data: { userId: string }) => void;
  'connection:error': (data: { message: string }) => void;

  // Game state
  'game:state:full': (data: SessionSnapshot) => void;
  'game:rematch': (data: { gameId: string }) => void;
  'game:state:delta': (data: Partial<GameState>) => void;

  // Player events
  'game:player:joined': (data: { player: Player }) => void;
  'game:player:left': (data: { playerId: string }) => void;
  'game:player:ready': (data: { playerId: string; ready: boolean }) => void;
  'game:player:disconnected': (data: { playerId: string }) => void;
  'game:player:reconnected': (data: { playerId: string }) => void;

  // Phase events
  'game:phase:change': (data: {
    phase: GamePhase;
    round: number;
    timer: { endsAt: string; durationMs: number };
  }) => void;
  'game:phase:night:start': (data: { round: number; actionRequired: boolean; actionPrompt: string | null }) => void;
  'game:phase:day:start': (data: { round: number; announcements: GameAnnouncement[] }) => void;
  'game:phase:voting:start': (data: { round: number }) => void;

  // Action events
  'game:action:required': (data: { actionPrompt: string; timeoutMs: number }) => void;
  'game:action:confirmed': (data: { type: string }) => void;

  // Vote events
  'game:vote:updated': (data: { hasVoted: string[] }) => void;
  'game:vote:result': (data: VoteResolution) => void;

  // Death events
  'game:death': (data: { playerId: string; cause: string; roleReveal: string | null }) => void;

  // Chat
  'game:chat:message': (data: ChatMessage) => void;

  // Game end
  'game:over': (data: WinResult & { allRoles: Record<string, string> }) => void;

  // Hunter special
  'game:hunter:shoot': (data: { hunterId: string; timeoutMs: number }) => void;

  // Error
  'game:error': (data: { message: string; code: string }) => void;
}

// ===== Event Names (for type-safe usage) =====
export const CLIENT_EVENTS = {
  GAME_COMMAND: 'game:command',
  GAME_JOIN: 'game:join',
  GAME_LEAVE: 'game:leave',
  GAME_PLAYER_READY: 'game:player:ready',
  GAME_PLAYER_ADD_AI: 'game:player:add-ai',
  GAME_START: 'game:start',
  GAME_ACTION: 'game:action',
  GAME_VOTE_CAST: 'game:vote:cast',
  GAME_CHAT_MESSAGE: 'game:chat:message',
  GAME_RECONNECT: 'game:reconnect',
} as const;

export const SERVER_EVENTS = {
  GAME_REMATCH: 'game:rematch',
  CONNECTION_AUTHENTICATED: 'connection:authenticated',
  CONNECTION_ERROR: 'connection:error',
  GAME_STATE_FULL: 'game:state:full',
  GAME_STATE_DELTA: 'game:state:delta',
  GAME_PLAYER_JOINED: 'game:player:joined',
  GAME_PLAYER_LEFT: 'game:player:left',
  GAME_PLAYER_READY: 'game:player:ready',
  GAME_PLAYER_DISCONNECTED: 'game:player:disconnected',
  GAME_PLAYER_RECONNECTED: 'game:player:reconnected',
  GAME_PHASE_CHANGE: 'game:phase:change',
  GAME_PHASE_NIGHT_START: 'game:phase:night:start',
  GAME_PHASE_DAY_START: 'game:phase:day:start',
  GAME_PHASE_VOTING_START: 'game:phase:voting:start',
  GAME_ACTION_REQUIRED: 'game:action:required',
  GAME_ACTION_CONFIRMED: 'game:action:confirmed',
  GAME_VOTE_UPDATED: 'game:vote:updated',
  GAME_VOTE_RESULT: 'game:vote:result',
  GAME_DEATH: 'game:death',
  GAME_CHAT_MESSAGE: 'game:chat:message',
  GAME_OVER: 'game:over',
  GAME_HUNTER_SHOOT: 'game:hunter:shoot',
  GAME_ERROR: 'game:error',
} as const;
