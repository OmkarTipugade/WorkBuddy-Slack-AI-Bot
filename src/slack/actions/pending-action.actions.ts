import type { App } from '@slack/bolt';
import { db } from '../../database/prisma.js';
import { recordAchievement } from '../../modules/achievements/achievement.service.js';
import { saveApprovedMemory } from '../../modules/memories/memory.service.js';
import { claimPendingProposal } from '../../modules/pending-actions/pending-action.service.js';
import { createReminder } from '../../modules/reminders/reminder.service.js';
import { completeTask, createTask } from '../../modules/tasks/task.service.js';
import { getUserWithWorkspace } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
} from '../../shared/authorization.js';
import { AppError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import {
  ACTION_CONFIRM_PENDING,
  ACTION_REJECT_PENDING,
} from '../blocks/conversation.blocks.js';

export function registerPendingActionHandlers(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.action(ACTION_REJECT_PENDING, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as {
        team?: { id?: string } | null;
        user: { id: string };
        channel?: { id?: string };
      };
      const act = action as { value?: string };
      if (!act.value) return;

      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { user } = await getUserWithWorkspace(slackTeamId, slackUserId);

      await claimPendingProposal(user.id, act.value, 'REJECTED');
      if (b.channel?.id) {
        await client.chat.postMessage({
          channel: b.channel.id,
          text: 'Got it — cancelled, no changes were made.',
        });
      }
    } catch (err) {
      options.logger.error('Failed to reject pending action', { err });
    }
  });

  app.action(ACTION_CONFIRM_PENDING, async ({ ack, body, action, client }) => {
    await ack();
    const b = body as {
      team?: { id?: string } | null;
      user: { id: string };
      channel?: { id?: string };
    };
    const act = action as { value?: string };
    if (!act.value) return;

    try {
      const slackTeamId = assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(b.user.id);
      const { workspace, user } = await getUserWithWorkspace(slackTeamId, slackUserId);
      const actor = {
        workspaceId: workspace.id,
        userId: user.id,
        slackTeamId,
        slackUserId,
      };

      const proposal = await claimPendingProposal(user.id, act.value, 'CONFIRMED');
      const payload = proposal.payload as Record<string, unknown>;
      let resultMessage = 'Confirmed and saved.';

      if (proposal.type === 'CREATE_TASK') {
        const task = await createTask(actor, {
          title: String(payload['title'] ?? ''),
          description: (payload['description'] as string | null) ?? null,
          priority: (payload['priority'] as 'LOW' | 'MEDIUM' | 'HIGH') ?? 'MEDIUM',
          dueAt: (payload['dueDate'] as string | null) ?? null,
        });
        resultMessage = `Task saved: *${task.title}* (${task.priority}). View it on your *Home* tab.`;
      } else if (proposal.type === 'COMPLETE_TASK') {
        const task = await completeTask(actor, String(payload['taskId'] ?? ''));
        await recordAchievement(actor, {
          title: `Completed: ${task.title}`,
          taskId: task.id,
        });
        resultMessage = `Marked complete: ~${task.title}~. Nice work! Recorded privately in your wins.`;
      } else if (proposal.type === 'RECORD_ACHIEVEMENT') {
        const { achievement } = await recordAchievement(actor, {
          title: String(payload['title'] ?? ''),
          description: (payload['description'] as string | null) ?? null,
        });
        resultMessage = `Recorded private win: *${achievement.title}*.`;
      } else if (proposal.type === 'SAVE_MEMORY') {
        const memory = await saveApprovedMemory(actor, String(payload['content'] ?? ''));
        resultMessage = `Saved to your approved memories: "${memory.content}". Manage it anytime on your *Home* tab.`;
      } else if (proposal.type === 'CREATE_REMINDER') {
        const reminder = await createReminder(actor, {
          title: String(payload['title'] ?? ''),
          localDate: String(payload['localDate'] ?? ''),
          localTime: String(payload['localTime'] ?? ''),
          timezone: String(payload['timezone'] ?? 'UTC'),
        });
        resultMessage = `Reminder scheduled: *${reminder.title}* (${String(payload['localDate'])} ${String(payload['localTime'])} ${reminder.timezone}).`;
      } else if (proposal.type === 'PAUSE_NOTIFICATIONS') {
        const mins = Number(payload['minutes'] ?? 60);
        const pausedUntil = new Date(Date.now() + mins * 60_000);
        await db.orm.public.UserPreference.where({ userId: user.id }).updateFirst({
          pausedUntil,
        });
        resultMessage = `Quiet mode paused proactive notifications for ${mins} minutes.`;
      }

      if (b.channel?.id) {
        await client.chat.postMessage({
          channel: b.channel.id,
          text: resultMessage,
        });
      }
    } catch (err) {
      options.logger.error('Failed to confirm pending action', { err });
      if (b.channel?.id) {
        const msg =
          err instanceof AppError
            ? err.message
            : 'Could not complete that action. No changes were confirmed.';
        await client.chat.postMessage({
          channel: b.channel.id,
          text: msg,
        });
      }
    }
  });
}
