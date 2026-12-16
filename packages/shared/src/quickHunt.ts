import { z } from 'zod';

import { CharacterVariantSchema } from './appearance';
import { CharacterLookSchema } from './characterLook';
import { CharacterPresetSelectionSchema } from './characterPresets';
import { GameStatus } from './enums';

const id = z.string().min(1).max(128), integer = z.number().int().nonnegative().safe();
export const QuickHuntRoleSchema = z.enum(['wolf', 'scout', 'villager']);
export type QuickHuntRole = z.infer<typeof QuickHuntRoleSchema>;
export const QuickHuntPhaseSchema = z.enum(['lobby', 'night', 'discussion', 'voting', 'results', 'closed']);
export const QuickHuntCreateSchema = z.object({ matchMode: z.literal('quick-hunt'), maxPlayers: z.number().int().min(3).max(5).default(4) }).strict();
export const QuickHuntPlayerSchema = z.object({ id, name: z.string().trim().min(2).max(128), isBot: z.boolean(), isReady: z.boolean(), isConnected: z.boolean(), characterVariant: CharacterVariantSchema.optional(), characterLook: CharacterLookSchema.optional(), characterPreset: CharacterPresetSelectionSchema.optional() }).strict();
export type QuickHuntIdentity = Pick<z.infer<typeof QuickHuntPlayerSchema>, 'id' | 'name' | 'isBot' | 'characterVariant' | 'characterLook' | 'characterPreset'>;
const envelope = { mode: z.literal('quick-hunt'), version: z.literal(1), commandId: id, matchId: id, phaseRevision: integer };
export const QuickHuntCommandSchema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('ready'), ready: z.boolean() }).strict(),
  z.object({ ...envelope, type: z.literal('start') }).strict(),
  z.object({ ...envelope, type: z.literal('scout'), targetId: id.nullable() }).strict(),
  z.object({ ...envelope, type: z.literal('vote'), targetId: id.nullable() }).strict(),
  z.object({ ...envelope, type: z.literal('cancel') }).strict(),
]);
export type QuickHuntCommand = z.infer<typeof QuickHuntCommandSchema>;
const assignment = z.object({ playerId: id, role: QuickHuntRoleSchema }).strict();
const outcome = z.object({ winningTeam: z.enum(['VILLAGE', 'WEREWOLF']), reason: z.string().min(1).max(2000), eliminatedId: id.nullable(), tally: z.array(z.object({ playerId: id, count: z.number().int().min(1).max(5) }).strict()).max(5) }).strict();
const finding = z.object({ targetId: id, faction: z.enum(['wolf', 'village']) }).strict();
export const QuickHuntSnapshotSchema = z.object({ version: z.literal(1), mode: z.literal('quick-hunt'), revision: integer, phaseRevision: integer,
  match: z.object({ id, code: z.string().min(6).max(64), hostId: id, maxPlayers: z.number().int().min(3).max(5), status: z.nativeEnum(GameStatus), phase: QuickHuntPhaseSchema, players: z.array(QuickHuntPlayerSchema).min(1).max(5) }).strict(),
  deadlineAt: integer.nullable(), myPlayerId: id, myRole: QuickHuntRoleSchema.nullable(), scoutSubmitted: z.boolean(), finding: finding.nullable(), voted: z.boolean(), myVote: id.nullable(), assignments: z.array(assignment).max(5).nullable(), outcome: outcome.nullable(),
}).strict();
export type QuickHuntSnapshot = z.infer<typeof QuickHuntSnapshotSchema>;
export const QuickHuntSavedSchema = z.object({ version: z.literal(1), mode: z.literal('quick-hunt'), id, code: z.string().min(6).max(64), hostId: id, maxPlayers: z.number().int().min(3).max(5), status: z.nativeEnum(GameStatus), phase: QuickHuntPhaseSchema,
  players: z.array(QuickHuntPlayerSchema).min(1).max(5), assignments: z.array(assignment).max(5), revision: integer, phaseRevision: integer, deadlineAt: integer.nullable(), lastNow: integer,
  scout: z.object({ playerId: id, targetId: id.nullable(), finding: finding.nullable() }).strict().nullable(), votes: z.array(z.object({ playerId: id, targetId: id.nullable() }).strict()).max(5), outcome: outcome.nullable(),
  receipts: z.array(z.object({ actorId: id, command: QuickHuntCommandSchema, result: z.object({ ok: z.literal(true), commandId: id, duplicate: z.boolean(), revision: integer, phaseRevision: integer }).strict() }).strict()).max(128),
}).strict().superRefine((state, context) => {
  const invalid = (message: string) => context.addIssue({ code: z.ZodIssueCode.custom, message });
  const players = new Set(state.players.map(player => player.id));
  if (players.size !== state.players.length || !players.has(state.hostId) || state.players.find(player => player.id === state.hostId)?.isBot || state.players.length > state.maxPlayers) invalid('Invalid Quick Hunt roster');
  if (state.phase === 'lobby' && (state.assignments.length || state.votes.length || state.scout || state.outcome)) invalid('Lobby contains private match results');
  if (!['lobby', 'closed'].includes(state.phase) || state.assignments.length) {
    const roles = state.assignments.map(value => value.role);
    if (state.players.length !== state.maxPlayers || state.assignments.length !== state.players.length || new Set(state.assignments.map(value => value.playerId)).size !== players.size || state.assignments.some(value => !players.has(value.playerId)) || roles.filter(role => role === 'wolf').length !== 1 || roles.filter(role => role === 'scout').length !== (state.maxPlayers > 3 ? 1 : 0)) invalid('Invalid Quick Hunt assignments');
  }
  if (new Set(state.votes.map(vote => vote.playerId)).size !== state.votes.length || state.votes.some(vote => !players.has(vote.playerId) || (vote.targetId !== null && (!players.has(vote.targetId) || vote.targetId === vote.playerId)))) invalid('Invalid Quick Hunt ballots');
  if (['lobby', 'night', 'discussion'].includes(state.phase) && state.votes.length) invalid('Quick Hunt ballot began before voting');
  if (state.scout && (state.assignments.find(value => value.playerId === state.scout?.playerId)?.role !== 'scout' || (state.scout.targetId !== null && (!players.has(state.scout.targetId) || state.scout.targetId === state.scout.playerId)))) invalid('Invalid Scout check');
  if (state.scout?.finding && (state.scout.finding.targetId !== state.scout.targetId || state.scout.finding.faction !== (state.assignments.find(value => value.playerId === state.scout?.targetId)?.role === 'wolf' ? 'wolf' : 'village'))) invalid('Invalid Scout finding');
  if (state.scout && (state.scout.targetId === null) !== (state.scout.finding === null)) invalid('Scout check and finding disagree');
  if (state.outcome) {
    const counts = new Map<string, number>(); for (const vote of state.votes) if (vote.targetId) counts.set(vote.targetId, (counts.get(vote.targetId) ?? 0) + 1);
    const tally = [...counts].map(([playerId, count]) => ({ playerId, count })).sort((a, b) => b.count - a.count || a.playerId.localeCompare(b.playerId));
    const first = tally[0], eliminated = first && (!tally[1] || first.count > tally[1].count) ? first.playerId : null;
    if (JSON.stringify(tally) !== JSON.stringify(state.outcome.tally) || eliminated !== state.outcome.eliminatedId || state.outcome.winningTeam !== (state.assignments.find(value => value.playerId === eliminated)?.role === 'wolf' ? 'VILLAGE' : 'WEREWOLF')) invalid('Quick Hunt outcome contradicts its recorded ballot');
  }
  if ((state.phase === 'results') !== (state.outcome !== null) || (state.phase === 'results' ? state.status !== GameStatus.COMPLETED : state.phase === 'closed' ? state.status !== GameStatus.ABANDONED : state.phase === 'lobby' ? state.status !== GameStatus.LOBBY : state.status !== GameStatus.IN_PROGRESS)) invalid('Invalid Quick Hunt lifecycle');
  if (['night', 'discussion', 'voting'].includes(state.phase) !== (state.deadlineAt !== null)) invalid('Invalid Quick Hunt deadline');
  if (new Set(state.receipts.map(receipt => JSON.stringify([receipt.actorId, receipt.command.commandId]))).size !== state.receipts.length || state.receipts.some(receipt => !players.has(receipt.actorId) || receipt.command.matchId !== state.id || receipt.result.commandId !== receipt.command.commandId)) invalid('Invalid Quick Hunt receipts');
});
export type QuickHuntSavedState = z.infer<typeof QuickHuntSavedSchema>;
export function quickHuntRoles(seats: number): QuickHuntRole[] {
  if (![3, 4, 5].includes(seats)) throw new Error('Quick Hunt requires three to five seats');
  return ['wolf', ...(seats > 3 ? ['scout' as const] : []), ...Array.from({ length: seats - (seats > 3 ? 2 : 1) }, () => 'villager' as const)];
}
