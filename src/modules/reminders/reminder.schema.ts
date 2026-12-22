import { z } from 'zod';
import { isValidIanaTimeZone } from '../preferences/preference.schema.js';

export const reminderStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'SENT',
  'CANCELLED',
  'FAILED',
  'DELIVERY_UNKNOWN',
]);
export type ReminderStatus = z.infer<typeof reminderStatusSchema>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const createReminderSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Reminder title is required')
    .max(160, 'Reminder title must be 160 characters or fewer'),
  localDate: z.string().trim().regex(DATE_RE, 'Use YYYY-MM-DD format'),
  localTime: z.string().trim().regex(TIME_RE, 'Use HH:MM 24-hour format (e.g. 14:30)'),
  timezone: z
    .string()
    .trim()
    .min(1, 'Time zone is required')
    .refine(isValidIanaTimeZone, 'Invalid IANA time zone'),
});
export type CreateReminderInput = z.input<typeof createReminderSchema>;

export const rescheduleReminderSchema = z.object({
  localDate: z.string().trim().regex(DATE_RE, 'Use YYYY-MM-DD format'),
  localTime: z.string().trim().regex(TIME_RE, 'Use HH:MM 24-hour format (e.g. 14:30)'),
  timezone: z
    .string()
    .trim()
    .min(1, 'Time zone is required')
    .refine(isValidIanaTimeZone, 'Invalid IANA time zone'),
});
export type RescheduleReminderInput = z.input<typeof rescheduleReminderSchema>;

export const snoozeReminderSchema = z.object({
  minutes: z.number().int().min(1).max(1440).default(15),
});

export const reminderJobPayloadSchema = z.object({
  version: z.literal(1),
  workspaceId: z.string().min(1),
  userId: z.string().min(1),
  reminderId: z.string().min(1),
  revision: z.number().int().min(1),
  deliveryKey: z.string().min(1),
});
export type ReminderJobPayload = z.infer<typeof reminderJobPayloadSchema>;
