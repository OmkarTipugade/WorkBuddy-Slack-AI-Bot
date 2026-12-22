import type { App } from '@slack/bolt';
import { getHomeState } from '../../modules/onboarding/onboarding.service.js';
import { assertAllowedWorkspace, assertVerifiedSlackUser } from '../../shared/authorization.js';
import type { Logger } from '../../shared/logger.js';
import { buildHomeView } from '../views/home.view.js';

export function registerAppHomeHandler(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.event('app_home_opened', async ({ event, body, client }) => {
    try {
      const teamId = assertAllowedWorkspace(body.team_id, options.allowedTeamId);
      const userId = assertVerifiedSlackUser(event.user);

      if (event.tab !== 'home') return;

      const state = await getHomeState(teamId, userId);
      await client.views.publish({
        user_id: userId,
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
        }),
      });
    } catch (err) {
      options.logger.error('Failed to handle app_home_opened', { err });
    }
  });
}
