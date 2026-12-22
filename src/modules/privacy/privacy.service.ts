import { db } from '../../database/prisma.js';
import type { VerifiedActor } from '../../shared/authorization.js';

export interface UserDataExport {
  exportedAt: string;
  user: {
    id: string;
    preferredName: string | null;
    createdAt: string;
  };
  preferences: {
    timezone: string;
    workingDays: number[];
    workStart: string;
    workEnd: string;
    morningEnabled: boolean;
    eveningEnabled: boolean;
    notificationsPaused: boolean;
    pausedUntil: string | null;
    aiConsentEnabled: boolean;
    memoryEnabled: boolean;
  } | null;
  tasks: Array<{
    id: string;
    title: string;
    description: string | null;
    status: string;
    priority: string;
    dueAt: string | null;
    completedAt: string | null;
  }>;
  reminders: Array<{
    id: string;
    title: string;
    dueAt: string;
    status: string;
    timezone: string;
  }>;
  memories: Array<{
    id: string;
    content: string;
    approvedAt: string;
    expiresAt: string | null;
  }>;
  achievements: Array<{
    id: string;
    title: string;
    description: string | null;
    recordedAt: string;
  }>;
  checkIns: Array<{
    id: string;
    kind: string;
    localDate: string;
    status: string;
  }>;
  retentionNotes: string[];
}

export async function exportUserData(actor: VerifiedActor): Promise<UserDataExport> {
  const user = await db.orm.public.User.where({
    id: actor.userId,
    workspaceId: actor.workspaceId,
  }).first();

  if (!user) {
    throw new Error('User not found');
  }

  const [pref, tasks, reminders, memories, achievements, checkIns] = await Promise.all([
    db.orm.public.UserPreference.where({ userId: user.id }).first(),
    db.orm.public.Task.where({ userId: user.id }).all(),
    db.orm.public.Reminder.where({ userId: user.id }).all(),
    db.orm.public.Memory.where({ userId: user.id }).all(),
    db.orm.public.Achievement.where({ userId: user.id }).all(),
    db.orm.public.CheckIn.where({ userId: user.id }).all(),
  ]);

  const now = new Date();
  return {
    exportedAt: now.toISOString(),
    user: {
      id: user.id,
      preferredName: user.preferredName,
      createdAt: user.createdAt.toISOString(),
    },
    preferences: pref
      ? {
          timezone: pref.timezone,
          workingDays: [...pref.workingDays],
          workStart: pref.workStart,
          workEnd: pref.workEnd,
          morningEnabled: pref.morningEnabled,
          eveningEnabled: pref.eveningEnabled,
          notificationsPaused: pref.notificationsPaused,
          pausedUntil: pref.pausedUntil ? pref.pausedUntil.toISOString() : null,
          aiConsentEnabled: Boolean(pref.aiConsentAt),
          memoryEnabled: pref.memoryEnabled,
        }
      : null,
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      dueAt: t.dueAt ? t.dueAt.toISOString() : null,
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
    })),
    reminders: reminders.map((r) => ({
      id: r.id,
      title: r.title,
      dueAt: r.dueAt.toISOString(),
      status: r.status,
      timezone: r.timezone,
    })),
    memories: memories
      .filter((m) => m.expiresAt === null || m.expiresAt > now)
      .map((m) => ({
        id: m.id,
        content: m.content,
        approvedAt: m.approvedAt.toISOString(),
        expiresAt: m.expiresAt ? m.expiresAt.toISOString() : null,
      })),
    achievements: achievements.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      recordedAt: a.recordedAt.toISOString(),
    })),
    checkIns: checkIns.map((c) => ({
      id: c.id,
      kind: c.kind,
      localDate: c.localDate,
      status: c.status,
    })),
    retentionNotes: [
      'Messages already delivered in Slack remain subject to your Slack workspace retention policy.',
      'External AI prompts (if previously consented) are subject to JarvisLabs retention policy.',
      'No Slack tokens, secrets, or other employees data are included in this export.',
    ],
  };
}

/**
 * Performs privacy-safe employee data deletion inside a single transaction:
 * 1. Disables notifications, check-ins, AI consent, and memory immediately.
 * 2. Cancels pending reminders & expires pending confirmation actions.
 * 3. Deletes owned content (tasks, reminders, memories, achievements, check-ins, messages).
 * 4. Scrubs queued outbox payloads belonging to the user.
 * 5. Tombstones the User row (deletedAt) so stale events cannot re-onboard them.
 */
export async function deleteUserData(actor: VerifiedActor): Promise<{ deletedAt: string }> {
  const deletedAt = new Date();

  await db.transaction(async (tx) => {
    await tx.orm.public.UserPreference.where({ userId: actor.userId }).updateFirst({
      morningEnabled: false,
      eveningEnabled: false,
      notificationsPaused: true,
      pausedUntil: null,
      aiConsentAt: null,
      memoryEnabled: false,
    });

    await tx.orm.public.PendingAction.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.ConversationMessage.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.Memory.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.Achievement.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.CheckIn.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.Task.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.Reminder.where({ userId: actor.userId }).deleteAll();
    await tx.orm.public.NotificationDelivery.where({ userId: actor.userId }).deleteAll();

    await tx.orm.public.OutboxJob.where({ userId: actor.userId }).updateAll({
      status: 'FAILED',
      payload: { scrubbed: true },
    });

    await tx.orm.public.User.where({
      id: actor.userId,
      workspaceId: actor.workspaceId,
    }).updateFirst({
      deletedAt,
      preferredName: null,
      dmChannelId: null,
    });
  });

  return { deletedAt: deletedAt.toISOString() };
}
