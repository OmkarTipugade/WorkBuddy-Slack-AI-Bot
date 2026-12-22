import { db } from '../../database/prisma.js';

export type CheckInKind = 'MORNING' | 'EVENING';

/**
 * Ensures at most one CheckIn row exists per (userId, kind, localDate).
 * Returns { checkIn, created: true } if this caller won the claim.
 */
export async function claimDailyCheckIn(params: {
  userId: string;
  kind: CheckInKind;
  localDate: string;
}) {
  const existing = await db.orm.public.CheckIn.where({
    userId: params.userId,
    kind: params.kind,
    localDate: params.localDate,
  }).first();

  if (existing) {
    return { checkIn: existing, created: false };
  }

  try {
    const created = await db.orm.public.CheckIn.create({
      userId: params.userId,
      kind: params.kind,
      localDate: params.localDate,
      status: 'PENDING',
      response: null,
    });
    return { checkIn: created, created: true };
  } catch {
    const raced = await db.orm.public.CheckIn.where({
      userId: params.userId,
      kind: params.kind,
      localDate: params.localDate,
    }).first();
    if (!raced) {
      throw new Error('Failed to claim daily check-in');
    }
    return { checkIn: raced, created: false };
  }
}

export async function markCheckInSent(checkInId: string) {
  return db.orm.public.CheckIn.where({ id: checkInId }).updateFirst({
    status: 'SENT',
  });
}

export async function markCheckInSkipped(checkInId: string) {
  return db.orm.public.CheckIn.where({ id: checkInId }).updateFirst({
    status: 'SKIPPED',
  });
}

export interface DailyCheckInState {
  checkedIn: boolean;
  checkedOut: boolean;
  isCurrentlyCheckedIn: boolean;
  lastCheckInAt: string | null;
  lastCheckOutAt: string | null;
}

function parseTimestamp(response: string | null): string | null {
  if (!response) return null;
  try {
    const parsed = JSON.parse(response) as { at?: string };
    if (typeof parsed.at === 'string' && !Number.isNaN(Date.parse(parsed.at))) {
      return parsed.at;
    }
  } catch {
    return null;
  }
  return null;
}

function getRowFallbackTimestamp(row: {
  response: string | null;
  updatedAt?: Date | string | null;
  createdAt?: Date | string | null;
}): string | null {
  const fromJson = parseTimestamp(row.response);
  if (fromJson) return fromJson;
  const raw = row.updatedAt ?? row.createdAt ?? null;
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function recordManualCheckIn(params: {
  userId: string;
  kind: CheckInKind;
  localDate: string;
  at?: Date;
}) {
  const timestamp = (params.at ?? new Date()).toISOString();
  const state = await getTodayCheckInStatus(params.userId, params.localDate);

  if (params.kind === 'MORNING' && state.isCurrentlyCheckedIn) {
    return { skipped: true, reason: 'ALREADY_CHECKED_IN' as const, state };
  }
  if (params.kind === 'EVENING' && !state.isCurrentlyCheckedIn) {
    return { skipped: true, reason: 'NOT_CHECKED_IN' as const, state };
  }

  const { checkIn } = await claimDailyCheckIn({
    userId: params.userId,
    kind: params.kind,
    localDate: params.localDate,
  });

  await db.orm.public.CheckIn.where({ id: checkIn.id }).updateFirst({
    status: 'RESPONDED',
    response: JSON.stringify({
      action: params.kind === 'MORNING' ? 'IN' : 'OUT',
      at: timestamp,
    }),
  });

  const nextState = await getTodayCheckInStatus(params.userId, params.localDate);
  return { skipped: false, at: timestamp, state: nextState };
}

export async function getTodayCheckInStatus(
  userId: string,
  localDate: string,
): Promise<DailyCheckInState> {
  const rows = await db.orm.public.CheckIn.where({ userId, localDate }).all();
  const morning = rows.find((r) => r.kind === 'MORNING' && r.status === 'RESPONDED') ?? null;
  const evening = rows.find((r) => r.kind === 'EVENING' && r.status === 'RESPONDED') ?? null;

  const lastCheckInAt = morning ? getRowFallbackTimestamp(morning) : null;
  const lastCheckOutAt = evening ? getRowFallbackTimestamp(evening) : null;

  let isCurrentlyCheckedIn = false;
  if (morning) {
    if (!evening) {
      isCurrentlyCheckedIn = true;
    } else if (lastCheckInAt && lastCheckOutAt) {
      isCurrentlyCheckedIn = Date.parse(lastCheckInAt) > Date.parse(lastCheckOutAt);
    } else {
      isCurrentlyCheckedIn = false;
    }
  }

  return {
    checkedIn: morning !== null,
    checkedOut: evening !== null,
    isCurrentlyCheckedIn,
    lastCheckInAt,
    lastCheckOutAt,
  };
}

export function buildDeterministicCheckInText(params: {
  kind: CheckInKind;
  preferredName?: string | null;
  pendingCount: number;
}): string {
  const greeting = params.preferredName ? `Hi ${params.preferredName}` : 'Hi there';
  if (params.kind === 'MORNING') {
    return `${greeting} — good morning! You have *${params.pendingCount}* pending task${params.pendingCount === 1 ? '' : 's'}. What are your top 1–2 priorities today?`;
  }
  return `${greeting} — wrapping up for the day? Feel free to share one win or anything you'd like to carry over to tomorrow.`;
}
