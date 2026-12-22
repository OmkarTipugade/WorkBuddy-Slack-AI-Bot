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

export async function recordManualCheckIn(params: {
  userId: string;
  kind: CheckInKind;
  localDate: string;
  note?: string | null;
}) {
  const { checkIn } = await claimDailyCheckIn({
    userId: params.userId,
    kind: params.kind,
    localDate: params.localDate,
  });

  const updated = await db.orm.public.CheckIn.where({ id: checkIn.id }).updateFirst({
    status: 'RESPONDED',
    response: params.note ?? (params.kind === 'MORNING' ? 'Checked in' : 'Checked out'),
  });

  return updated ?? checkIn;
}

export async function getTodayCheckInStatus(userId: string, localDate: string) {
  const rows = await db.orm.public.CheckIn.where({ userId, localDate }).all();
  const morning = rows.find((r) => r.kind === 'MORNING' && r.status === 'RESPONDED') ?? null;
  const evening = rows.find((r) => r.kind === 'EVENING' && r.status === 'RESPONDED') ?? null;
  return {
    checkedIn: morning !== null,
    checkedOut: evening !== null,
    morningNote: morning?.response ?? null,
    eveningNote: evening?.response ?? null,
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
