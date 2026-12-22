import { describe, expect, it } from 'vitest';
import {
  ACTION_REMINDER_CANCEL,
  ACTION_REMINDER_DONE,
  ACTION_REMINDER_SNOOZE_15,
  buildReminderDmBlocks,
} from '../../src/jobs/reminder.worker.js';
import {
  createReminderSchema,
  reminderJobPayloadSchema,
} from '../../src/modules/reminders/reminder.schema.js';
import { buildReminderDedupeKey } from '../../src/modules/reminders/reminder.service.js';
import { evaluateProactiveNotificationPolicy } from '../../src/shared/notification-policy.js';
import { formatLocalDateTime, localDateTimeToUtc } from '../../src/shared/time.js';
import {
  buildReminderModal,
  CALLBACK_CREATE_REMINDER_SUBMIT,
} from '../../src/slack/views/reminder.modal.js';

describe('time helpers', () => {
  it('converts Asia/Kolkata local time to UTC accurately', () => {
    const utc = localDateTimeToUtc('2026-12-23', '14:30', 'Asia/Kolkata');
    expect(utc.toISOString()).toBe('2026-12-23T09:00:00.000Z');
  });

  it('formats UTC instant back into Asia/Kolkata local time', () => {
    const formatted = formatLocalDateTime(new Date('2026-12-23T09:00:00.000Z'), 'Asia/Kolkata');
    expect(formatted).toContain('2:30');
    expect(formatted).toContain('23');
  });

  it('rejects invalid date/time strings', () => {
    expect(() => localDateTimeToUtc('2026/12/23', '14:30', 'UTC')).toThrow();
    expect(() => localDateTimeToUtc('2026-12-23', '25:99', 'UTC')).toThrow();
  });
});

describe('evaluateProactiveNotificationPolicy', () => {
  const base = {
    deletedAt: null,
    dmChannelId: 'D12345',
    notificationsPaused: false,
    pausedUntil: null,
  };

  it('allows proactive notification when active and unpaused', () => {
    expect(evaluateProactiveNotificationPolicy(base)).toEqual({ allowed: true });
  });

  it('blocks deleted users, missing DM channel, quiet mode, and active pause window', () => {
    expect(
      evaluateProactiveNotificationPolicy({ ...base, deletedAt: new Date() }),
    ).toEqual({ allowed: false, reason: 'USER_DELETED' });

    expect(
      evaluateProactiveNotificationPolicy({ ...base, dmChannelId: null }),
    ).toEqual({ allowed: false, reason: 'NO_DM_CHANNEL' });

    expect(
      evaluateProactiveNotificationPolicy({ ...base, notificationsPaused: true }),
    ).toEqual({ allowed: false, reason: 'QUIET_MODE' });

    const now = new Date('2026-12-23T10:00:00Z');
    expect(
      evaluateProactiveNotificationPolicy(
        { ...base, pausedUntil: new Date('2026-12-23T12:00:00Z') },
        now,
      ),
    ).toEqual({ allowed: false, reason: 'PAUSED_UNTIL' });

    expect(
      evaluateProactiveNotificationPolicy(
        { ...base, pausedUntil: new Date('2026-12-23T08:00:00Z') },
        now,
      ),
    ).toEqual({ allowed: true });
  });
});

describe('reminder schemas, keys, and Slack UI', () => {
  it('validates createReminderSchema and versioned job payload', () => {
    expect(
      createReminderSchema.safeParse({
        title: 'Standup prep',
        localDate: '2026-12-24',
        localTime: '09:30',
        timezone: 'Asia/Kolkata',
      }).success,
    ).toBe(true);

    expect(
      createReminderSchema.safeParse({
        title: '',
        localDate: '2026-12-24',
        localTime: '09:30',
        timezone: 'Mars/Base',
      }).success,
    ).toBe(false);

    expect(
      reminderJobPayloadSchema.safeParse({
        version: 1,
        workspaceId: 'ws-1',
        userId: 'u-1',
        reminderId: 'r-1',
        revision: 2,
        deliveryKey: 'reminder:r-1:rev:2',
      }).success,
    ).toBe(true);
  });

  it('produces unique dedupe keys per revision', () => {
    const rev1 = buildReminderDedupeKey('r-1', 1);
    const rev2 = buildReminderDedupeKey('r-1', 2);
    expect(rev1).not.toBe(rev2);
    expect(rev1).toBe('reminder:r-1:rev:1');
  });

  it('builds reminder modal and DM blocks with action buttons', () => {
    const modal = buildReminderModal('Asia/Kolkata');
    expect(modal.callback_id).toBe(CALLBACK_CREATE_REMINDER_SUBMIT);
    expect(JSON.stringify(modal.blocks)).toContain('Asia/Kolkata');

    const blocks = buildReminderDmBlocks({
      reminderId: 'r-1',
      title: 'Send report',
      dueAt: new Date('2026-12-23T09:00:00.000Z'),
      timezone: 'Asia/Kolkata',
    });
    const json = JSON.stringify(blocks);
    expect(json).toContain('Send report');
    expect(json).toContain(ACTION_REMINDER_DONE);
    expect(json).toContain(ACTION_REMINDER_SNOOZE_15);
    expect(json).toContain(ACTION_REMINDER_CANCEL);
  });
});
