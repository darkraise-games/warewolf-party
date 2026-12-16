import { GameStatus, GamePhase, Team, QuickHuntCommandSchema, QuickHuntSavedSchema, QuickHuntSnapshotSchema, quickHuntRoles, requireValue, PublicMatchPresentationSchema,
  type QuickHuntSavedState, type QuickHuntSnapshot, type SessionCommandResult, type PublicPresentationState } from '@warewolf-party/shared';

import { chooseQuickHuntBotCommand } from './QuickHuntBotPolicy';

type Identity = { id: string; name: string; isBot?: boolean } & Pick<QuickHuntSavedState['players'][number], 'characterVariant' | 'characterLook' | 'characterPreset'>;
export class QuickHuntSession {
  private state: QuickHuntSavedState;
  private random: () => number;
  constructor(options: { id: string; code: string; host: Identity; maxPlayers: number; now: number }, random: () => number) {
    this.random = random;
    this.state = QuickHuntSavedSchema.parse({ version: 1, mode: 'quick-hunt', id: options.id, code: options.code, hostId: options.host.id, maxPlayers: options.maxPlayers, lastNow: options.now, phase: 'lobby', status: GameStatus.LOBBY,
      players: [{ ...options.host, isBot: false, isReady: false, isConnected: true }], assignments: [], revision: 0, phaseRevision: 0, deadlineAt: null, scout: null, votes: [], outcome: null, receipts: [] });
  }
  static restore(saved: unknown, random: () => number) {
    const state = QuickHuntSavedSchema.parse(saved), host = requireValue(state.players.find(player => player.id === state.hostId));
    const session = new QuickHuntSession({ id: state.id, code: state.code, host, maxPlayers: state.maxPlayers, now: state.lastNow }, random);
    session.state = state; return session;
  }
  exportState() { return QuickHuntSavedSchema.parse(this.state); }
  admit(identity: Identity, now: number) {
    this.time(now);
    const existing = this.state.players.find(player => player.id === identity.id);
    if (existing) { if (existing.isBot !== (identity.isBot === true)) throw new Error('Seat identity belongs to another purpose'); return; }
    if (this.state.phase !== 'lobby' || this.state.players.length >= this.state.maxPlayers) throw new Error('Quick Hunt lobby is full or already started');
    const player = { id: identity.id, name: identity.name, isBot: identity.isBot === true, isReady: identity.isBot === true, isConnected: true, ...(identity.characterVariant ? { characterVariant: identity.characterVariant } : {}), ...(identity.characterLook ? { characterLook: identity.characterLook } : {}), ...(identity.characterPreset ? { characterPreset: identity.characterPreset } : {}) };
    for (const current of this.state.players) if (!current.isBot) current.isReady = false;
    this.state = QuickHuntSavedSchema.parse({ ...this.state, players: [...this.state.players, player], revision: this.state.revision + 1 });
  }
  remove(actorId: string, playerId: string, now: number) {
    this.time(now);
    if (actorId !== this.state.hostId || this.state.phase !== 'lobby' || playerId === this.state.hostId) throw new Error('Only the host can remove another lobby seat');
    this.state.players = this.state.players.filter(player => player.id !== playerId);
    for (const current of this.state.players) if (!current.isBot) current.isReady = false;
    this.state.receipts = this.state.receipts.filter(receipt => receipt.actorId !== playerId); this.state.revision++;
  }
  setConnected(playerId: string, connected: boolean, now: number) {
    this.time(now); const player = this.state.players.find(value => value.id === playerId);
    if (!player) throw new Error('Participant is not admitted');
    if (player.isConnected !== connected) { player.isConnected = connected; this.state.revision++; if (!connected && this.state.phase === 'lobby' && !player.isBot) player.isReady = false; }
  }
  private time(now: number) { if (!Number.isSafeInteger(now) || now < 0) throw new Error('Invalid Quick Hunt clock'); this.state.lastNow = Math.max(this.state.lastNow, now); return this.state.lastNow; }
  dispatch(actorId: string, raw: unknown, now: number): SessionCommandResult {
    const failure = (message: string): SessionCommandResult => ({ ok: false, commandId: typeof raw === 'object' && raw !== null && 'commandId' in raw && typeof raw.commandId === 'string' ? raw.commandId : '', revision: this.state.revision, phaseRevision: this.state.phaseRevision, code: 'INVALID_COMMAND', message });
    const parsed = QuickHuntCommandSchema.safeParse(raw);
    if (!parsed.success) return failure('Malformed Quick Hunt command');
    const command = parsed.data, player = this.state.players.find(value => value.id === actorId);
    if (!player || command.matchId !== this.state.id) return failure('Command requires its admitted match participant');
    const previous = this.state.receipts.find(receipt => receipt.actorId === actorId && receipt.command.commandId === command.commandId);
    if (previous) return JSON.stringify(previous.command) === JSON.stringify(command) ? { ...previous.result, duplicate: true } : failure('Command identity was reused with a different payload');
    this.tick(now);
    if (command.phaseRevision !== this.state.phaseRevision) return failure('Phase changed. Refresh before making a new choice.');
    if (this.state.receipts.length >= (command.type === 'cancel' ? 128 : 127)) return failure('Quick Hunt receipt capacity reached');
    const other = (target: string | null) => target === null || (target !== actorId && this.state.players.some(value => value.id === target));
    switch (command.type) {
      case 'ready': if (this.state.phase !== 'lobby') return failure('Readiness changes only in the lobby'); player.isReady = command.ready; break;
      case 'start': {
        if (actorId !== this.state.hostId || this.state.phase !== 'lobby' || this.state.players.length !== this.state.maxPlayers || this.state.players.some(value => !value.isReady || (!value.isBot && !value.isConnected))) return failure('The host needs every seat ready and connected');
        const roles = quickHuntRoles(this.state.maxPlayers);
        for (let index = roles.length - 1; index > 0; index--) { const sample = this.random(); if (sample < 0 || sample >= 1 || !Number.isFinite(sample)) throw new Error('Invalid Quick Hunt randomness'); const otherIndex = Math.floor(sample * (index + 1)); [roles[index], roles[otherIndex]] = [requireValue(roles[otherIndex]), requireValue(roles[index])]; }
        this.state.assignments = this.state.players.map((value, index) => ({ playerId: value.id, role: requireValue(roles[index]) }));
        this.state.status = GameStatus.IN_PROGRESS; this.transition('night', this.state.lastNow + 30000); break;
      }
      case 'scout':
        if (this.state.phase !== 'night' || this.state.assignments.find(value => value.playerId === actorId)?.role !== 'scout' || this.state.scout || !other(command.targetId)) return failure('Scout may check another player or skip once at night');
        this.state.scout = { playerId: actorId, targetId: command.targetId, finding: command.targetId === null ? null : { targetId: command.targetId, faction: this.state.assignments.find(value => value.playerId === command.targetId)?.role === 'wolf' ? 'wolf' : 'village' } }; break;
      case 'vote':
        if (this.state.phase !== 'voting' || this.state.votes.some(value => value.playerId === actorId) || !other(command.targetId)) return failure('Cast one ballot for another player or abstain');
        this.state.votes.push({ playerId: actorId, targetId: command.targetId }); break;
      case 'cancel':
        if (actorId !== this.state.hostId || ['closed', 'results'].includes(this.state.phase)) return failure('Only the host can cancel an unfinished match');
        this.state.status = GameStatus.ABANDONED; this.transition('closed', null); break;
    }
    this.state.revision++;
    const result = { ok: true as const, duplicate: false, commandId: command.commandId, revision: this.state.revision, phaseRevision: this.state.phaseRevision };
    this.state.receipts.push({ actorId, command, result }); return result;
  }
  private transition(phase: QuickHuntSavedState['phase'], deadline: number | null) { this.state.phase = phase; this.state.deadlineAt = deadline; this.state.phaseRevision++; }
  tick(now: number) {
    const time = this.time(now); let changed = false;
    while (this.state.deadlineAt !== null && time >= this.state.deadlineAt) {
      const deadline = this.state.deadlineAt;
      if (this.state.phase === 'night') this.transition('discussion', deadline + 120000);
      else if (this.state.phase === 'discussion') this.transition('voting', deadline + 30000);
      else if (this.state.phase === 'voting') {
        const counts = new Map<string, number>(); for (const vote of this.state.votes) if (vote.targetId) counts.set(vote.targetId, (counts.get(vote.targetId) ?? 0) + 1);
        const tally = [...counts].map(([playerId, count]) => ({ playerId, count })).sort((a, b) => b.count - a.count || a.playerId.localeCompare(b.playerId));
        const top = tally[0], eliminatedId = top && (!tally[1] || top.count > tally[1].count) ? top.playerId : null;
        const village = eliminatedId !== null && this.state.assignments.find(value => value.playerId === eliminatedId)?.role === 'wolf';
        this.state.outcome = { winningTeam: village ? 'VILLAGE' : 'WEREWOLF', eliminatedId, tally, reason: village ? 'The unique highest positive ballot eliminated the Wolf.' : eliminatedId ? 'The ballot eliminated a village player. The Wolf wins.' : 'The ballot tied or everyone abstained. No player was eliminated; the Wolf wins.' };
        this.state.status = GameStatus.COMPLETED; this.transition('results', null);
      } else throw new Error('Quick Hunt deadline belongs to an invalid phase');
      this.state.revision++; changed = true;
    }
    return changed;
  }
  runBots(now: number) { this.tick(now); for (const player of this.state.players.filter(value => value.isBot)) { const view = this.snapshot(player.id), command = chooseQuickHuntBotCommand(view, this.random); if (command) this.dispatch(player.id, command, now); } }
  snapshot(playerId: string): QuickHuntSnapshot {
    if (!this.state.players.some(player => player.id === playerId)) throw new Error('Quick Hunt snapshot requires an admitted participant');
    const vote = this.state.votes.find(value => value.playerId === playerId), scout = this.state.scout?.playerId === playerId ? this.state.scout : null;
    return QuickHuntSnapshotSchema.parse({ version: 1, mode: 'quick-hunt', revision: this.state.revision, phaseRevision: this.state.phaseRevision, match: { id: this.state.id, code: this.state.code, hostId: this.state.hostId, maxPlayers: this.state.maxPlayers, status: this.state.status, phase: this.state.phase, players: this.state.players }, deadlineAt: this.state.deadlineAt, myPlayerId: playerId,
      myRole: this.state.assignments.find(value => value.playerId === playerId)?.role ?? null, scoutSubmitted: scout !== null, finding: scout?.finding ?? null, voted: vote !== undefined, myVote: vote?.targetId ?? null, assignments: this.state.phase === 'results' ? this.state.assignments : null, outcome: this.state.outcome });
  }
  publicPresentation(previous?: PublicPresentationState, speaker: 'host' | 'display' | 'none' = 'host') {
    const phase = ({ lobby: GamePhase.LOBBY, night: GamePhase.NIGHT, discussion: GamePhase.DAY_DISCUSSION, voting: GamePhase.DAY_VOTING, results: GamePhase.GAME_OVER, closed: GamePhase.GAME_OVER })[this.state.phase];
    const clip = ({ lobby: 'opening', night: 'night', discussion: 'discussion', voting: 'voting', results: 'results', closed: 'closed' } as const)[this.state.phase];
    const base = { version: 1 as const, matchId: this.state.id, mode: 'quick-hunt' as const, phaseRevision: this.state.phaseRevision, phase, status: this.state.status, round: this.state.phase === 'lobby' ? 0 : 1, deadlineAt: this.state.deadlineAt, paused: false, speaker,
      players: this.state.players.map((player, seat) => ({ id: player.id, name: player.name, seat, isAlive: this.state.outcome?.eliminatedId !== player.id, isConnected: player.isConnected, isReady: player.isReady, isBot: player.isBot, avatarIndex: seat, characterVariant: player.characterVariant ?? 'male', ...(player.characterLook ? { characterLook: player.characterLook } : {}), ...(player.characterPreset ? { characterPreset: player.characterPreset } : {}), publicRole: null })),
      publishedTally: this.state.outcome?.tally.map(value => ({ playerId: value.playerId, voteCount: value.count })) ?? null, announcements: this.state.outcome ? [{ type: 'quick-hunt-outcome', message: this.state.outcome.reason }] : [], cue: { id: `qh:${this.state.id}:${this.state.phaseRevision}`, clip, caption: `Quick Hunt: ${this.state.phase}.` }, winningTeam: this.state.outcome?.winningTeam === 'VILLAGE' ? Team.VILLAGE : this.state.outcome ? Team.WEREWOLF : null };
    const fingerprint = JSON.stringify(base), revision = previous?.matchId === this.state.id ? previous.revision + (previous.fingerprint === fingerprint ? 0 : 1) : 1;
    return { presentation: PublicMatchPresentationSchema.parse({ ...base, publicRevision: revision }), state: { version: 1 as const, matchId: this.state.id, revision, fingerprint } };
  }
}
