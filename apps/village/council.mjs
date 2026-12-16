import { isPackRole } from '@warewolf-party/shared';
import { assess, publicRecord } from './evidence.mjs';

const traits = ['Detective', 'Hothead', 'Loyalist', 'Skeptic', 'Observer', 'Opportunist'];
export const trait = (id) => traits[Number(id.slice(1)) % traits.length];
export const moves = {
  accuse: 'I think % is a wolf.',
  defend: 'I trust %. Leave them out of this.',
  ask: '%, who would you put on trial?',
  why: '%, what makes you think so?',
  challenge: '%, explain your last vote.',
  clear: 'I checked %. Village.',
  expose: 'I checked %. Wolf.',
  claim: 'I am the Seer.',
  doctor: 'I am the Doctor.',
  promise: 'I will vote for %.',
  deny: 'I am a Villager.',
};

export function suspect(view, history, candidates, rng, difficulty = 1) {
  return assess(view, history, candidates, trait(view.id), rng, difficulty)?.target ?? null;
}

export function reply(view, history, rng, difficulty, question = null) {
  const { id, alive, role, findings, round, name } = view;
  const style = trait(id);
  const line = (kind, target, text) => ({ speaker: id, kind, target, text, round });
  const past = history.filter((x) => x.speaker === id);
  const vote = past.findLast((x) => x.kind === 'vote');
  const report = past.findLast((x) => x.round === round && ['clear', 'expose'].includes(x.kind));
  const last = past.findLast(
    (x) => x.round === round && ['accuse', 'promise', 'expose'].includes(x.kind),
  );
  const latest = history.at(-1);
  if (question === 'challenge') {
    if (!vote) return line('answer', null, 'I haven’t cast a ballot yet.');
    const promise = past.findLast((x) => x.kind === 'promise' && x.round === vote.round);
    const reason =
      vote.ballot === 2
        ? 'That was the runoff. Only the tied candidates were eligible.'
        : !promise
          ? 'I made no pledge that day.'
          : promise.target === vote.target
            ? 'That’s who I promised to vote for.'
            : 'I had pledged to vote for ' + name(promise.target) + '. I changed my mind.';
    return line(
      'answer',
      vote.target,
      'On day ' + vote.round + ' I voted for ' + name(vote.target) + '. ' + reason,
    );
  }
  if (question === 'why') {
    if (!last)
      return line(
        'answer',
        null,
        report
          ? 'I reported a village check on ' +
              name(report.target) +
              '. I haven’t accused anyone today.'
          : 'I haven’t accused anyone today.',
      );
    // A later accusation cannot have motivated an earlier statement.
    const evidence = assess(
      view,
      history.slice(0, history.lastIndexOf(last)),
      [last.target],
      style,
      () => 0,
      difficulty,
    );
    const reason =
      last.kind === 'expose'
        ? 'I stand by my claim about ' + name(last.target) + '.'
        : evidence?.reason || 'I have a hunch about ' + name(last.target) + ', but no proof.';
    return line('answer', last.target, reason);
  }
  if (question === 'defend' || question === 'clear') {
    const pledge = past.findLast((x) => x.round === round && x.kind === 'promise');
    return line(
      'answer',
      null,
      pledge
        ? 'Thanks. I still intend to vote for ' + name(pledge.target) + '.'
        : 'I appreciate it, ' +
            name(latest.speaker) +
            '. Let’s compare the ballots before we decide.',
    );
  }
  const latestChecks = new Map();
  for (const check of findings)
    if (check.type === 'investigation' && check.team && alive.includes(check.targetId))
      latestChecks.set(check.targetId, check);
  const checks = [...latestChecks.values()];
  const result = checks.find((x) => x.team === 'WEREWOLF') ?? checks.at(-1);
  const title = view.quick ? 'Scout' : 'Seer';
  const challenged = ['accuse', 'expose', 'counter'].includes(question);
  if (report && question) {
    return line(
      'answer',
      report.target,
      'I already reported my check on ' +
        name(report.target) +
        '. I saw ' +
        (report.kind === 'clear' ? 'village.' : 'a wolf.'),
    );
  }
  if (
    result &&
    (view.quick || question || result.team === 'WEREWOLF' || round > 1 || rng() < 0.38)
  ) {
    return line(
      result.team === 'WEREWOLF' ? 'expose' : 'clear',
      result.targetId,
      'I’m the ' +
        title +
        '. I checked ' +
        name(result.targetId) +
        ' on night ' +
        result.round +
        '. ' +
        (result.team === 'WEREWOLF' ? 'A wolf.' : 'Village.'),
    );
  }
  if (question === 'counter' && ['SEER', 'SCOUT'].includes(role))
    return line('claim', null, 'That’s my role. I’m the ' + title + '.');
  const pick = suspect(view, history, alive, rng, difficulty);
  if (!pick)
    return question ? line('answer', null, 'I can’t make a case against anyone right now.') : null;
  const canBluff =
    view.hasInvestigator &&
    !report &&
    !history.some(
      (l) =>
        l.round === round &&
        view.pack.includes(l.speaker) &&
        ['claim', 'clear', 'expose'].includes(l.kind),
    );
  if (isPackRole(role) && canBluff && (challenged || rng() < 0.2))
    return line(
      'expose',
      pick,
      'I’m the ' + title + '. I checked ' + name(pick) + '. A wolf, I swear it.',
    );
  if (challenged) {
    if (role === 'DOCTOR')
      return line('doctor', null, 'I’m the Doctor. You’ll lose your protection if I go.');
    return line('accuse', pick, 'That’s a mistake. Look at ' + name(pick) + ' instead.');
  }
  if (last && last.target === pick && question)
    return line('answer', pick, 'I still suspect ' + name(pick) + '. Ask me why.');
  const clue = publicRecord(history, name).notes.findLast(
    (n) => n.speaker === pick && n.kind !== 'kept',
  );
  if (clue && difficulty > 0) return line('accuse', pick, clue.text + ' I want an explanation.');
  const otherVote = history.findLast((x) => x.kind === 'vote' && x.speaker === pick);
  if (otherVote && (style === 'Detective' || style === 'Observer'))
    return line(
      'accuse',
      pick,
      name(pick) + ' voted for ' + name(otherVote.target) + ' on day ' + otherVote.round + '. Why?',
    );
  if (vote?.target === pick)
    return line('promise', pick, 'I stand by my vote. ' + name(pick) + ' again.');
  const earlier = past.findLast((x) => ['accuse', 'promise'].includes(x.kind) && x.round < round);
  if (earlier && earlier.target !== pick)
    return line(
      'accuse',
      pick,
      'On day ' +
        earlier.round +
        ' I suspected ' +
        name(earlier.target) +
        '. Today I suspect ' +
        name(pick) +
        '.',
    );
  const words = {
    Detective: 'Let’s hear an alibi from %.',
    Hothead: 'Enough talk. Put % on trial!',
    Skeptic: 'I’m still unconvinced. What about %?',
    Loyalist: 'If we have to pick, I’ll vote for %.',
    Observer: 'I’ll be watching % today.',
    Opportunist: 'My vote goes to %. Who’s with me?',
  };
  return line(
    ['Loyalist', 'Opportunist'].includes(style) ? 'promise' : 'accuse',
    pick,
    words[style].replace('%', () => name(pick)),
  );
}

