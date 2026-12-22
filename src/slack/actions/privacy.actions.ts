import type { App } from '@slack/bolt';
import { deleteUserData, exportUserData } from '../../modules/privacy/privacy.service.js';
import { getUserWithWorkspace } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
} from '../../shared/authorization.js';
import type { Logger } from '../../shared/logger.js';
import {
  ACTION_EXPORT_DATA,
  ACTION_OPEN_PRIVACY,
  buildPrivacyModal,
  CALLBACK_DELETE_DATA_SUBMIT,
} from '../views/privacy.modal.js';

export function registerPrivacyHandlers(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.action(ACTION_OPEN_PRIVACY, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string }; trigger_id?: string };
      assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      assertVerifiedSlackUser(b.user.id);
      if (!b.trigger_id) return;

      await client.views.open({
        trigger_id: b.trigger_id,
        view: buildPrivacyModal(),
      });
    } catch (err) {
      options.logger.error('Failed to open privacy modal', { err });
    }
  });

  app.action(ACTION_EXPORT_DATA, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { workspace, user } = await getUserWithWorkspace(slackTeamId, slackUserId);

      const snapshot = await exportUserData({
        workspaceId: workspace.id,
        userId: user.id,
        slackTeamId,
        slackUserId,
      });

      const targetChannel = user.dmChannelId ?? slackUserId;
      const preview = JSON.stringify(snapshot, null, 2).slice(0, 3500);
      await client.chat.postMessage({
        channel: targetChannel,
        text: `*Your private WorkBuddy data export* (${snapshot.exportedAt}):\n\`\`\`${preview}\`\`\``,
      });
    } catch (err) {
      options.logger.error('Failed to export user data', { err });
    }
  });

  app.view(CALLBACK_DELETE_DATA_SUBMIT, async ({ ack, body, view, client }) => {
    const selected =
      view.state.values['confirm_delete_block']?.['confirm_delete']?.selected_options ?? [];
    const confirmed = selected.some((o) => o.value === 'confirmed');
    if (!confirmed) {
      await ack({
        response_action: 'errors',
        errors: {
          confirm_delete_block: 'Please check the confirmation box to delete your data.',
        },
      });
      return;
    }

    try {
      const slackTeamId = assertAllowedWorkspace(body.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(body.user.id);
      const { workspace, user } = await getUserWithWorkspace(slackTeamId, slackUserId);
      const dmChannel = user.dmChannelId ?? slackUserId;

      await deleteUserData({
        workspaceId: workspace.id,
        userId: user.id,
        slackTeamId,
        slackUserId,
      });

      await ack();
      await client.chat.postMessage({
        channel: dmChannel,
        text: 'Your WorkBuddy application data has been deleted and all proactive notifications & AI consent have been disabled.',
      });
    } catch (err) {
      options.logger.error('Failed to delete user data', { err });
      await ack({
        response_action: 'errors',
        errors: {
          confirm_delete_block: 'Could not complete deletion right now. Please try again.',
        },
      });
    }
  });
}
