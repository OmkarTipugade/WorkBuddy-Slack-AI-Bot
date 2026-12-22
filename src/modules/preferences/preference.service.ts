import { db } from '../../database/prisma.js';
import type { DbClient } from '../users/user.service.js';
import type { OnboardingPreferencesInput } from './preference.schema.js';

export async function getUserPreference(userId: string, client: DbClient = db) {
  return client.orm.public.UserPreference.where({ userId }).first();
}

export async function upsertUserPreference(
  userId: string,
  input: OnboardingPreferencesInput,
  client: DbClient = db,
) {
  const existing = await client.orm.public.UserPreference.where({ userId }).first();
  const aiConsentAt = input.aiConsent ? (existing?.aiConsentAt ?? new Date()) : null;

  const data = {
    timezone: input.timezone,
    workingDays: input.workingDays,
    workStart: input.workStart,
    workEnd: input.workEnd,
    morningEnabled: input.morningEnabled,
    eveningEnabled: input.eveningEnabled,
    aiConsentAt,
    memoryEnabled: input.memoryEnabled,
  };

  if (existing) {
    const updated = await client.orm.public.UserPreference.where({ userId }).updateFirst(data);
    return updated ?? existing;
  }

  return client.orm.public.UserPreference.create({
    userId,
    ...data,
    checkInTimes: {},
    notificationsPaused: false,
  });
}
