import { GamePhase, LESSON_SCENARIOS, LessonCommandSchema, LessonIdSchema, NightActionType, Role, Team, requireValue,
  type LessonCommand, type LessonId, type LessonScenario, type SessionCommand, type SessionCommandResult } from '@warewolf-party/shared';

import { GameSession, type SessionSavedState } from './GameSession';

export class LessonRunner {
  readonly scenario: LessonScenario;
  private session: GameSession;
  private checkpoint: SessionSavedState;
  private actor: string;
  private step = 0;
  private revealed = false;
  private receipt: SessionCommandResult | null = null;
  private attempt = 0;
  private checkpointAttempt: number;
  private disposed = false;
  private now: number;
  private readonly random: () => number;

  constructor(id: LessonId, options: { now?: number; random?: () => number } = {}) {
    LessonIdSchema.parse(id);
    this.scenario = requireValue(LESSON_SCENARIOS.find(scenario => scenario.id === id));
    this.random = options.random ?? (() => 0.999); this.now = options.now ?? 0;
    const parity = id === 'wolf-parity';
    this.session = new GameSession({ id: `lesson-${id}`, code: 'LESSON', host: { id: 'lesson-p0', username: 'Lesson host' }, now: this.now,
      config: { deckSelection: { kind: 'custom', definition: { version: 1, source: 'custom', name: 'Offline lesson', seats: 6,
        roles: [{ role: Role.WEREWOLF, count: parity ? 2 : 1 }, { role: Role.SEER, count: 1 }, { role: Role.VILLAGER, count: parity ? 3 : 4 }] } } },
      settings: { nightDuration: 30, dayDiscussionDuration: 30, dayVotingDuration: 30 },
    }, this.random);
    for (let index = 1; index < 6; index++) this.session.admit({ id: `lesson-p${index}`, username: `Lesson player ${index + 1}` }, this.now);
    for (const player of this.session.exportState().game.players) this.dispatch(player.id, { type: 'ready', ready: true });
    this.dispatch('lesson-p0', { type: 'start' });
    const role = parity ? Role.WEREWOLF : id === 'village-vote' ? Role.VILLAGER : Role.SEER;
    this.actor = requireValue(this.session.exportState().game.players.find(player => player.role === role)).id;
    if (id === 'village-vote' || parity) {
      if (parity) {
        const target = requireValue(this.session.exportState().game.players.find(player => player.role === Role.VILLAGER)).id;
        for (const wolf of this.session.exportState().game.players.filter(player => player.team === Team.WEREWOLF)) this.dispatch(wolf.id, { type: 'night-action', actionType: NightActionType.WEREWOLF_KILL, targetId: target });
      }
      this.advance(); this.advance();
      if (this.session.exportState().game.phase !== GamePhase.DAY_VOTING) throw new Error('Lesson checkpoint did not reach voting');
    }
    this.checkpoint = this.session.exportState(); this.checkpointAttempt = this.attempt;
  }
  private dispatch(actor: string, body: object) {
    const state = this.session.exportState();
    const result = this.session.dispatch(actor, { ...body, commandId: `lesson-command-${++this.attempt}`, matchId: state.game.id, phaseRevision: state.phaseRevision } as SessionCommand, this.now);
    if (!result.ok) throw new Error(result.message ?? 'Lesson setup command was rejected');
    return result;
  }
  private advance() {
    this.now = requireValue(this.session.exportState().deadlineAt);
    if (!this.session.tick(this.now)) throw new Error('Lesson deadline did not advance');
  }
  snapshot() {
    if (this.disposed) throw new Error('Lesson is closed');
    return { scenario: this.scenario, step: this.step, revealed: this.revealed, complete: this.step >= this.scenario.steps.length,
      instruction: this.scenario.steps[this.step] ?? null, receipt: this.receipt ? { ...this.receipt } : null, session: this.session.snapshotFor(this.actor, this.now) };
  }
  submit(input: LessonCommand) {
    if (this.disposed) throw new Error('Lesson is closed');
    const command = LessonCommandSchema.safeParse(input), expected = this.scenario.steps[this.step];
    if (!command.success || !expected || command.data.type !== expected.action) return { accepted: false, explanation: expected?.explanation ?? 'This lesson is complete. Retry to practice again.' };
    const action = command.data;
    const before = this.session.exportState(), oldNow = this.now, oldAttempt = this.attempt;
    try {
      if (action.type === 'reveal') this.revealed = true;
      if (action.type === 'choose-target') this.receipt = this.dispatch(this.actor, { type: 'night-action', actionType: NightActionType.SEER_INVESTIGATE, targetId: action.targetId });
      if (action.type === 'vote') {
        if (this.scenario.id === 'wolf-parity' && !before.game.players.some(player => player.id === action.targetId && player.isAlive && player.team === Team.VILLAGE)) throw new Error('Choose a living village player for this equality example');
        this.receipt = this.dispatch(this.actor, { type: 'vote', targetId: action.targetId });
      }
      if (action.type === 'wait') {
        if (this.scenario.id === 'wolf-parity') {
          const target = requireValue(before.votes.find(vote => vote.voterId === this.actor)).targetId;
          for (const player of before.game.players.filter(player => player.isAlive && player.id !== this.actor)) this.dispatch(player.id, { type: 'vote', targetId: player.id === target ? null : target });
        }
        this.advance();
      }
      this.step++;
      return { accepted: true, explanation: expected.explanation };
    } catch (error) {
      this.session = GameSession.restore(before, this.random); this.now = oldNow; this.attempt = oldAttempt;
      return { accepted: false, explanation: error instanceof Error ? error.message : 'Choose a valid lesson action' };
    }
  }
  resetCheckpoint() {
    if (this.disposed) throw new Error('Lesson is closed');
    this.session = GameSession.restore(this.checkpoint, this.random); this.now = this.checkpoint.lastNow;
    this.step = 0; this.attempt = this.checkpointAttempt; this.revealed = false; this.receipt = null;
  }
  dispose() { this.disposed = true; this.receipt = null; }
}
