import { db } from '../../database/prisma.js';
import type { VerifiedActor } from '../../shared/authorization.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { localDateTimeToUtc } from '../../shared/time.js';
import {
  cancelReminderForOwner,
  createReminderRow,
  findReminderByIdForOwner,
  listUpcomingRemindersForOwner,
  updateReminderForRevision,
} from './reminder.repository.js';
import {
  createReminderSchema,
  rescheduleReminderSchema,
  snoozeReminderSchema,
  type CreateReminderInput,
  type ReminderJobPayload,
  type RescheduleReminderInput,
} from './reminder.schema.js';

export const QUEUE_REMINDER_DELIVER = 'reminder.deliver';

export function buildReminderDedupeKey(reminderId: string, revision: number): string {
  return `reminder:${reminderId}:rev:${revision}`;
}

export async function createReminder(actor: VerifiedActor, rawInput: CreateReminderInput) {
  const parsed = createReminderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }
  const input = parsed.data;
  const dueAt = localDateTimeToUtc(input.localDate, input.localTime, input.timezone);

  if (dueAt.getTime() <= Date.now()) {
    throw new ValidationError('Reminder time must be in the future');
  }

  return db.transaction(async (tx) => {
    const reminder = await createReminderRow(
      {
        userId: actor.userId,
        title: input.title,
        dueAt,
        timezone: input.timezone,
      },
      tx,
    );

    const dedupeKey = buildReminderDedupeKey(reminder.id, reminder.revision);
    const payload: ReminderJobPayload = {
      version: 1,
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      reminderId: reminder.id,
      revision: reminder.revision,
      deliveryKey: dedupeKey,
    };

    await tx.orm.public.OutboxJob.create({
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      jobType: QUEUE_REMINDER_DELIVER,
      payload: { ...payload },
      dedupeKey,
      status: 'PENDING',
      availableAt: dueAt,
    });

    return reminder;
  });
}

export async function listUpcomingReminders(actor: VerifiedActor, limit = 15) {
  return listUpcomingRemindersForOwner(actor.userId, limit);
}

export async function snoozeReminder(
  actor: VerifiedActor,
  reminderId: string,
  minutes = 15,
) {
  const parsed = snoozeReminderSchema.safeParse({ minutes });
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }

  const newDueAt = new Date(Date.now() + parsed.data.minutes * 60_000);

  return db.transaction(async (tx) => {
    const existing = await findReminderByIdForOwner(actor.userId, reminderId, tx);
    if (!existing) throw new NotFoundError('Reminder not found');
    if (existing.status === 'CANCELLED') {
      throw new ConflictError('Cannot snooze a cancelled reminder');
    }

    const nextRevision = existing.revision + 1;
    const updated = await updateReminderForRevision(
      actor.userId,
      reminderId,
      existing.revision,
      {
        dueAt: newDueAt,
        timezone: existing.timezone,
        status: 'PENDING',
        revision: nextRevision,
      },
      tx,
    );
    if (!updated) {
      throw new ConflictError('Reminder was updated concurrently. Please try again.');
    }

    const dedupeKey = buildReminderDedupeKey(reminderId, nextRevision);
    const payload: ReminderJobPayload = {
      version: 1,
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      reminderId,
      revision: nextRevision,
      deliveryKey: dedupeKey,
    };

    await tx.orm.public.OutboxJob.create({
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      jobType: QUEUE_REMINDER_DELIVER,
      payload: { ...payload },
      dedupeKey,
      status: 'PENDING',
      availableAt: newDueAt,
    });

    return updated;
  });
}

export async function rescheduleReminder(
  actor: VerifiedActor,
  reminderId: string,
  rawInput: RescheduleReminderInput,
) {
  const parsed = rescheduleReminderSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }
  const dueAt = localDateTimeToUtc(
    parsed.data.localDate,
    parsed.data.localTime,
    parsed.data.timezone,
  );
  if (dueAt.getTime() <= Date.now()) {
    throw new ValidationError('Reminder time must be in the future');
  }

  return db.transaction(async (tx) => {
    const existing = await findReminderByIdForOwner(actor.userId, reminderId, tx);
    if (!existing) throw new NotFoundError('Reminder not found');
    if (existing.status === 'CANCELLED') {
      throw new ConflictError('Cannot reschedule a cancelled reminder');
    }

    const nextRevision = existing.revision + 1;
    const updated = await updateReminderForRevision(
      actor.userId,
      reminderId,
      existing.revision,
      {
        dueAt,
        timezone: parsed.data.timezone,
        status: 'PENDING',
        revision: nextRevision,
      },
      tx,
    );
    if (!updated) {
      throw new ConflictError('Reminder was updated concurrently. Please try again.');
    }

    const dedupeKey = buildReminderDedupeKey(reminderId, nextRevision);
    const payload: ReminderJobPayload = {
      version: 1,
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      reminderId,
      revision: nextRevision,
      deliveryKey: dedupeKey,
    };

    await tx.orm.public.OutboxJob.create({
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      jobType: QUEUE_REMINDER_DELIVER,
      payload: { ...payload },
      dedupeKey,
      status: 'PENDING',
      availableAt: dueAt,
    });

    return updated;
  });
}

export async function cancelReminder(actor: VerifiedActor, reminderId: string) {
  const cancelled = await cancelReminderForOwner(actor.userId, reminderId);
  if (cancelled) return cancelled;

  const existing = await findReminderByIdForOwner(actor.userId, reminderId);
  if (!existing) throw new NotFoundError('Reminder not found');
  if (existing.status === 'CANCELLED') return existing;
  return existing;
}

export async function markReminderDone(actor: VerifiedActor, reminderId: string) {
  const existing = await findReminderByIdForOwner(actor.userId, reminderId);
  if (!existing) throw new NotFoundError('Reminder not found');
  if (existing.status === 'SENT' || existing.status === 'CANCELLED') return existing;

  const updated = await db.orm.public.Reminder.where({
    id: reminderId,
    userId: actor.userId,
  }).updateFirst({ status: 'SENT' });
  return updated ?? existing;
}
