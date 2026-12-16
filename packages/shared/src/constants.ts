// Timer defaults (in seconds)
export const TIMER_DEFAULTS = {
  NIGHT_0: 60,
  NIGHT: 90,
  DAY_DISCUSSION: 300,
  DAY_VOTING: 90,
  RESOLUTION: 10,
  GRACE_PERIOD: 60,
  HUNTER_SHOT: 30,
  WITCH_ACTION: 30,
  CUPID_LINK: 30,
} as const;

// Player limits
export const PLAYER_LIMITS = {
  MIN_PLAYERS: 6,
  MAX_PLAYERS: 12,
  MIN_WEREWOLVES: 1,
} as const;

// Game code
export const GAME_CODE = {
  LENGTH: 6,
  CHARACTERS: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', // Removed ambiguous: 0,O,1,I
} as const;

// Werewolf ratio: 1 werewolf per 3-4 village players
export const BALANCE = {
  WEREWOLF_RATIO_MIN: 0.2, // Minimum 20% werewolves
  WEREWOLF_RATIO_MAX: 0.33, // Maximum 33% werewolves
  MIN_SPECIAL_ROLES: 2, // At least seer + doctor for balance
} as const;

// Night action resolution order (lower = earlier)
export const NIGHT_ORDER = {
  WHITE_WEREWOLF_KILL: 10,
  ALPHA_CONVERT: 20,
  WEREWOLF_KILL: 30,
  SEER_INVESTIGATE: 40,
  FORTUNE_TELLER_INVESTIGATE: 40,
  GUARD_PROTECT: 50,
  DOCTOR_PROTECT: 50,
  DEFENDER_PROTECT: 50,
  WITCH_SEE: 60,
  WITCH_HEAL: 70,
  WITCH_POISON: 80,
  BEAUTY_CHARM: 90,
  LITTLE_GIRL_PEEK: 100,
} as const;

// Chat
export const CHAT = {
  MAX_MESSAGE_LENGTH: 500,
  MAX_MESSAGES_PER_GAME: 5000,
} as const;

// Rate limiting
export const RATE_LIMITS = {
  AUTH_ATTEMPTS: 5,
  AUTH_WINDOW_MINUTES: 15,
  API_CALLS_PER_MINUTE: 100,
  WEBSOCKET_EVENTS_PER_SECOND: 30,
} as const;

// Disconnection
export const DISCONNECTION = {
  GRACE_PERIOD_MS: 60000, // 60 seconds
  AFK_TIMEOUT_MS: 300000, // 5 minutes
  CLEANUP_INACTIVE_GAME_MS: 1800000, // 30 minutes
} as const;

// Win condition check priority (lower = checked first)
export const WIN_PRIORITY = {
  TANNER: 10,
  FOOL: 20,
  LOVERS: 30,
  VILLAGE: 40,
  WEREWOLF: 50,
  WHITE_WEREWOLF: 60,
} as const;

// Pagination
export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
} as const;
