import { GamePhase, GameStatus } from '@warewolf-party/shared';

export interface GameStateContext {
  phase: GamePhase;
  status: GameStatus;
  round: number;
  playerCount: number;
  aliveCount: number;
  aliveWerewolfCount: number;
  aliveVillagerCount: number;
}

const VALID_TRANSITIONS: Record<GamePhase, GamePhase[]> = {
  [GamePhase.LOBBY]: [GamePhase.SETUP],
  [GamePhase.SETUP]: [GamePhase.NIGHT_0, GamePhase.NIGHT],
  [GamePhase.NIGHT_0]: [GamePhase.NIGHT, GamePhase.DAY_DISCUSSION],
  [GamePhase.NIGHT]: [GamePhase.DAY_DISCUSSION, GamePhase.HUNTER_SHOT],
  [GamePhase.DAY_DISCUSSION]: [GamePhase.DAY_VOTING],
  [GamePhase.DAY_VOTING]: [GamePhase.RESOLUTION],
  [GamePhase.RESOLUTION]: [GamePhase.NIGHT, GamePhase.GAME_OVER, GamePhase.HUNTER_SHOT],
  [GamePhase.HUNTER_SHOT]: [GamePhase.NIGHT, GamePhase.DAY_DISCUSSION, GamePhase.GAME_OVER],
  // Potion decisions are owned by GameSession rather than this legacy helper.
  [GamePhase.WITCH_ACTION]: [],
  [GamePhase.CUPID_LINK]: [],
  [GamePhase.GAME_OVER]: [],
};

export class GameStateMachine {
  private context: GameStateContext;

  constructor(initialContext?: Partial<GameStateContext>) {
    this.context = {
      phase: GamePhase.LOBBY,
      status: GameStatus.LOBBY,
      round: 0,
      playerCount: 0,
      aliveCount: 0,
      aliveWerewolfCount: 0,
      aliveVillagerCount: 0,
      ...initialContext,
    };
  }

  getPhase(): GamePhase {
    return this.context.phase;
  }

  getStatus(): GameStatus {
    return this.context.status;
  }

  getRound(): number {
    return this.context.round;
  }

  getContext(): Readonly<GameStateContext> {
    return { ...this.context };
  }

  canTransition(to: GamePhase): boolean {
    const allowed = VALID_TRANSITIONS[this.context.phase];
    return allowed !== undefined && allowed.includes(to);
  }

  transition(to: GamePhase): void {
    if (!this.canTransition(to)) {
      throw new Error(`Invalid phase transition: ${this.context.phase} -> ${to}`);
    }

    const previousPhase = this.context.phase;
    this.context.phase = to;

    // Update status based on phase
    if (to === GamePhase.SETUP) {
      this.context.status = GameStatus.STARTING;
    } else if (
      to === GamePhase.NIGHT_0 ||
      to === GamePhase.NIGHT ||
      to === GamePhase.DAY_DISCUSSION
    ) {
      this.context.status = GameStatus.IN_PROGRESS;
    } else if (to === GamePhase.GAME_OVER) {
      this.context.status = GameStatus.COMPLETED;
    }

    // Increment round when transitioning from RESOLUTION to NIGHT
    if (previousPhase === GamePhase.RESOLUTION && to === GamePhase.NIGHT) {
      this.context.round += 1;
    }

    // Set round to 1 when game starts
    if (to === GamePhase.NIGHT_0 || (to === GamePhase.NIGHT && previousPhase === GamePhase.SETUP)) {
      this.context.round = 1;
    }
  }

  updateContext(updates: Partial<GameStateContext>): void {
    Object.assign(this.context, updates);
  }

  isGameActive(): boolean {
    return (
      this.context.status === GameStatus.IN_PROGRESS || this.context.status === GameStatus.STARTING
    );
  }

  isNightPhase(): boolean {
    return this.context.phase === GamePhase.NIGHT_0 || this.context.phase === GamePhase.NIGHT;
  }

  isDayPhase(): boolean {
    return (
      this.context.phase === GamePhase.DAY_DISCUSSION || this.context.phase === GamePhase.DAY_VOTING
    );
  }

  reset(): void {
    this.context = {
      phase: GamePhase.LOBBY,
      status: GameStatus.LOBBY,
      round: 0,
      playerCount: 0,
      aliveCount: 0,
      aliveWerewolfCount: 0,
      aliveVillagerCount: 0,
    };
  }
}
