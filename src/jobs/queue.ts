import { PgBoss } from 'pg-boss';
import type { Logger } from '../shared/logger.js';

export const QUEUE_DM_REPLY = 'slack.dm.reply';

export interface DmReplyJobPayload {
  workspaceId: string;
  userId: string;
  slackTeamId: string;
  slackUserId: string;
  channelId: string;
  messageTs: string;
  text: string;
  deliveryKey: string;
}

export async function createQueue(connectionString: string, logger: Logger): Promise<PgBoss> {
  const boss = new PgBoss({ connectionString });
  boss.on('error', (err) => {
    logger.error('pg-boss error', { err });
  });
  await boss.start();
  await boss.createQueue(QUEUE_DM_REPLY);
  return boss;
}
