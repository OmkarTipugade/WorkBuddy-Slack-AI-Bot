import 'dotenv/config';
import { loadEnv } from './config/env.js';
import { createLogger } from './shared/logger.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, 'workbuddy-worker');

function start(): void {
  logger.info('Background worker started', { env: env.NODE_ENV });

  const heartbeat = setInterval(() => {
    logger.debug('Worker heartbeat');
  }, 30_000);

  const shutdown = (signal: string): void => {
    logger.info('Shutting down background worker', { signal });
    clearInterval(heartbeat);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
