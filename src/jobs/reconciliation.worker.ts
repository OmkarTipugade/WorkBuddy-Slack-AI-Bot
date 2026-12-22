import { db } from '../database/prisma.js';
import type { Logger } from '../shared/logger.js';
import { recoverStaleOutboxJobs } from './outbox.dispatcher.js';

const MISSED_GRACE_MS = 60 * 60 * 1000; // 1 hour

/**
 * Recovers stale outbox claims and marks overdue reminders that missed their
 * grace window as FAILED so they appear clearly rather than firing hours late.
 */
export async function runReconciliationCycle(logger: Logger): Promise<{
  recoveredOutbox: number;
  expiredReminders: number;
}> {
  const recoveredOutbox = await recoverStaleOutboxJobs(logger);

  const cutoff = new Date(Date.now() - MISSED_GRACE_MS);
  const overdue = await db.orm.public.Reminder.where((r) => r.status.eq('PENDING'))
    .where((r) => r.dueAt.lt(cutoff))
    .limit(50)
    .all();

  let expiredReminders = 0;
  for (const reminder of overdue) {
    const updated = await db.orm.public.Reminder.where({
      id: reminder.id,
      status: 'PENDING',
      revision: reminder.revision,
    }).updateFirst({ status: 'FAILED' });
    if (updated) {
      expiredReminders += 1;
      logger.warn('Marked overdue reminder outside grace window as FAILED', {
        reminderId: reminder.id,
        dueAt: reminder.dueAt.toISOString(),
      });
    }
  }

  return { recoveredOutbox, expiredReminders };
}
