import 'dotenv/config';
import { WebClient } from '@slack/web-api';
import { JarvisLabsProvider } from './ai/jarvislabs.provider.js';
import { loadEnv } from './config/env.js';
import { runCheckInCycle } from './jobs/check-in.worker.js';
import { runCleanupCycle } from './jobs/cleanup.worker.js';
import { registerConversationWorker } from './jobs/conversation.worker.js';
import { dispatchPendingOutboxJobs } from './jobs/outbox.dispatcher.js';
import { createQueue } from './jobs/queue.js';
import { runReconciliationCycle } from './jobs/reconciliation.worker.js';
import { registerReminderWorker } from './jobs/reminder.worker.js';
import { createLogger } from './shared/logger.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, 'workbuddy-worker');

async function start(): Promise<void> {
  logger.info('Background worker starting', { env: env.NODE_ENV });

  const boss = await createQueue(env.DATABASE_URL, logger);

  const aiProvider =
    env.AI_API_KEY && env.AI_BASE_URL && env.AI_MODEL
      ? new JarvisLabsProvider({
          apiKey: env.AI_API_KEY,
          baseUrl: env.AI_BASE_URL,
          model: env.AI_MODEL,
          timeoutMs: env.AI_TIMEOUT_MS,
        })
      : null;

  let checkInTimer: NodeJS.Timeout | undefined;
  if (env.SLACK_BOT_TOKEN) {
    const slackClient = new WebClient(env.SLACK_BOT_TOKEN);
    await registerConversationWorker(boss, { aiProvider, slackClient, logger });
    await registerReminderWorker(boss, slackClient, logger);
    logger.info('Registered Slack conversation and reminder workers', {
      aiConfigured: aiProvider !== null,
    });

    let checkingIn = false;
    checkInTimer = setInterval(() => {
      if (checkingIn) return;
      checkingIn = true;
      void (async () => {
        try {
          const result = await runCheckInCycle(slackClient, logger);
          if (result.sent > 0) {
            logger.info('Sent check-ins', result);
          }
        } catch (err) {
          logger.error('Check-in cycle failed', { err });
        } finally {
          checkingIn = false;
        }
      })();
    }, 60_000);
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
        await runCleanupCycle(logger);
      } catch (err) {
        logger.error('Reconciliation/cleanup cycle failed', { err });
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
    if (checkInTimer) clearInterval(checkInTimer);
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
