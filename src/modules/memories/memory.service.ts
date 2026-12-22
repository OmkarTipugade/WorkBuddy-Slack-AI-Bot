import { z } from 'zod';
import { db } from '../../database/prisma.js';
import type { VerifiedActor } from '../../shared/authorization.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';

export const memoryContentSchema = z
  .string()
  .trim()
  .min(1, 'Memory content is required')
  .max(500, 'Memory must be 500 characters or fewer');

export async function saveApprovedMemory(
  actor: VerifiedActor,
  content: string,
  expiresAt: Date | null = null,
) {
  const parsed = memoryContentSchema.safeParse(content);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid memory content');
  }

  return db.orm.public.Memory.create({
    userId: actor.userId,
    content: parsed.data,
    approvedAt: new Date(),
    expiresAt,
  });
}

export async function listApprovedMemories(actor: VerifiedActor, limit = 15) {
  const now = new Date();
  const rows = await db.orm.public.Memory.where({ userId: actor.userId })
    .orderBy((m) => m.approvedAt.desc())
    .limit(limit)
    .all();

  return rows.filter((m) => m.expiresAt === null || m.expiresAt > now);
}

export async function updateMemory(
  actor: VerifiedActor,
  memoryId: string,
  content: string,
) {
  const parsed = memoryContentSchema.safeParse(content);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid memory content');
  }

  const updated = await db.orm.public.Memory.where({
    id: memoryId,
    userId: actor.userId,
  }).updateFirst({
    content: parsed.data,
  });

  if (!updated) {
    throw new NotFoundError('Memory not found');
  }
  return updated;
}

/**
 * Deletes an approved memory and clears recent conversation context so stale
 * references to the deleted memory cannot linger in future AI prompts.
 */
export async function deleteMemory(actor: VerifiedActor, memoryId: string) {
  const existing = await db.orm.public.Memory.where({
    id: memoryId,
    userId: actor.userId,
  }).first();

  if (!existing) {
    throw new NotFoundError('Memory not found');
  }

  await db.transaction(async (tx) => {
    await tx.orm.public.Memory.where({ id: memoryId, userId: actor.userId }).deleteFirst();
    await tx.orm.public.ConversationMessage.where({ userId: actor.userId }).deleteAll();
  });

  return { deleted: true, memoryId };
}
