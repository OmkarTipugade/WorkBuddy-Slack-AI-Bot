import { db } from '../database/prisma.js';
import type { Logger } from '../shared/logger.js';

export interface CleanupReport {
  expiredMessages: number;
  expiredEvents: number;
  expiredActions: number;
  expiredMemories: number;
}

/**
 * Purges expired operational and user-context records to honor retention limits.
 */
export async function runCleanupCycle(
  logger: Logger,
  now: Date = new Date(),
): Promise<CleanupReport> {
  const [msgRes, eventRes, actionRes, memoryRes] = await Promise.all([
    db.orm.public.ConversationMessage.where((m) => m.expiresAt.lte(now)).deleteAndCount(),
    db.orm.public.ProcessedEvent.where((e) => e.expiresAt.lte(now)).deleteAndCount(),
    db.orm.public.PendingAction.where((a) => a.expiresAt.lte(now))
      .where((a) => a.status.eq('PENDING'))
      .deleteAndCount(),
    db.orm.public.Memory.where((m) => m.expiresAt.lte(now)).deleteAndCount(),
  ]);

  const report: CleanupReport = {
    expiredMessages: msgRes,
    expiredEvents: eventRes,
    expiredActions: actionRes,
    expiredMemories: memoryRes,
  };

  const total =
    report.expiredMessages +
    report.expiredEvents +
    report.expiredActions +
    report.expiredMemories;
  if (total > 0) {
    logger.info('Completed retention cleanup cycle', { ...report });
  }

  return report;
}
