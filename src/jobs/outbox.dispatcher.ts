import type { PgBoss } from 'pg-boss';
import { db } from '../database/prisma.js';
import type { Logger } from '../shared/logger.js';
import { QUEUE_DM_REPLY, type DmReplyJobPayload } from './queue.js';

const LEASE_DURATION_MS = 30_000;
const MAX_ATTEMPTS = 5;

export async function dispatchPendingOutboxJobs(
  boss: PgBoss,
  logger: Logger,
  batchSize = 20,
): Promise<number> {
  const now = new Date();

  const pending = await db.orm.public.OutboxJob.where((j) => j.status.eq('PENDING'))
    .where((j) => j.availableAt.lte(now))
    .orderBy((j) => j.availableAt.asc())
    .limit(batchSize)
    .all();

  let dispatched = 0;

  for (const job of pending) {
    if (job.attempts >= MAX_ATTEMPTS) {
      await db.orm.public.OutboxJob.where({ id: job.id }).updateFirst({ status: 'FAILED' });
      logger.warn('Outbox job exceeded max attempts', { jobId: job.id, dedupeKey: job.dedupeKey });
      continue;
    }

    const leaseUntil = new Date(Date.now() + LEASE_DURATION_MS);
    const claimed = await db.orm.public.OutboxJob.where({ id: job.id, status: 'PENDING' }).updateFirst({
      status: 'PROCESSING',
      leaseUntil,
      attempts: job.attempts + 1,
    });

    if (!claimed) continue;

    try {
      await boss.send(job.jobType, job.payload as object, {
        singletonKey: job.dedupeKey,
      });

      await db.orm.public.OutboxJob.where({ id: job.id }).updateFirst({
        status: 'DISPATCHED',
        leaseUntil: null,
      });
      dispatched += 1;
    } catch (err) {
      logger.error('Failed to dispatch outbox job', {
        jobId: job.id,
        dedupeKey: job.dedupeKey,
        err,
      });
      await db.orm.public.OutboxJob.where({ id: job.id }).updateFirst({
        status: 'PENDING',
        leaseUntil: null,
        availableAt: new Date(Date.now() + 5_000 * Math.min(job.attempts + 1, 6)),
      });
    }
  }

  return dispatched;
}

export async function recoverStaleOutboxJobs(logger: Logger): Promise<number> {
  const now = new Date();
  const stale = await db.orm.public.OutboxJob.where((j) => j.status.eq('PROCESSING'))
    .where((j) => j.leaseUntil.lt(now))
    .all();

  let recovered = 0;
  for (const job of stale) {
    const nextStatus = job.attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING';
    await db.orm.public.OutboxJob.where({ id: job.id, status: 'PROCESSING' }).updateFirst({
      status: nextStatus,
      leaseUntil: null,
    });
    recovered += 1;
  }

  if (recovered > 0) {
    logger.warn('Recovered stale outbox jobs', { count: recovered });
  }
  return recovered;
}

export async function registerDmReplyWorker(
  boss: PgBoss,
  slackClient: { chat: { postMessage: (args: { channel: string; text: string }) => Promise<{ ts?: string | undefined }> } },
  logger: Logger,
): Promise<void> {
  await boss.work<DmReplyJobPayload>(QUEUE_DM_REPLY, async (jobs) => {
    for (const job of jobs) {
      const data = job.data;
      const existing = await db.orm.public.NotificationDelivery.where({
        deliveryKey: data.deliveryKey,
      }).first();

      if (existing && (existing.status === 'SENT' || existing.status === 'SENDING' || existing.status === 'UNKNOWN')) {
        logger.info('Skipping duplicate DM reply delivery', { deliveryKey: data.deliveryKey, status: existing.status });
        continue;
      }

      if (!existing) {
        try {
          await db.orm.public.NotificationDelivery.create({
            userId: data.userId,
            deliveryKey: data.deliveryKey,
            status: 'SENDING',
            attempts: 1,
          });
        } catch {
          logger.info('Delivery key already claimed concurrently', { deliveryKey: data.deliveryKey });
          continue;
        }
      } else {
        await db.orm.public.NotificationDelivery.where({ deliveryKey: data.deliveryKey }).updateFirst({
          status: 'SENDING',
          attempts: existing.attempts + 1,
        });
      }

      try {
        const result = await slackClient.chat.postMessage({
          channel: data.channelId,
          text: `Hey! I got your message: "${data.text.slice(0, 200)}"\n\nI'm WorkBuddy (AI replies & task management will be enabled in upcoming phases). Open my *Home* tab anytime to manage your setup and privacy preferences.`,
        });

        await db.orm.public.NotificationDelivery.where({ deliveryKey: data.deliveryKey }).updateFirst({
          status: 'SENT',
          slackMessageTs: result.ts ?? null,
        });
      } catch (err) {
        logger.error('Slack postMessage failed for DM reply', { deliveryKey: data.deliveryKey, err });
        await db.orm.public.NotificationDelivery.where({ deliveryKey: data.deliveryKey }).updateFirst({
          status: 'UNKNOWN',
          lastErrorCode: err instanceof Error ? err.name : 'UNKNOWN_ERROR',
        });
      }
    }
  });
}
