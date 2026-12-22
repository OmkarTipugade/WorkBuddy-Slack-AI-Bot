import 'dotenv/config';
import { WebClient } from '@slack/web-api';
import { loadEnv } from './config/env.js';
import {
  dispatchPendingOutboxJobs,
  registerDmReplyWorker,
} from './jobs/outbox.dispatcher.js';
import { createQueue } from './jobs/queue.js';
import { runReconciliationCycle } from './jobs/reconciliation.worker.js';
import { registerReminderWorker } from './jobs/reminder.worker.js';
import { createLogger } from './shared/logger.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, 'workbuddy-worker');

async function start(): Promise<void> {
  logger.info('Background worker starting', { env: env.NODE_ENV });

  const boss = await createQueue(env.DATABASE_URL, logger);

  if (env.SLACK_BOT_TOKEN) {
    const slackClient = new WebClient(env.SLACK_BOT_TOKEN);
    await registerDmReplyWorker(boss, slackClient, logger);
    await registerReminderWorker(boss, slackClient, logger);
    logger.info('Registered Slack DM reply and reminder workers');
  } else {
    logger.warn('SLACK_BOT_TOKEN not set; Slack delivery workers not registered');
  }

  let polling = false;
  const pollTimer = setInterval(() => {
    if (polling) return;
    polling = true;
    void (async () => {
      try {
        const count = await dispatchPendingOutboxJobs(boss, logger);
        if (count > 0) {
          logger.info('Dispatched outbox jobs', { count });
        }
      } catch (err) {
        logger.error('Outbox poll cycle failed', { err });
      } finally {
        polling = false;
      }
    })();
  }, 2_000);

  let reconciling = false;
  const reconcileTimer = setInterval(() => {
    if (reconciling) return;
    reconciling = true;
    void (async () => {
      try {
        await runReconciliationCycle(logger);
      } catch (err) {
        logger.error('Reconciliation cycle failed', { err });
      } finally {
        reconciling = false;
      }
    })();
  }, 30_000);

  const heartbeat = setInterval(() => {
    logger.debug('Worker heartbeat');
  }, 30_000);

  const shutdown = (signal: string): void => {
    logger.info('Shutting down background worker', { signal });
    clearInterval(pollTimer);
    clearInterval(reconcileTimer);
    clearInterval(heartbeat);
    void boss.stop().finally(() => process.exit(0));
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Fatal worker startup error', { err });
  process.exit(1);
});
