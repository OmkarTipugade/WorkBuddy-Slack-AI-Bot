export interface NotificationSubject {
  deletedAt: Date | null;
  dmChannelId: string | null;
  notificationsPaused: boolean;
  pausedUntil: Date | null;
}

export type NotificationDecision =
  | { allowed: true }
  | {
      allowed: false;
      reason: 'USER_DELETED' | 'NO_DM_CHANNEL' | 'QUIET_MODE' | 'PAUSED_UNTIL';
    };

/**
 * Shared notification policy enforced immediately before sending any proactive
 * message (reminders, check-ins, etc.). Direct replies to employee messages
 * bypass quiet mode.
 */
export function evaluateProactiveNotificationPolicy(
  subject: NotificationSubject,
  now: Date = new Date(),
): NotificationDecision {
  if (subject.deletedAt !== null) {
    return { allowed: false, reason: 'USER_DELETED' };
  }
  if (!subject.dmChannelId) {
    return { allowed: false, reason: 'NO_DM_CHANNEL' };
  }
  if (subject.notificationsPaused) {
    return { allowed: false, reason: 'QUIET_MODE' };
  }
  if (subject.pausedUntil && subject.pausedUntil > now) {
    return { allowed: false, reason: 'PAUSED_UNTIL' };
  }
  return { allowed: true };
}
