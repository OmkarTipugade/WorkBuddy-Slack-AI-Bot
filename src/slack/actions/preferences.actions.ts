import type { App } from '@slack/bolt';
import { db } from '../../database/prisma.js';
import { recordManualCheckIn } from '../../modules/check-ins/check-in.service.js';
import { deleteMemory } from '../../modules/memories/memory.service.js';
import { getHomeState } from '../../modules/onboarding/onboarding.service.js';
import { getUserWithWorkspace } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
} from '../../shared/authorization.js';
import type { Logger } from '../../shared/logger.js';
import { getLocalDateString } from '../../shared/time.js';
import { ACTION_DELETE_MEMORY } from '../blocks/memory.blocks.js';
import {
  ACTION_QUICK_CHECK_IN,
  ACTION_QUICK_CHECK_OUT,
  ACTION_TOGGLE_QUIET_MODE,
  buildHomeView,
} from '../views/home.view.js';

export async function publishHomeView(
  client: App['client'],
  slackTeamId: string,
  slackUserId: string,
): Promise<void> {
  const state = await getHomeState(slackTeamId, slackUserId);
  await client.views.publish({
    user_id: slackUserId,
    view: buildHomeView({
      preferredName: state.user.preferredName,
      onboarded: state.onboarded,
      pendingTasks: state.pendingTasks,
      completedTasks: state.completedTasks,
      upcomingReminders: state.upcomingReminders,
      quietMode: state.quietMode,
      aiEnabled: Boolean(state.preference?.aiConsentAt),
      timezone: state.preference?.timezone ?? null,
      tasks: state.tasks,
      reminders: state.reminders,
      memories: state.memories,
      achievements: state.achievements,
      checkInStatus: state.checkInStatus,
    }),
  });
}

export function registerPersonalizationHandlers(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.action(ACTION_DELETE_MEMORY, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;

      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { workspace, user } = await getUserWithWorkspace(slackTeamId, slackUserId);

      await deleteMemory(
        {
          workspaceId: workspace.id,
          userId: user.id,
          slackTeamId,
          slackUserId,
        },
        act.value,
      );

      await publishHomeView(client, slackTeamId, slackUserId);
    } catch (err) {
      options.logger.error('Failed to delete memory', { err });
    }
  });

  app.action(ACTION_QUICK_CHECK_IN, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { user } = await getUserWithWorkspace(slackTeamId, slackUserId);
      const pref = await db.orm.public.UserPreference.where({ userId: user.id }).first();
      const tz = pref?.timezone ?? 'UTC';
      const localDate = getLocalDateString(new Date(), tz);

      await recordManualCheckIn({
        userId: user.id,
        kind: 'MORNING',
        localDate,
        note: 'Checked in from App Home',
      });

      await publishHomeView(client, slackTeamId, slackUserId);
    } catch (err) {
      options.logger.error('Failed to record quick check-in', { err });
    }
  });

  app.action(ACTION_QUICK_CHECK_OUT, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { user } = await getUserWithWorkspace(slackTeamId, slackUserId);
      const pref = await db.orm.public.UserPreference.where({ userId: user.id }).first();
      const tz = pref?.timezone ?? 'UTC';
      const localDate = getLocalDateString(new Date(), tz);

      await recordManualCheckIn({
        userId: user.id,
        kind: 'EVENING',
        localDate,
        note: 'Checked out from App Home',
      });

      await publishHomeView(client, slackTeamId, slackUserId);
    } catch (err) {
      options.logger.error('Failed to record quick check-out', { err });
    }
  });

  app.action(ACTION_TOGGLE_QUIET_MODE, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { user } = await getUserWithWorkspace(slackTeamId, slackUserId);
      const pref = await db.orm.public.UserPreference.where({ userId: user.id }).first();

      if (pref) {
        const isCurrentlyPaused = Boolean(
          pref.notificationsPaused || (pref.pausedUntil && pref.pausedUntil > new Date()),
        );
        await db.orm.public.UserPreference.where({ userId: user.id }).updateFirst({
          notificationsPaused: !isCurrentlyPaused,
          pausedUntil: null,
        });
      } else {
        await db.orm.public.UserPreference.create({
          userId: user.id,
          timezone: 'UTC',
          workingDays: [1, 2, 3, 4, 5],
          workStart: '09:00',
          workEnd: '17:00',
          morningEnabled: false,
          eveningEnabled: false,
          checkInTimes: {},
          notificationsPaused: true,
          pausedUntil: null,
          aiConsentAt: null,
          memoryEnabled: false,
        });
      }

      await publishHomeView(client, slackTeamId, slackUserId);
    } catch (err) {
      options.logger.error('Failed to toggle quiet mode', { err });
    }
  });
}
