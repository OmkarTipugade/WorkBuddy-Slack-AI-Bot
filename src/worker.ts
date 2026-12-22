import 'dotenv/config';
import { WebClient } from '@slack/web-api';
import { loadEnv } from './config/env.js';
import {
  dispatchPendingOutboxJobs,
  recoverStaleOutboxJobs,
  registerDmReplyWorker,
} from './jobs/outbox.dispatcher.js';
import { createQueue } from './jobs/queue.js';
import { createLogger } from './shared/logger.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, 'workbuddy-worker');

async function start(): Promise<void> {
  logger.info('Background worker starting', { env: env.NODE_ENV });

  const boss = await createQueue(env.DATABASE_URL, logger);

  if (env.SLACK_BOT_TOKEN) {
    const slackClient = new WebClient(env.SLACK_BOT_TOKEN);
    await registerDmReplyWorker(boss, slackClient, logger);
    logger.info('Registered Slack DM reply worker');
  } else {
    logger.warn('SLACK_BOT_TOKEN not set; DM reply worker not registered');
  }

  let polling = false;
  const pollTimer = setInterval(() => {
    if (polling) return;
    polling = true;
    void (async () => {
      try {
        await recoverStaleOutboxJobs(logger);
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

  const heartbeat = setInterval(() => {
    logger.debug('Worker heartbeat');
  }, 30_000);

  const shutdown = (signal: string): void => {
    logger.info('Shutting down background worker', { signal });
    clearInterval(pollTimer);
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
