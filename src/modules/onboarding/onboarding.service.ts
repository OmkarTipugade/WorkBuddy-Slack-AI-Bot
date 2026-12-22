import { db } from '../../database/prisma.js';
import { getLocalDateString } from '../../shared/time.js';
import { getTodayCheckInStatus } from '../check-ins/check-in.service.js';
import { upsertUserPreference } from '../preferences/preference.service.js';
import type { OnboardingPreferencesInput } from '../preferences/preference.schema.js';
import { ensureWorkspace, upsertUser } from '../users/user.service.js';

export async function completeOnboarding(params: {
  slackTeamId: string;
  slackUserId: string;
  dmChannelId?: string | undefined;
  preferences: OnboardingPreferencesInput;
}) {
  return db.transaction(async (tx) => {
    const workspace = await ensureWorkspace(params.slackTeamId, tx);
    const user = await upsertUser(
      {
        workspaceId: workspace.id,
        slackUserId: params.slackUserId,
        dmChannelId: params.dmChannelId,
        preferredName: params.preferences.preferredName,
      },
      tx,
    );
    const preference = await upsertUserPreference(user.id, params.preferences, tx);
    return { workspace, user, preference };
  });
}

export async function getHomeState(slackTeamId: string, slackUserId: string) {
  const workspace = await ensureWorkspace(slackTeamId);
  const user = await upsertUser({ workspaceId: workspace.id, slackUserId });
  const preference = await db.orm.public.UserPreference.where({ userId: user.id }).first();

  const tasks = await db.orm.public.Task.where({ userId: user.id })
    .orderBy((t) => t.createdAt.desc())
    .limit(30)
    .all();
  const pendingTasks = tasks.filter(
    (t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS',
  ).length;
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;

  const reminders = await db.orm.public.Reminder.where({ userId: user.id })
    .where((r) => r.status.in(['PENDING', 'PROCESSING']))
    .orderBy((r) => r.dueAt.asc())
    .limit(15)
    .all();

  const now = new Date();
  const rawMemories = await db.orm.public.Memory.where({ userId: user.id })
    .orderBy((m) => m.approvedAt.desc())
    .limit(15)
    .all();
  const memories = rawMemories.filter((m) => m.expiresAt === null || m.expiresAt > now);

  const achievements = await db.orm.public.Achievement.where({ userId: user.id })
    .orderBy((a) => a.recordedAt.desc())
    .limit(5)
    .all();

  const tz = preference?.timezone ?? 'UTC';
  const checkInStatus = await getTodayCheckInStatus(user.id, getLocalDateString(now, tz));

  return {
    workspace,
    user,
    preference,
    onboarded: preference !== null,
    pendingTasks,
    completedTasks,
    tasks,
    reminders,
    memories,
    achievements,
    checkInStatus,
    upcomingReminders: reminders.length,
    quietMode: Boolean(
      preference?.notificationsPaused ||
        (preference?.pausedUntil && preference.pausedUntil > new Date()),
    ),
  };
}
