import type { App } from '@slack/bolt';
import { assertAllowedWorkspace, assertVerifiedSlackUser } from '../../shared/authorization.js';
import type { Logger } from '../../shared/logger.js';
import { publishHomeView } from '../actions/preferences.actions.js';

export function registerAppHomeHandler(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.event('app_home_opened', async ({ event, body, client }) => {
    try {
      const teamId = assertAllowedWorkspace(body.team_id, options.allowedTeamId);
      const userId = assertVerifiedSlackUser(event.user);

      if (event.tab !== 'home') return;

      await publishHomeView(client, teamId, userId);
    } catch (err) {
      options.logger.error('Failed to handle app_home_opened', { err });
    }
  });
}
