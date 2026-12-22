import 'dotenv/config';
import http from 'node:http';
import { loadEnv } from './config/env.js';
import { createLogger } from './shared/logger.js';
import { createSlackApp } from './slack/app.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, 'workbuddy-api');

async function start(): Promise<void> {
  if (env.SLACK_BOT_TOKEN && env.SLACK_SIGNING_SECRET) {
    const { app } = createSlackApp({
      botToken: env.SLACK_BOT_TOKEN,
      signingSecret: env.SLACK_SIGNING_SECRET,
      allowedTeamId: env.SLACK_ALLOWED_TEAM_ID,
      logger,
    });

    await app.start(env.PORT);
    logger.info('WorkBuddy Slack API server listening', { port: env.PORT, env: env.NODE_ENV });

    const shutdown = (signal: string): void => {
      logger.info('Shutting down Slack API server', { signal });
      void app.stop().finally(() => process.exit(0));
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    return;
  }

  logger.warn('Slack credentials not configured; starting health-only HTTP server');
  const server = http.createServer((req, res) => {
    if (req.url === '/healthz' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'workbuddy-api' }));
      return;
    }
    if (req.url === '/readyz' && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ready', service: 'workbuddy-api', slack: 'unconfigured' }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  server.listen(env.PORT, () => {
    logger.info('Health-only API server listening', { port: env.PORT, env: env.NODE_ENV });
  });

  const shutdown = (signal: string): void => {
    logger.info('Shutting down API server', { signal });
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  logger.error('Fatal API startup error', { err });
  process.exit(1);
});
