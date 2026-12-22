import { z } from 'zod';

export function isValidIanaTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const onboardingPreferencesSchema = z
  .object({
    preferredName: z
      .string()
      .trim()
      .min(1, 'Preferred name is required')
      .max(60, 'Preferred name must be 60 characters or fewer'),
    timezone: z
      .string()
      .trim()
      .min(1, 'Time zone is required')
      .refine(isValidIanaTimeZone, 'Enter a valid IANA time zone (e.g. Asia/Kolkata, UTC)'),
    workingDays: z
      .array(z.number().int().min(1).max(7))
      .min(1, 'Select at least one working day')
      .default([1, 2, 3, 4, 5]),
    workStart: z.string().regex(timeRegex, 'Use HH:MM 24-hour format (e.g. 09:00)'),
    workEnd: z.string().regex(timeRegex, 'Use HH:MM 24-hour format (e.g. 17:00)'),
    morningEnabled: z.boolean().default(false),
    eveningEnabled: z.boolean().default(false),
    aiConsent: z.boolean().default(false),
    memoryEnabled: z.boolean().default(false),
  })
  .refine((data) => data.workStart < data.workEnd, {
    message: 'Work end time must be after start time',
    path: ['workEnd'],
  });

export type OnboardingPreferencesInput = z.infer<typeof onboardingPreferencesSchema>;
