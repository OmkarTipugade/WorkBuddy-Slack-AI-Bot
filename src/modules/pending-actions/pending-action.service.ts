import { db } from '../../database/prisma.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';

type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | { [key: string]: JsonValue } | JsonValue[];

const PROPOSAL_TTL_MS = 30 * 60 * 1000; // 30 minutes

export async function createPendingProposal(params: {
  userId: string;
  type: string;
  payload: Record<string, JsonValue>;
  sourceKey: string;
}) {
  const existing = await db.orm.public.PendingAction.where({
    userId: params.userId,
    sourceKey: params.sourceKey,
  }).first();
  if (existing) return existing;

  return db.orm.public.PendingAction.create({
    userId: params.userId,
    type: params.type,
    payload: params.payload,
    status: 'PENDING',
    expiresAt: new Date(Date.now() + PROPOSAL_TTL_MS),
    sourceKey: params.sourceKey,
  });
}

export async function claimPendingProposal(
  userId: string,
  actionId: string,
  decision: 'CONFIRMED' | 'REJECTED',
) {
  const existing = await db.orm.public.PendingAction.where({ id: actionId, userId }).first();
  if (!existing) {
    throw new NotFoundError('This confirmation has expired or was not found.');
  }
  if (existing.status !== 'PENDING') {
    throw new ConflictError(`This action was already ${existing.status.toLowerCase()}.`);
  }
  if (existing.expiresAt.getTime() <= Date.now()) {
    await db.orm.public.PendingAction.where({ id: actionId, userId, status: 'PENDING' }).updateFirst({
      status: 'EXPIRED',
    });
    throw new ConflictError('This confirmation has expired. Please ask again.');
  }

  const claimed = await db.orm.public.PendingAction.where({
    id: actionId,
    userId,
    status: 'PENDING',
  }).updateFirst({ status: decision });

  if (!claimed) {
    throw new ConflictError('This action is already being processed.');
  }
  return claimed;
}
