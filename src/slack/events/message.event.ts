import type { App } from '@slack/bolt';
import { db } from '../../database/prisma.js';
import { QUEUE_DM_REPLY, type DmReplyJobPayload } from '../../jobs/queue.js';
import { ensureWorkspace, upsertUser } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
  isBotOrUnsupportedMessage,
} from '../../shared/authorization.js';
import type { Logger } from '../../shared/logger.js';

const EVENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

export function registerMessageHandler(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.event('message', async ({ event, body }) => {
    try {
      const raw = event as {
        user?: string;
        channel?: string;
        channel_type?: string;
        text?: string;
        ts?: string;
        bot_id?: string;
        subtype?: string;
      };

      if (isBotOrUnsupportedMessage(raw)) return;
      if (raw.channel_type !== 'im') return;

      const teamId = assertAllowedWorkspace(body.team_id, options.allowedTeamId);
      const slackUserId = assertVerifiedSlackUser(raw.user);
      const channelId = raw.channel;
      const messageTs = raw.ts;
      const text = (raw.text ?? '').trim();

      if (!channelId || !messageTs || !text) return;

      const eventKey = `msg:${channelId}:${messageTs}`;
      const expiresAt = new Date(Date.now() + EVENT_RETENTION_MS);

      await db.transaction(async (tx) => {
        const workspace = await ensureWorkspace(teamId, tx);

        const existingEvent = await tx.orm.public.ProcessedEvent.where({
          workspaceId: workspace.id,
          eventKey,
        }).first();

        if (existingEvent) {
          options.logger.info('Ignoring duplicate Slack message event', { eventKey });
          return;
        }

        const user = await upsertUser(
          {
            workspaceId: workspace.id,
            slackUserId,
            dmChannelId: channelId,
          },
          tx,
        );

        await tx.orm.public.ProcessedEvent.create({
          workspaceId: workspace.id,
          eventKey,
          status: 'RECEIVED',
          expiresAt,
        });

        const deliveryKey = `dm-reply:${workspace.id}:${channelId}:${messageTs}`;
        const payload: DmReplyJobPayload = {
          workspaceId: workspace.id,
          userId: user.id,
          slackTeamId: teamId,
          slackUserId,
          channelId,
          messageTs,
          text,
          deliveryKey,
        };

        await tx.orm.public.OutboxJob.create({
          workspaceId: workspace.id,
          userId: user.id,
          jobType: QUEUE_DM_REPLY,
          payload: { ...payload },
          dedupeKey: deliveryKey,
          status: 'PENDING',
        });

        options.logger.info('Queued DM reply outbox job', { deliveryKey, channelId, messageTs });
      });
    } catch (err) {
      options.logger.error('Failed to process inbound DM event', { err });
    }
  });
}
