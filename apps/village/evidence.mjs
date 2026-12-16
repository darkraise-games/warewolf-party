import { isPackRole } from '@warewolf-party/shared';

// This public record uses only published council lines.
// Statements are attributed claims. The narrator never verifies a player's story.
export function publicRecord(history, name) {
  const identities = new Map(),
    reports = new Map(),
    promises = new Map();
  const notes = [];
  const add = (speaker, round, kind, text) => notes.push({ speaker, round, kind, text });
  for (const { speaker, round, kind, target, ballot = 1 } of history) {
    const role = {
      claim: 'investigator',
      doctor: 'Doctor',
      deny: 'Villager',
      clear: 'investigator',
      expose: 'investigator',
    }[kind];
    if (role) {
      const prior = identities.get(speaker);
      if (prior && prior !== role)
        add(
          speaker,
          round,
          'switch',
          name(speaker) + ' claimed ' + prior + ' and later claimed ' + role + '.',
        );
      identities.set(speaker, role);
    }
    if (kind === 'clear' || kind === 'expose') {
      const key = round + '/' + speaker + '/' + target;
      if (reports.has(key) && reports.get(key) !== kind)
        add(
          speaker,
          round,
          'conflict',
          name(speaker) + ' called ' + name(target) + ' both village and wolf today.',
        );
      reports.set(key, kind);
    }
    if (kind === 'promise') promises.set(speaker, { round, target });
    if (kind === 'vote' && ballot === 1) {
      const pledge = promises.get(speaker);
      if (pledge?.round === round) {
        if (pledge.target === target)
          add(
            speaker,
            round,
            'kept',
            name(speaker) + ' kept a pledge to vote for ' + name(target) + '.',
          );
        else
          add(
            speaker,
            round,
            'broken',
            name(speaker) +
              ' pledged to vote for ' +
              name(pledge.target) +
              ' but voted for ' +
              name(target) +
              '.',
          );
      }
      promises.delete(speaker);
    }
  }
  return { notes, identities, promises };
}

// Repeating the same allegation is not independent corroboration. Limit each
// person's contribution to one position per target, round and type of evidence.
function positions(history) {
  const voices = new Map();
  for (const line of history) {
    const { round, speaker, kind, target } = line;
    let group;
    if (kind === 'vote') group = 'ballot' + (line.ballot ?? 1);
    else if (['accuse', 'promise', 'defend'].includes(kind)) group = 'opinion';
    else if (['clear', 'expose'].includes(kind)) group = 'check';
    else continue;
    voices.set([speaker, target, round, group].join('/'), line);
  }
  return voices.values();
}

export function assess(view, history, candidates, style, rng, difficulty = 1) {
  const { id, pack, lover, findings, round } = view;
  const name = view.name ?? ((x) => x);
  const { notes, identities, promises } = publicRecord(history, name);
  const ownChecks = new Map();
  for (const f of findings) {
    if (f.type === 'investigation' && f.team) ownChecks.set(f.targetId, f.team);
    if (f.type === 'peek') for (const x of f.playerIds) ownChecks.set(x, 'WEREWOLF');
  }
  const canBetray = view.role === 'WHITE_WEREWOLF' || view.objective === 'last-pair';
  const eligible = candidates.filter(
    (x) => x !== id && x !== lover && (canBetray || !pack.includes(x)),
  );
  const scores = new Map(
    eligible.map((x) => [
      x,
      { target: x, score: rng() * [3.5, 1.85, 1.12][difficulty], reason: '', impact: 0 },
    ]),
  );
  const add = (x, delta, reason = '') => {
    const candidate = scores.get(x);
    if (!candidate) return;
    candidate.score += delta;
    if (reason && delta > candidate.impact) {
      candidate.reason = reason;
      candidate.impact = delta;
    }
  };
  const trust = new Map();
  const falloff = (r) => Math.pow(0.74, Math.max(0, round - r));
  const seen = new Set();
  for (const n of notes) {
    const key = [n.round, n.speaker, n.kind].join('/');
    if (seen.has(key)) continue;
    seen.add(key);
    const cost =
      { switch: 1.4, conflict: 2.3, broken: style === 'Detective' ? 2.5 : 1.4, kept: -0.45 }[
        n.kind
      ] * falloff(n.round);
    add(n.speaker, cost, 'Day ' + n.round + ' — ' + n.text);
    trust.set(n.speaker, (trust.get(n.speaker) ?? 1) - cost * 0.35);
  }
  for (const [speaker, claim] of identities) {
    if (
      (claim === 'investigator' && ['SEER', 'SCOUT'].includes(view.role)) ||
      (claim === 'Doctor' && view.role === 'DOCTOR')
    ) {
      add(speaker, 2.7);
      trust.set(speaker, 0.12);
    }
  }
  const pledge = promises.get(id);
  if (pledge?.round === round) add(pledge.target, style === 'Loyalist' ? 2.1 : 1.2);
  const checkedBy = new Set();
  for (const line of positions(history)) {
    const { speaker: s, kind: k, target: t, round: r } = line;
    if (s === id) continue;
    const known = ownChecks.get(s);
    const reliability =
      known === 'VILLAGE'
        ? 1.35
        : known === 'WEREWOLF'
          ? -0.55
          : Math.max(0.08, Math.min(1.25, trust.get(s) ?? 1));
    const influence =
      (style === 'Skeptic' ? 0.5 : style === 'Loyalist' ? 1.2 : 0.88) * reliability * falloff(r);
    const negative = ['accuse', 'expose', 'promise', 'vote'].includes(k);
    const report = k === 'clear' || k === 'expose';
    if (report) checkedBy.add(s);
    // In a single ballot there is no later night to verify a lone Scout.
    // Trust their public statement less if a second player also claims the role.
    const singleScout =
      view.quick &&
      report &&
      difficulty > 0 &&
      !history.some(
        (line) => line.speaker !== s && ['claim', 'clear', 'expose'].includes(line.kind),
      );
    if (singleScout && s !== id && !isPackRole(view.role)) add(s, -1.4 * influence);
    const opinion = report
      ? singleScout
        ? 3.2
        : 1.8
      : k === 'vote'
        ? 0.29
        : k === 'promise'
          ? 0.57
          : 0.5;
    const reason = negative
      ? k === 'vote'
        ? name(s) + ' voted for ' + name(t) + ' on day ' + r + '.'
        : k === 'expose'
          ? name(s) + ' says they checked ' + name(t) + ' and saw a wolf.'
          : name(s) + ' also suspects ' + name(t) + '.'
      : '';
    add(t, (negative ? 1 : -1) * opinion * influence, reason);
    if (t === id) {
      if (negative)
        add(
          s,
          falloff(r) * (style === 'Hothead' ? 1.5 : 0.48),
          name(s) + ' pointed at me on day ' + r + '.',
        );
      else add(s, -0.5 * falloff(r));
    }
    if (ownChecks.has(t)) {
      const consistent = (ownChecks.get(t) === 'WEREWOLF') === negative;
      add(s, (consistent ? -0.55 : report ? 2.3 : 1) * falloff(r));
    }
  }
  if (isPackRole(view.role)) {
    for (const s of checkedBy) add(s, 1.1);
  }
  const ranking = [...scores.values()].sort((a, b) => b.score - a.score);
  // No amount of table talk overrides a direct check. An inconclusive result
  // contributes no knowledge, and no one is forced to accuse a cleared player.
  return (
    ranking.find((item) => ownChecks.get(item.target) === 'WEREWOLF') ??
    ranking.find((item) => !ownChecks.has(item.target)) ??
    null
  );
}
