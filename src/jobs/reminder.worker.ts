import type { PgBoss } from 'pg-boss';
import type { KnownBlock } from '@slack/types';
import { db } from '../database/prisma.js';
import {
  reminderJobPayloadSchema,
  type ReminderJobPayload,
} from '../modules/reminders/reminder.schema.js';
import { QUEUE_REMINDER_DELIVER } from '../modules/reminders/reminder.service.js';
import type { Logger } from '../shared/logger.js';
import { evaluateProactiveNotificationPolicy } from '../shared/notification-policy.js';
import { formatLocalDateTime } from '../shared/time.js';
import {
  deliverSlackMessageOnce,
  type SlackPostMessageClient,
} from '../slack/delivery.service.js';

export const ACTION_REMINDER_DONE = 'reminder_done';
export const ACTION_REMINDER_SNOOZE_15 = 'reminder_snooze_15';
export const ACTION_REMINDER_CANCEL = 'reminder_cancel';

export function buildReminderDmBlocks(params: {
  reminderId: string;
  title: string;
  dueAt: Date;
  timezone: string;
}): KnownBlock[] {
  const localWhen = formatLocalDateTime(params.dueAt, params.timezone);
  return [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `⏰ *Reminder:* ${params.title}\n_Scheduled for ${localWhen} (${params.timezone})_`,
      },
    },
    {
      type: 'actions',
      block_id: `reminder_actions_${params.reminderId}`,
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Done' },
          style: 'primary',
          action_id: ACTION_REMINDER_DONE,
          value: params.reminderId,
        },
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Snooze 15m' },
          action_id: ACTION_REMINDER_SNOOZE_15,
          value: params.reminderId,
        },
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Cancel' },
          style: 'danger',
          action_id: ACTION_REMINDER_CANCEL,
          value: params.reminderId,
        },
      ],
    },
  ];
}

export async function processReminderJob(
  rawPayload: unknown,
  slackClient: SlackPostMessageClient,
  logger: Logger,
): Promise<'SENT' | 'SKIPPED' | 'UNKNOWN' | 'RETRYABLE_FAILURE'> {
  const parsed = reminderJobPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    logger.warn('Dropping invalid reminder job payload', { issues: parsed.error.issues });
    return 'SKIPPED';
  }
  const job = parsed.data;

  const reminder = await db.orm.public.Reminder.where({
    id: job.reminderId,
    userId: job.userId,
  }).first();

  if (!reminder) {
    logger.info('Reminder no longer exists; skipping delivery', { reminderId: job.reminderId });
    return 'SKIPPED';
  }

  // Stale revision or cancelled/already-sent guard.
  if (reminder.status !== 'PENDING' && reminder.status !== 'PROCESSING') {
    logger.info('Reminder is no longer active; skipping delivery', {
      reminderId: reminder.id,
      status: reminder.status,
    });
    return 'SKIPPED';
  }
  if (reminder.revision !== job.revision) {
    logger.info('Ignoring stale reminder job revision', {
      reminderId: reminder.id,
      jobRevision: job.revision,
      currentRevision: reminder.revision,
    });
    return 'SKIPPED';
  }

  const user = await db.orm.public.User.where({ id: job.userId }).first();
  if (!user) {
    return 'SKIPPED';
  }
  const pref = await db.orm.public.UserPreference.where({ userId: user.id }).first();

  const decision = evaluateProactiveNotificationPolicy({
    deletedAt: user.deletedAt,
    dmChannelId: user.dmChannelId,
    notificationsPaused: pref?.notificationsPaused ?? false,
    pausedUntil: pref?.pausedUntil ?? null,
  });

  if (!decision.allowed) {
    logger.info('Proactive reminder suppressed by notification policy', {
      reminderId: reminder.id,
      reason: decision.reason,
    });
    return 'SKIPPED';
  }

  const outcome = await deliverSlackMessageOnce({
    userId: user.id,
    deliveryKey: job.deliveryKey,
    channelId: user.dmChannelId!,
    text: `Reminder: ${reminder.title}`,
    blocks: buildReminderDmBlocks({
      reminderId: reminder.id,
      title: reminder.title,
      dueAt: reminder.dueAt,
      timezone: reminder.timezone,
    }),
    slackClient,
    logger,
  });

  if (outcome.status === 'SENT') {
    await db.orm.public.Reminder.where({
      id: reminder.id,
      revision: job.revision,
    }).updateFirst({ status: 'SENT' });
    return 'SENT';
  }

  if (outcome.status === 'UNKNOWN') {
    await db.orm.public.Reminder.where({
      id: reminder.id,
      revision: job.revision,
    }).updateFirst({ status: 'DELIVERY_UNKNOWN' });
    return 'UNKNOWN';
  }

  if (outcome.status === 'RETRYABLE_FAILURE') {
    return 'RETRYABLE_FAILURE';
  }

  return 'SKIPPED';
}

export async function registerReminderWorker(
  boss: PgBoss,
  slackClient: SlackPostMessageClient,
  logger: Logger,
): Promise<void> {
  await boss.work<ReminderJobPayload>(QUEUE_REMINDER_DELIVER, async (jobs) => {
    for (const job of jobs) {
      await processReminderJob(job.data, slackClient, logger);
    }
  });
}