// Refine only legal targets from the existing command. No access to the match's deal.
export function refineCommand(command, actor, history, rng, difficulty) {
  if (!command) return null;
  if (command.type === 'vote' && !['TANNER', 'FOOL'].includes(actor.role)) {
    return { ...command, targetId: suspect(actor, history, actor.legalTargetIds, rng, difficulty) };
  }
  if (difficulty > 0 && ['knight-challenge', 'hunter-shot'].includes(command.type)) {
    const targetId = suspect(actor, history, actor.legalTargetIds, rng, difficulty);
    return targetId ? { ...command, targetId } : null;
  }
  if (command.type !== 'night-action' || difficulty === 0) return command;
  const legal = actor.legalTargetIds.filter((x) => x !== actor.lover);
  if (command.actionType === 'SEER_INVESTIGATE') {
    const unknown = legal.filter(
      (x) => !actor.findings.some((f) => f.type === 'investigation' && f.team && f.targetId === x),
    );
    const focus = suspect(actor, history, unknown, rng, difficulty);
    return focus ? { ...command, targetId: focus } : command;
  }
  const protecting = ['GUARD_PROTECT', 'DOCTOR_PROTECT', 'DEFENDER_PROTECT'].includes(
    command.actionType,
  );
  if (!protecting && command.actionType !== 'WEREWOLF_KILL') return command;
  if (protecting && actor.lover && actor.legalTargetIds.includes(actor.lover))
    return { ...command, targetId: actor.lover };
  const { identities, notes } = publicRecord(history, actor.name);
  const candidates = legal.filter(
    (x) =>
      identities.has(x) &&
      !actor.pack.includes(x) &&
      !notes.some((n) => n.speaker === x && n.kind === 'conflict'),
  );
  const preferred =
    candidates.find((x) => identities.get(x) === 'investigator') ??
    candidates.find((x) => identities.get(x) === 'Doctor');
  return preferred && rng() < (difficulty === 2 ? 0.78 : 0.45)
    ? { ...command, targetId: preferred }
    : command;
}
