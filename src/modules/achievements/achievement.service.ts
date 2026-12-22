import { z } from 'zod';
import { db } from '../../database/prisma.js';
import type { VerifiedActor } from '../../shared/authorization.js';
import { ValidationError } from '../../shared/errors.js';

export const achievementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Achievement title is required')
    .max(160, 'Achievement title must be 160 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(500, 'Description must be 500 characters or fewer')
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  taskId: z.string().trim().min(1).optional().nullable(),
});

/**
 * Records a private achievement. When linked to a taskId, ensures repeated
 * task completions never produce duplicate achievement celebrations.
 */
export async function recordAchievement(
  actor: VerifiedActor,
  rawInput: z.input<typeof achievementSchema>,
) {
  const parsed = achievementSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }
  const input = parsed.data;

  if (input.taskId) {
    const existing = await db.orm.public.Achievement.where({
      userId: actor.userId,
      taskId: input.taskId,
    }).first();
    if (existing) {
      return { achievement: existing, created: false };
    }
  }

  const created = await db.orm.public.Achievement.create({
    userId: actor.userId,
    taskId: input.taskId ?? null,
    title: input.title,
    description: input.description ?? null,
  });

  return { achievement: created, created: true };
}

export async function listAchievements(actor: VerifiedActor, limit = 10) {
  return db.orm.public.Achievement.where({ userId: actor.userId })
    .orderBy((a) => a.recordedAt.desc())
    .limit(limit)
    .all();
}
