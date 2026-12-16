import { z } from 'zod';

export const LESSON_IDS = ['discreet-reveal', 'target-receipt', 'seer-finding', 'village-vote', 'wolf-parity'] as const;
export const LessonIdSchema = z.enum(LESSON_IDS);
export type LessonId = z.infer<typeof LessonIdSchema>;
export const LessonCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('reveal') }).strict(), z.object({ type: z.literal('acknowledge') }).strict(), z.object({ type: z.literal('wait') }).strict(),
  z.object({ type: z.literal('choose-target'), targetId: z.string().min(1).max(128) }).strict(),
  z.object({ type: z.literal('vote'), targetId: z.string().min(1).max(128).nullable() }).strict(),
]);
export type LessonCommand = z.infer<typeof LessonCommandSchema>;
export const LessonScenarioSchema = z.object({
  version: z.literal(1), id: LessonIdSchema, title: z.string().min(1).max(100), objective: z.string().min(1).max(400),
  steps: z.array(z.object({ action: z.enum(['reveal', 'acknowledge', 'wait', 'choose-target', 'vote']), explanation: z.string().min(1).max(600) }).strict()).min(2).max(8),
}).strict();
export type LessonScenario = z.infer<typeof LessonScenarioSchema>;
const reveal = { action: 'reveal' as const, explanation: 'Reveal only when you can read discreetly. Other players do not receive your private role.' };
const receipt = { action: 'acknowledge' as const, explanation: 'The authority accepted this choice. Read the confirmed receipt; tapping a target alone does not submit a decision.' };
export const LESSON_SCENARIOS: readonly LessonScenario[] = [
  { version: 1, id: 'discreet-reveal', title: 'Discreet reveal', objective: 'Reveal privately, then explain why you keep your screen discreet.', steps: [reveal, { action: 'acknowledge', explanation: 'Hide your private screen before handing the phone to anyone else. This lesson stays on your device.' }] },
  { version: 1, id: 'target-receipt', title: 'Target and receipt', objective: 'Select a legal target, confirm a choice and read its authoritative receipt.', steps: [reveal, { action: 'choose-target', explanation: 'As the Seer, select another living player and confirm the investigation. Self-targeting is invalid.' }, receipt] },
  { version: 1, id: 'seer-finding', title: 'A private Seer finding', objective: 'Investigate another player, wait for dawn and read your private finding.', steps: [reveal, { action: 'choose-target', explanation: 'Choose another living player for a Seer investigation.' }, receipt, { action: 'wait', explanation: 'Advance the injected lesson clock to dawn. A private finding arrives after the night resolves.' }, { action: 'acknowledge', explanation: 'This recorded finding belongs to you. It does not appear on another player’s screen or a public display.' }] },
  { version: 1, id: 'village-vote', title: 'Voting and abstention', objective: 'Confirm one legal vote or abstain, then read the receipt.', steps: [reveal, { action: 'vote', explanation: 'Choose an eligible living player, including yourself under Classic rules, or abstain. Neither choice is prescribed as an optimal strategy.' }, receipt] },
  { version: 1, id: 'wolf-parity', title: 'Wolf parity', objective: 'See why two loyal wolves win against two remaining opponents.', steps: [reveal, { action: 'vote', explanation: 'This authored example starts after one night elimination. Vote for a living village player to reach the equality example.' }, receipt, { action: 'wait', explanation: 'Advance the lesson clock to resolve the authored village vote.' }, { action: 'acknowledge', explanation: 'Two wolves and two opponents remain: equality is sufficient for this ordinary pack victory. Special objectives can prevent parity victory in other decks.' }] },
].map(scenario => LessonScenarioSchema.parse(scenario));
export const LessonProgressSchema = z.object({ version: z.literal(1), completed: z.array(LessonIdSchema).max(5), updatedAt: z.number().int().nonnegative().safe() }).strict()
  .refine(progress => new Set(progress.completed).size === progress.completed.length, 'Repeated lesson completion');
export type LessonProgress = z.infer<typeof LessonProgressSchema>;
