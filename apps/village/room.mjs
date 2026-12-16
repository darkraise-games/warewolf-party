import { GameSession, QuickHuntSession, chooseBotCommand } from '@warewolf-party/game-engine';
import {
  DECK_PRESETS,
  roleLabel,
  roleDescription,
  MAX_DECK_SEATS,
  deckMinimumSeats,
  Role,
  isPackRole,
} from '@warewolf-party/shared';
import { moves, trait, suspect, reply, refineCommand } from './council.mjs';
import { publicRecord } from './evidence.mjs';
import { actions, describe } from './actions.mjs';
import { villages } from './landscapes.mjs';
import { chapters, earnedSeal, guestStages } from './campaign.mjs';

import {
  roles as newRoles,
  extraDecks,
  title,
  baseRole,
  counts,
  engineDeck,
  layout,
  VillageClues,
} from './village-clues.mjs';
export const names = [
  'Rowan',
  'Mira',
  'Bram',
  'Ivy',
  'Sable',
  'Finn',
  'Ember',
  'Hazel',
  'Ash',
  'Reed',
  'Opal',
  'Flint',
  'Lark',
  'Cedar',
  'Dove',
  'Kestrel',
];
const quickPhase = {
  night: 'NIGHT',
  discussion: 'DAY_DISCUSSION',
  voting: 'DAY_VOTING',
  results: 'GAME_OVER',
};
const quickRole = { scout: 'SCOUT', wolf: 'WEREWOLF', villager: 'VILLAGER' };
export const catalog = {
  chapters,
  guestStages,
  maxSeats: MAX_DECK_SEATS,
  decks: [
    ...[...extraDecks, ...DECK_PRESETS].map((d) => ({
      ...d,
      min: d.min ?? deckMinimumSeats(d.id),
      roles: Array.from({ length: MAX_DECK_SEATS + 1 }, (_, i) =>
        i < (d.min ?? deckMinimumSeats(d.id))
          ? []
          : layout(d.id, i)
              .filter((r) => r.count > 0)
              .map((r) => r.role),
      ),
    })),
    {
      id: 'quick',
      name: 'Quick Hunt',
      min: 3,
      description: 'One night. One ballot. Find the wolf or lose.',
    },
  ],
  roles: [
    ...Object.values(Role).map((id) => ({ id, name: roleLabel(id), info: roleDescription(id) })),
    ...newRoles,
  ],
};
const required = (test, message = 'That choice is no longer available.') => {
  if (!test) throw Error(message);
};
export function clean(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\[\]]/g, '')
    .trim();
}
export class Village {
  constructor(code, options = {}, rng = Math.random) {
    this.code = code;
    this.rng = rng;
    this.people = [];
    this.serial = 0;
    this.match = 0;
    this.chapter = null;
    if (options.solo === true && Number.isInteger(options.chapter) && options.chapter >= 0) {
      this.chapter = chapters[options.chapter];
      required(this.chapter, 'Unknown chapter.');
      options = { ...this.chapter, explore: !!this.chapter.explore, solo: true };
    }
    this.village = options.village ?? 0;
    required(
      Number.isInteger(this.village) && this.village >= 0 && this.village < villages.length,
      'Invalid village.',
    );
    this.deck = options.deck ?? 'classic';
    this.quick = this.deck === 'quick';
    const d = catalog.decks.find((x) => x.id === this.deck);
    this.capacity = options.seats ?? 6;
    this.difficulty = options.difficulty ?? 1;
    this.solo = options.solo === true;
    this.turnSeconds = options.turnSeconds ?? 60;
    required(
      Number.isInteger(this.turnSeconds) && this.turnSeconds >= 15 && this.turnSeconds <= 300,
      'Choose a turn length between 15 and 300 seconds.',
    );
    this.duration = () => this.turnSeconds * 1000;
    this.practice = this.solo ? options.role : null;
    this.explore = !this.quick && options.explore === true;
    const custom = this.deck === 'custom';
    required(
      Number.isInteger(this.capacity) &&
        this.capacity >= (custom ? 6 : d?.min) &&
        this.capacity <= (this.quick ? 5 : MAX_DECK_SEATS),
      'Invalid deck size.',
    );
    if (custom)
      required(
        Array.isArray(options.roles) &&
          options.roles.length === this.capacity &&
          options.roles.every((id) => catalog.roles.some((role) => role.id === id)),
        'Choose one role per seat.',
      );
    this.composition = this.quick
      ? []
      : custom
        ? counts(options.roles)
        : layout(this.deck, this.capacity);
    if (custom || this.capacity > 12 || extraDecks.some((item) => item.id === this.deck))
      this.custom = engineDeck(this.composition, this.capacity);
    required([0, 1, 2].includes(this.difficulty));
    this.hasInvestigator = this.quick
      ? this.capacity > 3
      : this.composition.some((r) => r.count > 0 && r.role === 'SEER');
    required(
      !this.practice || this.composition.some((r) => r.count > 0 && r.role === this.practice),
      'Choose a role in this deck.',
    );
    this.reset();
  }
  reset() {
    this.engine = null;
    this.clues = null;
    this.now = 0;
    this.paused = false;
    this.pausedBy = '';
    this.usedPause = new Set();
    this.expires = 0;
    this.pending = null;
    this.match++;
    this.history = [];
    this.done = new Set();
    this.news = [];
    this.lastCouncil = 0;
    this.whispers = [];
    this.trails = new Map();
    this.routes = {};
    while (this.people.at(-1)?.bot) this.people.pop();
    for (const p of this.people) {
      if (p.departed) this.vacate(p);
      else p.ready = false;
    }
  }
  vacate(p) {
    Object.assign(p, {
      name: 'Open ' + p.id.slice(1),
      departed: true,
      ready: true,
      bot: true,
      style: trait(p.id),
    });
  }
  join(name, skin = 0, bot = false, look = -1, outfit = 0, accessory = 0) {
    const index = this.people.findIndex((p) => p.departed);
    required(
      !this.engine &&
        (index >= 0 || this.people.length < this.capacity) &&
        (!this.solo || bot || !this.people.length),
      'This village is closed.',
    );
    name = clean(name).slice(0, 14) || 'Traveler';
    if (this.people.some((p) => p.name.toLowerCase() === name.toLowerCase()))
      name = names.find((n) => !this.people.some((p) => p.name.toLowerCase() === n.toLowerCase()));
    const slot = index < 0 ? this.people.length : index;
    const id = 'p' + slot;
    this.people[slot] = {
      id,
      name,
      bot,
      style: bot ? trait(id) : 'Player',
      skin: Number.isInteger(skin) && skin >= 0 && skin < 12 ? skin : 0,
      ...(Number.isInteger(look) && look >= 0 && look < 96 ? { look } : {}),
      outfit: bot ? slot % 6 : Number.isInteger(outfit) && outfit >= 0 && outfit < 6 ? outfit : 0,
      accessory: bot
        ? slot % 4
        : Number.isInteger(accessory) && accessory >= 0 && accessory < 4
          ? accessory
          : 0,
      ready: bot,
      online: true,
    };
    return id;
  }
  name = (id) => this.people.find((p) => p.id === id)?.name ?? 'Nobody';
  dispatch(id, command) {
    const result = this.engine.dispatch(
      id,
      {
        ...(this.quick ? { mode: 'quick-hunt', version: 1 } : {}),
        matchId: this.code,
        commandId: 'c' + ++this.serial,
        phaseRevision: this.raw(id).phaseRevision,
        ...command,
      },
      this.now,
    );
    required(result.ok, result.message);
  }
  raw(id) {
    return this.quick ? this.engine.snapshot(id) : this.engine.snapshotFor(id, this.now);
  }
  view(id) {
    const v = this.raw(id);
    if (this.quick) {
      const alive = v.match.players
        .map((p) => p.id)
        .filter((pid) => pid !== v.outcome?.eliminatedId);
      const phase = quickPhase[v.match.phase];
      return {
        id,
        name: this.name,
        quick: true,
        hasInvestigator: this.hasInvestigator,
        round: 1,
        phase,
        phaseRevision: v.phaseRevision,
        deadlineAt: v.deadlineAt,
        alive,
        role: quickRole[v.myRole],
        pack: [],
        legalTargetIds: alive.filter((x) => x !== id),
        actionRequired:
          (phase === 'NIGHT' && v.myRole === 'scout' && !v.scoutSubmitted) ||
          (phase === 'DAY_VOTING' && !v.voted),
        findings: v.finding
          ? [
              {
                type: 'investigation',
                targetId: v.finding.targetId,
                team: v.finding.faction === 'wolf' ? 'WEREWOLF' : 'VILLAGE',
                round: 1,
              },
            ]
          : [],
        publicRoles: Object.fromEntries(
          (v.assignments ?? []).map((p) => [p.playerId, quickRole[p.role]]),
        ),
        winResult: v.outcome && {
          ...v.outcome,
          winnerIds: v.assignments
            .filter((a) => (a.role === 'wolf') === (v.outcome.winningTeam === 'WEREWOLF'))
            .map((a) => a.playerId),
        },
      };
    }
    return {
      ...v,
      id,
      name: this.name,
      quick: false,
      hasInvestigator: this.hasInvestigator,
      round: v.game.round,
      phase: v.game.phase,
      role: this.clues?.role(id, v.myRole) ?? v.myRole,
      packState: v.pack,
      pack: v.werewolfPlayerIds,
      lover: v.lover?.partnerId,
      objective: v.lover?.objective,
      findings: v.privateResults,
      alive: v.alivePlayerIds,
      publicRoles: Object.fromEntries(
        v.game.players.filter((p) => p.role).map((p) => [p.id, p.role]),
      ),
    };
  }
  maybeStart() {
    if (this.engine || this.solo) return;
    const seats = this.people.filter((p) => !p.departed);
    if (seats.length && seats.every((p) => p.ready && p.online)) this.start();
  }
  start() {
    for (const p of this.people)
      if (p.departed) this.join(names[Number(p.id.slice(1))], p.skin, true);
    required(
      this.people.every((p) => p.ready && p.online),
      'Wait for every guest to ready up.',
    );
    while (this.people.length < this.capacity)
      this.join(names[this.people.length], this.people.length % 12, true);
    // The engine needs a human for its internal start command, even if the
    // first seat is now a bot. This never gives that seat room controls.
    const first = this.people.find((p) => !p.bot);
    const opt = {
      id: this.code,
      code: this.code,
      now: 0,
      host: { id: first.id, name: first.name, username: first.name },
      maxPlayers: this.capacity,
    };
    if (this.quick) {
      delete opt.host.username;
      this.engine = new QuickHuntSession(opt, this.rng);
    } else
      this.engine = new GameSession(
        {
          ...opt,
          config: {
            maxPlayers: this.capacity,
            allowBots: true,
            practice: this.solo,
            ...(this.practice ? { practiceRole: baseRole(this.practice) } : {}),
            ...(this.custom
              ? { deckSelection: { kind: 'custom', definition: this.custom } }
              : { deckPreset: this.deck }),
          },
        },
        this.rng,
      );
    for (const p of this.people) {
      if (p === first) continue;
      if (this.quick) this.engine.admit({ id: p.id, name: p.name, isBot: p.bot }, 0);
      else this.engine[p.bot ? 'addBot' : 'admit']({ id: p.id, username: p.name }, 0);
    }
    for (const p of this.people.filter((p) => !p.bot))
      this.dispatch(p.id, { type: 'ready', ready: true });
    this.dispatch(first.id, { type: 'start' });
    this.clues = new VillageClues(this);
    this.people.forEach((p) => (p.ready = false));
    this.enter();
  }
  enter() {
    this.done.clear();
    this.pending = null;
    this.acted = new Set();
    this.whispers = [];
    const v = this.view('p0');
    this.expires = this.solo || v.winResult ? 0 : Date.now() + this.duration(v.phase);
    if (v.phase === 'NIGHT' && this.explore) {
      this.routes = {};
      for (const x of v.alive) this.routes[x] = Math.floor(this.rng() * 3);
    }
    if (v.phase === 'DAY_DISCUSSION' && this.lastCouncil !== v.round) {
      this.lastCouncil = v.round;
      for (const p of this.people.filter((p) => p.bot && v.alive.includes(p.id))) {
        const line = reply(this.view(p.id), this.history, this.rng, this.difficulty);
        if (line) this.history.push(line);
      }
    }
    if (v.phase === 'GAME_OVER' && this.quick)
      for (const t of v.winResult.tally)
        this.news.push(this.name(t.playerId) + ' received ' + t.count + ' votes.');
  }
  // The engine runs on logical time. Only the room clock or a unanimous finish
  // moves it to the next deadline, regardless of who opened the connection.
  tick(now = Date.now()) {
    if (!this.expires || now < this.expires) return false;
    if (this.paused) this.resume(this.expires);
    if (this.expires && now >= this.expires) this.advance();
    return true;
  }
  resume(now) {
    this.paused = false;
    this.pausedBy = '';
    this.expires = now + this.frozenMs;
    this.maybeAdvance();
  }
  canPause(v) {
    return (
      !this.solo &&
      !this.paused &&
      !this.usedPause.has(v.id) &&
      ['DAY_DISCUSSION', 'DAY_VOTING'].includes(v.phase)
    );
  }
  advance() {
    const v = this.view('p0');
    if (this.pending) {
      this.dispatch(this.pending.id, this.pending.command);
      if (this.view('p0').phaseRevision !== v.phaseRevision) return this.enter();
    }
    if (this.quick) {
      if (v.phase === 'DAY_VOTING') {
        for (const p of this.people.filter((p) => p.bot)) {
          const actor = this.view(p.id);
          this.dispatch(p.id, {
            type: 'vote',
            targetId: suspect(actor, this.history, actor.legalTargetIds, this.rng, this.difficulty),
          });
        }
      } else this.engine.runBots(this.now);
    } else {
      this.engine.runBots(this.now, (snapshot, random) => {
        const command = chooseBotCommand(snapshot, random);
        if (!command) return null;
        return refineCommand(
          command,
          this.view(snapshot.myPlayer.id),
          this.history,
          random,
          this.difficulty,
        );
      });
    }
    if (this.view('p0').phaseRevision === v.phaseRevision) {
      this.now = v.deadlineAt;
      this.engine.tick(this.now);
    }
    const after = this.view('p0');
    this.clues?.resolve(v, after);
    // Record each resolved ballot at its transition, even when a runoff has
    // identical votes or a Hunter's final action delays the next night.
    if (v.phase === 'DAY_VOTING' && !this.quick) {
      for (const t of after.votes.tally ?? [])
        for (const speaker of t.voters)
          this.history.push({
            speaker,
            target: t.playerId,
            kind: 'vote',
            ballot: v.voteRound,
            round: v.round,
            text: (v.voteRound === 2 ? 'Runoff vote for ' : 'Voted for ') + this.name(t.playerId),
          });
    }
    const gone = v.alive.filter((id) => !after.alive.includes(id));
    if (gone.length)
      this.news.push(
        'Round ' +
          v.round +
          '  •  ' +
          gone.map(this.name).join(', ') +
          ' fell ' +
          (v.phase === 'DAY_VOTING' ? 'at trial.' : 'in the village.'),
      );
    else if (after.phase === 'DAY_DISCUSSION' && v.phase !== 'HUNTER_SHOT')
      this.news.push('Dawn ' + v.round + '  •  Everyone survived.');
    if (this.explore && ['NIGHT', 'WITCH_ACTION'].includes(v.phase) && gone.length) {
      const wolf = this.people.find(
        (p) => isPackRole(this.view(p.id).role) && after.alive.includes(p.id),
      );
      if (wolf) for (const dead of gone) this.routes[dead] = this.routes[wolf.id];
    }
    this.enter();
  }
  speak(id, v, msg) {
    const text = clean(msg.text).slice(0, 150);
    if (
      msg.kind === 'chat' &&
      text &&
      (!v.alive.includes(id) || (v.phase === 'NIGHT' && v.pack.includes(id)))
    ) {
      const dead = !v.alive.includes(id);
      const recipients = dead
        ? this.people.filter((p) => !v.alive.includes(p.id)).map((p) => p.id)
        : v.pack.filter((x) => v.alive.includes(x));
      this.whispers.push({ speaker: id, kind: 'whisper', text, round: v.round, recipients });
      this.whispers = this.whispers.slice(-20);
      return;
    }
    required(v.phase === 'DAY_DISCUSSION' && v.alive.includes(id) && !this.done.has(id));
    required(
      this.history.filter((l) => l.speaker === id && l.round === v.round).length < 15,
      'Give the others a turn.',
    );
    const { kind, target } = msg;
    if (this.quick)
      required(
        kind !== 'doctor' && (this.capacity > 3 || !['claim', 'clear', 'expose'].includes(kind)),
        'That role is absent from this hunt.',
      );
    required(Object.hasOwn(moves, kind) || (kind === 'chat' && text));
    const directed = kind !== 'chat' && moves[kind].includes('%');
    if (directed)
      required(v.alive.includes(target) && target !== id, 'Choose another living player.');
    this.history.push({
      speaker: id,
      target: directed ? target : null,
      round: v.round,
      kind,
      text:
        kind === 'chat'
          ? text
          : moves[kind]
              .replace('Seer', this.quick ? 'Scout' : 'Seer')
              .replace('%', () => this.name(target)),
    });
    if (directed && this.people.some((p) => p.bot && p.id === target)) {
      const answer = reply(this.view(target), this.history, this.rng, this.difficulty, kind);
      if (answer) this.history.push(answer);
    } else if (kind === 'claim') {
      // Only a bot that already went on record responds to a competing claim.
      const rival = this.history.findLast(
        (l) =>
          ['claim', 'expose', 'clear'].includes(l.kind) &&
          v.alive.includes(l.speaker) &&
          this.people.some((p) => p.bot && p.id === l.speaker),
      );
      if (rival) {
        const answer = reply(
          this.view(rival.speaker),
          this.history,
          this.rng,
          this.difficulty,
          'counter',
        );
        if (answer) this.history.push(answer);
      }
    }
  }
  handle(id, msg) {
    const p = this.people.find((p) => p.id === id && !p.bot);
    required(p && msg.match === this.match);
    if (!this.engine) {
      if (msg.type === 'ready') {
        p.ready = !p.ready;
        this.maybeStart();
      } else if (msg.type === 'release') {
        const guest = this.people.find((x) => x.id === msg.seat);
        required(
          guest && guest.id !== id && !guest.online && !guest.bot,
          'Only offline seats can be freed.',
        );
        this.vacate(guest);
        this.maybeStart();
      } else {
        required(
          msg.type === 'start' &&
            this.people.every((x) => x.departed || x.id === id || (x.ready && x.online)),
          'Wait for every player to ready up.',
        );
        p.ready = true;
        this.start();
      }
      return;
    }
    const v = this.view(id);
    required(msg.rev === v.phaseRevision);
    if (v.winResult) {
      required(msg.type === 'rematch');
      this.reset();
      return;
    }
    if (msg.type === 'pause') {
      required(this.canPause(v), 'Each player may pause the clock once during the day.');
      this.usedPause.add(id);
      this.paused = true;
      this.pausedBy = id;
      const now = Date.now();
      this.frozenMs = Math.max(0, this.expires - now);
      this.expires = now + 30000;
      return;
    }
    if (msg.type === 'resume_turn') {
      required(this.paused && this.pausedBy === id);
      this.resume(Date.now());
      return;
    }
    required(!this.paused, 'The village is paused.');
    if (msg.type === 'story_restart' || msg.type === 'story_skip') {
      required(this.solo && this.chapter && id === 'p0' && !v.alive.includes(id));
      if (msg.type === 'story_restart') {
        this.reset();
        p.ready = true;
        this.start();
        return;
      }
      // Pass each remaining turn just as the spirit pressing Next would.
      let current = v;
      for (let step = 0; step < 256; step++) {
        this.done.add(id);
        this.maybeAdvance();
        const next = this.view(id);
        if (next.winResult || next.phaseRevision === current.phaseRevision) break;
        current = next;
      }
      return;
    }
    if (msg.type === 'say') {
      this.speak(id, v, msg);
      return;
    }
    if (msg.type === 'search') {
      required(
        this.explore &&
          v.phase === 'DAY_DISCUSSION' &&
          v.alive.includes(id) &&
          [0, 1, 2].includes(msg.place) &&
          !this.done.has(id) &&
          this.trails.get(id)?.at(-1)?.round !== v.round,
      );
      const names = Object.keys(this.routes)
        .filter((x) => this.routes[x] === msg.place)
        .map(this.name);
      if (!this.trails.has(id)) this.trails.set(id, []);
      this.trails.get(id).push({ round: v.round, place: msg.place, names });
      return;
    }
    if (msg.type === 'act') {
      required(!this.done.has(id) && this.pending?.id !== id);
      const special = this.clues?.action(v);
      const a = special ?? actions(v).find((a) => a.label === msg.action);
      required(
        a &&
          a.label === msg.action &&
          Array.isArray(msg.targets) &&
          msg.targets.length === a.count &&
          new Set(msg.targets).size === a.count &&
          msg.targets.every((x) => a.ids.includes(x)),
        'Choose valid targets.',
      );
      this.acted.add(id);
      if (special) {
        this.clues.choices.set(id, [...msg.targets]);
        return;
      }
      const command = a.command(msg.targets);
      // These engine commands can change phase immediately. Lock the choice
      // now and resolve it at the same boundary as everyone else's turn.
      if (!this.solo && ['hunter-shot', 'knight-challenge'].includes(command.type)) {
        this.pending = { id, command };
        return;
      }
      this.dispatch(id, command);
      const after = this.view(id);
      if (after.phaseRevision !== v.phaseRevision) {
        this.enter();
      }
      return;
    }
    required(msg.type === 'next' && !this.done.has(id));
    this.done.add(id);
    this.maybeAdvance();
  }
  maybeAdvance() {
    if (
      !this.paused &&
      this.engine &&
      this.people.some((p) => p.online && !p.bot) &&
      !this.view('p0').winResult &&
      this.people.every((p) => p.bot || !p.online || this.done.has(p.id))
    )
      this.advance();
  }
  publicLines(limit, includeChat) {
    // Number the append-only record before filtering so repeats and sliding
    // windows have the same event identities for everyone at the table.
    const lines = [];
    for (let i = this.history.length - 1; i >= 0 && lines.length < limit; i--) {
      const line = this.history[i];
      if (includeChat || line.kind !== 'chat') lines.push({ ...line, seq: i + 1 });
    }
    return lines.reverse();
  }
  display() {
    // Rebuild the public projection from scratch. Never forward the host's seat.
    const v = this.snapshot('p0');
    return {
      display: true,
      me: 'screen',
      code: this.code,
      match: this.match,
      rev: v.rev,
      phase: v.phase,
      deck: v.deck,
      village: v.village,
      seats: v.seats,
      solo: false,
      paused: v.paused,
      round: v.round ?? 0,
      news: v.news ?? [],
      lines: this.publicLines(20, false),
      result: v.result ?? '',
      winner: v.winner ?? '',
      ...(v.winnerIds ? { winnerIds: v.winnerIds } : {}),
      players: v.players.map(
        ({ id, name, skin, look, outfit, accessory, alive, ready, online }) => ({
          ...(look != null ? { look } : {}),
          outfit,
          accessory,
          id,
          name,
          skin,
          alive,
          ready,
          online,
        }),
      ),
    };
  }
  snapshot(id) {
    const base = {
      paused: this.paused,
      turnSeconds: this.turnSeconds,
      code: this.code,
      match: this.match,
      me: id,
      deck: this.deck,
      village: this.village,
      seats: this.capacity,
      solo: this.solo,
      explore: this.explore,
      phase: 'LOBBY',
      rev: 0,
    };
    if (!this.engine)
      return {
        ...base,
        players: this.people.filter((p) => !p.departed).map((p) => ({ ...p, alive: true })),
      };
    const v = this.view(id);
    const composition = this.quick ? [] : this.composition.filter((r) => r.count > 0);
    const facts = [
      ...v.findings.map((f) => describe(f, this.name)),
      ...(this.clues?.notes.get(id) ?? []),
    ];
    if (v.lover) facts.push('Bound to ' + this.name(v.lover) + ' · ' + v.objective);
    if (v.pack.length) facts.push('Pack · ' + v.pack.map(this.name).join(', '));
    const trails = this.trails.get(id) ?? [];
    const today = trails.at(-1);
    if (today?.round === v.round) facts.push('Tracks · ' + (today.names.join(', ') || 'None here'));
    if (v.witch?.attackVisible)
      facts.push(
        'Attacked · ' +
          ((v.witch.attackedPlayerIds ?? [v.witch.attackedPlayerId]).map(this.name).join(', ') ||
            'Nobody'),
      );
    const records = v.winResult ? this.engine.exportState() : null;
    const recap = [];
    if (records && !this.quick)
      for (const e of records.timeline ?? []) {
        if (e.kind !== 'decision') continue;
        const d = e.outcome;
        const verb = (d.actionType ?? d.potion ?? d.type)
          .toLowerCase()
          .replaceAll('_', ' ')
          .replaceAll('-', ' ');
        const targets = (d.targetIds ?? [d.targetId]).filter(Boolean).map(this.name);
        recap.push(
          'R' +
            e.round +
            '  ·  ' +
            this.name(e.actorId) +
            '  /  ' +
            verb +
            (targets.length ? ' → ' + targets.join(' & ') : ''),
        );
      }
    if (records && this.quick)
      for (const vote of records.votes)
        recap.push(this.name(vote.playerId) + ' voted for ' + this.name(vote.targetId));
    if (v.phase === 'DAY_VOTING' && v.voteRound === 2)
      facts.push('Runoff · choose a tied candidate.');
    const special = this.clues?.action(v);
    const opts = special ? [special] : actions(v);
    const connected = this.people.filter((p) => !p.bot && p.online);
    if (v.phase === 'NIGHT' && v.role === 'VIGILANTE' && v.actionRequired)
      v.actionPrompt = 'Choose someone to shoot, or save your shot. A village hit costs your life.';
    if (v.phase === 'NIGHT' && v.packState?.attackSlots === 2)
      v.actionPrompt = 'Choose two different players for the pack attack.';
    return {
      ...base,
      composition,
      ...(this.chapter && records
        ? { seal: earnedSeal(this.chapter.goal, v, records.timeline, this.history, trails) }
        : {}),
      record: publicRecord(this.history, this.name).notes.slice(-32),
      rev: v.phaseRevision,
      phase: v.phase,
      round: v.round,
      role: v.role,
      roleName: v.role === 'SCOUT' ? 'Scout' : title(v.role),
      info: v.quick
        ? v.role === 'SCOUT'
          ? 'Check one player. Convince the others to vote out the wolf.'
          : v.role === 'WEREWOLF'
            ? 'Survive a single ballot. Ties favor you.'
            : 'Find the wolf in a single ballot. A tie loses.'
        : (newRoles.find((r) => r.id === v.role)?.info ?? roleDescription(v.role)),
      facts,
      news: [...this.news, ...(v.announcements ?? []).map((x) => x.message)].slice(-18),
      lines: [
        ...this.publicLines(100, true),
        ...this.whispers
          .filter((x) => x.recipients.includes(id))
          .map(({ speaker, text, kind, round }) => ({ speaker, text, kind, round })),
      ].slice(-100),
      trails,
      canSearch:
        this.explore &&
        v.phase === 'DAY_DISCUSSION' &&
        v.alive.includes(id) &&
        !this.done.has(id) &&
        today?.round !== v.round,
      done: this.done.has(id),
      ...(this.done.has(id) && !this.solo
        ? {
            finished: connected.filter((p) => this.done.has(p.id)).length,
            participants: connected.length,
          }
        : {}),
      acted: this.acted.has(id),
      canPause: this.canPause(v),
      pausedBy: this.pausedBy,
      nightTeam:
        !this.solo &&
        v.phase === 'NIGHT' &&
        v.alive.includes(id) &&
        v.pack.includes(id) &&
        v.pack.some((x) => x !== id && v.alive.includes(x)),
      actions:
        this.done.has(id) || this.pending?.id === id
          ? []
          : opts.map(({ label, ids, count }) => ({ label, ids, count })),
      prompt: v.actionPrompt ?? '',
      pack: v.pack.includes(id),
      won: v.winResult?.winnerIds.includes(id) ?? false,
      ...(v.phase === 'GAME_OVER' ? { winnerIds: v.winResult.winnerIds } : {}),
      result: v.winResult?.reason ?? '',
      winner: v.winResult?.winningTeam ?? '',
      recap: recap.slice(-120),
      players: this.people.map((p) => ({
        ...p,
        alive: v.alive.includes(p.id),
        role: this.clues?.role(p.id, v.publicRoles[p.id]) ?? '',
      })),
    };
  }
}
