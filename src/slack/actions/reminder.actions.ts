import type { App } from '@slack/bolt';
import {
  ACTION_REMINDER_CANCEL,
  ACTION_REMINDER_DONE,
  ACTION_REMINDER_SNOOZE_15,
} from '../../jobs/reminder.worker.js';
import { getHomeState } from '../../modules/onboarding/onboarding.service.js';
import {
  cancelReminder,
  createReminder,
  markReminderDone,
  snoozeReminder,
} from '../../modules/reminders/reminder.service.js';
import { getUserWithWorkspace } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
  type VerifiedActor,
} from '../../shared/authorization.js';
import { AppError, ValidationError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import { buildHomeView } from '../views/home.view.js';
import {
  ACTION_OPEN_CREATE_REMINDER,
  buildReminderModal,
  CALLBACK_CREATE_REMINDER_SUBMIT,
} from '../views/reminder.modal.js';

async function resolveActor(
  teamIdRaw: string | undefined,
  userIdRaw: string | undefined,
  allowedTeamId: string | undefined,
): Promise<VerifiedActor> {
  const slackTeamId = assertAllowedWorkspace(teamIdRaw, allowedTeamId);
  const slackUserId = assertVerifiedSlackUser(userIdRaw);
  const { workspace, user } = await getUserWithWorkspace(slackTeamId, slackUserId);
  return {
    workspaceId: workspace.id,
    userId: user.id,
    slackTeamId,
    slackUserId,
  };
}

async function refreshHomeView(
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
    }),
  });
}

export function registerReminderHandlers(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.action(ACTION_OPEN_CREATE_REMINDER, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string }; trigger_id?: string };
      if (!b.trigger_id) return;
      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      const state = await getHomeState(actor.slackTeamId, actor.slackUserId);
      await client.views.open({
        trigger_id: b.trigger_id,
        view: buildReminderModal(state.preference?.timezone ?? 'UTC'),
      });
    } catch (err) {
      options.logger.error('Failed to open create reminder modal', { err });
    }
  });

  app.view(CALLBACK_CREATE_REMINDER_SUBMIT, async ({ ack, body, view, client }) => {
    try {
      const actor = await resolveActor(body.team?.id, body.user.id, options.allowedTeamId);
      const state = await getHomeState(actor.slackTeamId, actor.slackUserId);
      const timezone = state.preference?.timezone ?? 'UTC';

      const values = view.state.values;
      const title = values['reminder_title_block']?.['title']?.value ?? '';
      const localDate = values['reminder_date_block']?.['local_date']?.selected_date ?? '';
      const localTime = values['reminder_time_block']?.['local_time']?.value ?? '';

      await createReminder(actor, { title, localDate, localTime, timezone });
      await ack();
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to create reminder from modal', { err });
      const msg =
        err instanceof ValidationError || err instanceof AppError
          ? err.message
          : 'Could not schedule reminder. Please check date/time and try again.';
      await ack({
        response_action: 'errors',
        errors: { reminder_time_block: msg },
      });
    }
  });

  app.action(ACTION_REMINDER_DONE, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;
      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      await markReminderDone(actor, act.value);
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to mark reminder done', { err });
    }
  });

  app.action(ACTION_REMINDER_SNOOZE_15, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;
      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      await snoozeReminder(actor, act.value, 15);
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to snooze reminder', { err });
    }
  });

  app.action(ACTION_REMINDER_CANCEL, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;
      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      await cancelReminder(actor, act.value);
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to cancel reminder', { err });
    }
  });
}
