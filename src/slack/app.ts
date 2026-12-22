import { App, ExpressReceiver } from '@slack/bolt';
import { completeOnboarding, getHomeState } from '../modules/onboarding/onboarding.service.js';
import { onboardingPreferencesSchema } from '../modules/preferences/preference.schema.js';
import { assertAllowedWorkspace, assertVerifiedSlackUser } from '../shared/authorization.js';
import type { Logger } from '../shared/logger.js';
import { registerPendingActionHandlers } from './actions/pending-action.actions.js';
import { registerPersonalizationHandlers } from './actions/preferences.actions.js';
import { registerPrivacyHandlers } from './actions/privacy.actions.js';
import { registerReminderHandlers } from './actions/reminder.actions.js';
import { registerTaskHandlers } from './actions/task.actions.js';
import {
  ACTION_OPEN_ONBOARDING,
  ACTION_OPEN_PREFERENCES,
  CALLBACK_ONBOARDING_SUBMIT,
} from './blocks/welcome.blocks.js';
import { registerAppHomeHandler } from './events/app-home.event.js';
import { registerMessageHandler } from './events/message.event.js';
import { buildHomeView } from './views/home.view.js';
import { buildOnboardingModal } from './views/onboarding.modal.js';

export interface SlackAppConfig {
  botToken: string;
  signingSecret: string;
  allowedTeamId?: string | undefined;
  logger: Logger;
}

const FIELD_TO_BLOCK_ID: Record<string, string> = {
  preferredName: 'preferred_name_block',
  timezone: 'timezone_block',
  workingDays: 'working_days_block',
  workStart: 'work_start_block',
  workEnd: 'work_end_block',
};

export function createSlackApp(config: SlackAppConfig): {
  app: App;
  receiver: ExpressReceiver;
} {
  const receiver = new ExpressReceiver({
    signingSecret: config.signingSecret,
    endpoints: '/slack/events',
  });

  // Expose health endpoints on the same HTTP server.
  receiver.router.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'workbuddy-api' });
  });
  receiver.router.get('/readyz', (_req, res) => {
    res.status(200).json({ status: 'ready', service: 'workbuddy-api' });
  });

  const app = new App({
    token: config.botToken,
    receiver,
  });

  registerAppHomeHandler(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });
  registerMessageHandler(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });
  registerTaskHandlers(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });
  registerReminderHandlers(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });
  registerPendingActionHandlers(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });
  registerPersonalizationHandlers(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });
  registerPrivacyHandlers(app, { allowedTeamId: config.allowedTeamId, logger: config.logger });

  const openModalHandler = async ({
    ack,
    body,
    client,
  }: {
    ack: () => Promise<void>;
    body: { team?: { id?: string } | null; user: { id: string }; trigger_id?: string };
    client: App['client'];
  }) => {
    await ack();
    try {
      const teamId = assertAllowedWorkspace(body.team?.id, config.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(body.user.id);
      if (!body.trigger_id) return;

      const state = await getHomeState(teamId, slackUserId);
      const pref = state.preference;

      await client.views.open({
        trigger_id: body.trigger_id,
        view: buildOnboardingModal({
          preferredName: state.user.preferredName,
          timezone: pref?.timezone ?? null,
          workingDays: pref?.workingDays ? [...pref.workingDays] : [1, 2, 3, 4, 5],
          workStart: pref?.workStart ?? '09:00',
          workEnd: pref?.workEnd ?? '17:00',
          morningEnabled: pref?.morningEnabled ?? false,
          eveningEnabled: pref?.eveningEnabled ?? false,
          aiConsent: Boolean(pref?.aiConsentAt),
          memoryEnabled: pref?.memoryEnabled ?? false,
        }),
      });
    } catch (err) {
      config.logger.error('Failed to open onboarding modal', { err });
    }
  };

  app.action(ACTION_OPEN_ONBOARDING, async ({ ack, body, client }) => {
    await openModalHandler({
      ack,
      body: body as { team?: { id?: string } | null; user: { id: string }; trigger_id?: string },
      client,
    });
  });

  app.action(ACTION_OPEN_PREFERENCES, async ({ ack, body, client }) => {
    await openModalHandler({
      ack,
      body: body as { team?: { id?: string } | null; user: { id: string }; trigger_id?: string },
      client,
    });
  });

  app.view(CALLBACK_ONBOARDING_SUBMIT, async ({ ack, body, view, client }) => {
    try {
      const teamId = assertAllowedWorkspace(body.team?.id, config.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(body.user.id);

      const values = view.state.values;
      const preferredName = values['preferred_name_block']?.['preferred_name']?.value ?? '';
      const timezone = values['timezone_block']?.['timezone']?.value ?? '';
      const workingDays = (
        values['working_days_block']?.['working_days']?.selected_options ?? []
      ).map((opt) => Number(opt.value));
      const workStart = values['work_start_block']?.['work_start']?.value ?? '';
      const workEnd = values['work_end_block']?.['work_end']?.value ?? '';
      const checkIns = (values['checkins_block']?.['checkins']?.selected_options ?? []).map(
        (opt) => opt.value,
      );
      const consents = (values['consent_block']?.['consent']?.selected_options ?? []).map(
        (opt) => opt.value,
      );

      const parsed = onboardingPreferencesSchema.safeParse({
        preferredName,
        timezone,
        workingDays,
        workStart,
        workEnd,
        morningEnabled: checkIns.includes('morning'),
        eveningEnabled: checkIns.includes('evening'),
        aiConsent: consents.includes('ai_consent'),
        memoryEnabled: consents.includes('memory_enabled'),
      });

      if (!parsed.success) {
        const errors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const field = String(issue.path[0] ?? 'preferredName');
          const blockId = FIELD_TO_BLOCK_ID[field] ?? 'preferred_name_block';
          errors[blockId] = issue.message;
        }
        await ack({ response_action: 'errors', errors });
        return;
      }

      await ack();

      await completeOnboarding({
        slackTeamId: teamId,
        slackUserId,
        preferences: parsed.data,
      });

      const homeState = await getHomeState(teamId, slackUserId);
      await client.views.publish({
        user_id: slackUserId,
        view: buildHomeView({
          preferredName: homeState.user.preferredName,
          onboarded: homeState.onboarded,
          pendingTasks: homeState.pendingTasks,
          completedTasks: homeState.completedTasks,
          upcomingReminders: homeState.upcomingReminders,
          quietMode: homeState.quietMode,
          aiEnabled: Boolean(homeState.preference?.aiConsentAt),
          timezone: homeState.preference?.timezone ?? null,
          tasks: homeState.tasks,
          reminders: homeState.reminders,
          memories: homeState.memories,
          achievements: homeState.achievements,
        }),
      });
    } catch (err) {
      config.logger.error('Failed to handle onboarding modal submission', { err });
      await ack({
        response_action: 'errors',
        errors: {
          preferred_name_block: 'Could not save preferences right now. Please try again.',
        },
      });
    }
  });

  return { app, receiver };
}
