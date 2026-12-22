import type { App } from '@slack/bolt';
import { deleteMemory } from '../../modules/memories/memory.service.js';
import { getHomeState } from '../../modules/onboarding/onboarding.service.js';
import { getUserWithWorkspace } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
} from '../../shared/authorization.js';
import type { Logger } from '../../shared/logger.js';
import { ACTION_DELETE_MEMORY } from '../blocks/memory.blocks.js';
import { buildHomeView } from '../views/home.view.js';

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
        }),
      });
    } catch (err) {
      options.logger.error('Failed to delete memory', { err });
    }
  });
}
