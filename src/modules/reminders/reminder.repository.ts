import { db } from '../../database/prisma.js';
import type { DbClient } from '../users/user.service.js';
import type { ReminderStatus } from './reminder.schema.js';

export async function createReminderRow(
  data: {
    userId: string;
    title: string;
    dueAt: Date;
    timezone: string;
  },
  client: DbClient = db,
) {
  return client.orm.public.Reminder.create({
    userId: data.userId,
    title: data.title,
    dueAt: data.dueAt,
    status: 'PENDING',
    revision: 1,
    recurrenceRule: null,
    timezone: data.timezone,
  });
}

export async function findReminderByIdForOwner(
  userId: string,
  reminderId: string,
  client: DbClient = db,
) {
  return client.orm.public.Reminder.where({ id: reminderId, userId }).first();
}

export async function listUpcomingRemindersForOwner(
  userId: string,
  limit = 15,
  client: DbClient = db,
) {
  return client.orm.public.Reminder.where({ userId })
    .where((r) => r.status.in(['PENDING', 'PROCESSING']))
    .orderBy((r) => r.dueAt.asc())
    .limit(limit)
    .all();
}

export async function updateReminderForRevision(
  userId: string,
  reminderId: string,
  currentRevision: number,
  patch: {
    dueAt: Date;
    timezone: string;
    status: ReminderStatus;
    revision: number;
  },
  client: DbClient = db,
) {
  return client.orm.public.Reminder.where({
    id: reminderId,
    userId,
    revision: currentRevision,
  }).updateFirst(patch);
}

export async function cancelReminderForOwner(
  userId: string,
  reminderId: string,
  client: DbClient = db,
) {
  return client.orm.public.Reminder.where({ id: reminderId, userId })
    .where((r) => r.status.in(['PENDING', 'PROCESSING']))
    .updateFirst({ status: 'CANCELLED' });
}
