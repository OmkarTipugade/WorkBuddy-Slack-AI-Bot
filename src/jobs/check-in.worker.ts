import { db } from '../database/prisma.js';
import {
  buildDeterministicCheckInText,
  claimDailyCheckIn,
  markCheckInSent,
  markCheckInSkipped,
  type CheckInKind,
} from '../modules/check-ins/check-in.service.js';
import type { Logger } from '../shared/logger.js';
import { evaluateProactiveNotificationPolicy } from '../shared/notification-policy.js';
import { getLocalDateString } from '../shared/time.js';
import { buildCheckInBlocks } from '../slack/blocks/check-in.blocks.js';
import {
  deliverSlackMessageOnce,
  type SlackPostMessageClient,
} from '../slack/delivery.service.js';

function getLocalHourMinute(instant: Date, timeZone: string): { hour: number; minute: number; dayOfWeek: number } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(instant);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const dayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const hourRaw = Number(map['hour'] ?? 0);
  return {
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: Number(map['minute'] ?? 0),
    dayOfWeek: dayMap[map['weekday'] ?? 'Mon'] ?? 1,
  };
}

function parseHHMM(value: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!m) return null;
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function isWithinCheckInWindow(
  nowMinutes: number,
  targetHHMM: string,
  windowMinutes = 30,
): boolean {
  const target = parseHHMM(targetHHMM);
  if (!target) return false;
  const targetMinutes = target.hour * 60 + target.minute;
  return nowMinutes >= targetMinutes && nowMinutes < targetMinutes + windowMinutes;
}

/**
 * Evaluates opted-in users and delivers at most one morning or evening check-in
 * per (userId, kind, localDate). Respects quiet mode, working days, and expiry.
 */
export async function runCheckInCycle(
  slackClient: SlackPostMessageClient,
  logger: Logger,
  now: Date = new Date(),
): Promise<{ sent: number; skipped: number }> {
  const prefs = await db.orm.public.UserPreference.all();
  let sent = 0;
  let skipped = 0;

  for (const pref of prefs) {
    if (!pref.morningEnabled && !pref.eveningEnabled) continue;

    const user = await db.orm.public.User.where({ id: pref.userId }).first();
    if (!user) continue;

    const decision = evaluateProactiveNotificationPolicy(
      {
        deletedAt: user.deletedAt,
        dmChannelId: user.dmChannelId,
        notificationsPaused: pref.notificationsPaused,
        pausedUntil: pref.pausedUntil,
      },
      now,
    );

    if (!decision.allowed) {
      skipped += 1;
      continue;
    }

    const { hour, minute, dayOfWeek } = getLocalHourMinute(now, pref.timezone);
    if (!pref.workingDays.includes(dayOfWeek)) continue;

    const nowMinutes = hour * 60 + minute;
    const localDate = getLocalDateString(now, pref.timezone);
    const customTimes = (pref.checkInTimes as { morning?: string; evening?: string } | null) ?? {};
    const candidates: Array<{ kind: CheckInKind; enabled: boolean; time: string }> = [
      { kind: 'MORNING', enabled: pref.morningEnabled, time: customTimes.morning ?? pref.workStart },
      { kind: 'EVENING', enabled: pref.eveningEnabled, time: customTimes.evening ?? pref.workEnd },
    ];

    for (const c of candidates) {
      if (!c.enabled) continue;
      if (!isWithinCheckInWindow(nowMinutes, c.time)) continue;

      const claim = await claimDailyCheckIn({ userId: user.id, kind: c.kind, localDate });
      if (!claim.created) continue;

      const activeTasks = await db.orm.public.Task.where({ userId: user.id })
        .where((t) => t.status.in(['OPEN', 'IN_PROGRESS']))
        .select('id')
        .all();

      const text = buildDeterministicCheckInText({
        kind: c.kind,
        preferredName: user.preferredName,
        pendingCount: activeTasks.length,
      });

      const outcome = await deliverSlackMessageOnce({
        userId: user.id,
        deliveryKey: `checkin:${user.id}:${c.kind}:${localDate}`,
        channelId: user.dmChannelId!,
        text,
        blocks: buildCheckInBlocks({ kind: c.kind, text }),
        slackClient,
        logger,
      });

      if (outcome.status === 'SENT') {
        await markCheckInSent(claim.checkIn.id);
        sent += 1;
      } else {
        await markCheckInSkipped(claim.checkIn.id);
        skipped += 1;
      }
    }
  }

  return { sent, skipped };
}
