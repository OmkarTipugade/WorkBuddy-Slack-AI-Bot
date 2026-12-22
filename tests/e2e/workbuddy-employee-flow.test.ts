import { describe, expect, it } from 'vitest';
import {
  parseAiIntentOutput,
  sanitizeSlackMentions,
} from '../../src/ai/intent.schema.js';
import { onboardingPreferencesSchema } from '../../src/modules/preferences/preference.schema.js';
import { createReminderSchema } from '../../src/modules/reminders/reminder.schema.js';
import { createTaskSchema } from '../../src/modules/tasks/task.schema.js';
import { evaluateProactiveNotificationPolicy } from '../../src/shared/notification-policy.js';
import { createLogger } from '../../src/shared/logger.js';
import { localDateTimeToUtc } from '../../src/shared/time.js';
import { buildHomeView } from '../../src/slack/views/home.view.js';
import {
  ACTION_EXPORT_DATA,
  ACTION_OPEN_PRIVACY,
  buildPrivacyModal,
  CALLBACK_DELETE_DATA_SUBMIT,
} from '../../src/slack/views/privacy.modal.js';

describe('WorkBuddy end-to-end employee journey (Phase 7 verification)', () => {
  it('validates the full flow: onboard → task → reminder → quiet mode → privacy export/delete', () => {
    // 1. Onboard with Asia/Kolkata, check-ins disabled by default.
    const prefs = onboardingPreferencesSchema.parse({
      preferredName: 'Omkar',
      timezone: 'Asia/Kolkata',
      workingDays: [1, 2, 3, 4, 5],
      workStart: '09:00',
      workEnd: '18:00',
      aiConsent: true,
      memoryEnabled: true,
    });
    expect(prefs.morningEnabled).toBe(false);
    expect(prefs.eveningEnabled).toBe(false);

    // 2. App Home shows privacy controls & Export/Delete entry point.
    const home = buildHomeView({
      preferredName: prefs.preferredName,
      onboarded: true,
      pendingTasks: 1,
      completedTasks: 0,
      upcomingReminders: 1,
      quietMode: false,
      aiEnabled: prefs.aiConsent,
      timezone: prefs.timezone,
    });
    expect(JSON.stringify(home.blocks)).toContain(ACTION_OPEN_PRIVACY);

    // 3. Parse natural-language task intent & validate through domain schema.
    const aiTask = parseAiIntentOutput(
      JSON.stringify({
        intent: 'CREATE_TASK',
        task: { title: 'Prepare release notes', priority: 'HIGH', dueDate: '2026-12-30' },
      }),
    );
    expect(aiTask?.intent).toBe('CREATE_TASK');
    if (aiTask?.intent === 'CREATE_TASK') {
      const validated = createTaskSchema.parse({
        title: aiTask.task.title,
        priority: aiTask.task.priority,
        dueAt: aiTask.task.dueDate,
      });
      expect(validated.title).toBe('Prepare release notes');
    }

    // 4. Validate reminder creation and timezone conversion.
    const remInput = createReminderSchema.parse({
      title: 'Send standup',
      localDate: '2026-12-24',
      localTime: '14:30',
      timezone: prefs.timezone,
    });
    const utc = localDateTimeToUtc(remInput.localDate, remInput.localTime, remInput.timezone);
    expect(utc.toISOString()).toBe('2026-12-24T09:00:00.000Z');

    // 5. Quiet mode blocks proactive notifications.
    expect(
      evaluateProactiveNotificationPolicy({
        deletedAt: null,
        dmChannelId: 'D123',
        notificationsPaused: true,
        pausedUntil: null,
      }),
    ).toEqual({ allowed: false, reason: 'QUIET_MODE' });

    // 6. Deleted user cannot receive proactive notifications.
    expect(
      evaluateProactiveNotificationPolicy({
        deletedAt: new Date(),
        dmChannelId: 'D123',
        notificationsPaused: false,
        pausedUntil: null,
      }),
    ).toEqual({ allowed: false, reason: 'USER_DELETED' });

    // 7. Privacy modal requires explicit confirmation and discloses retention limits.
    const modal = buildPrivacyModal();
    expect(modal.callback_id).toBe(CALLBACK_DELETE_DATA_SUBMIT);
    const modalJson = JSON.stringify(modal.blocks);
    expect(modalJson).toContain(ACTION_EXPORT_DATA);
    expect(modalJson).toContain('Slack workspace retention policy');
    expect(modalJson).toContain('JarvisLabs retention policy');
  });

  it('prevents broadcast mentions and redacts credentials in logs', () => {
    expect(sanitizeSlackMentions('Ping <!channel> now')).toBe('Ping @channel now');

    const lines: string[] = [];
    const orig = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    try {
      const log = createLogger('info', 'security-test');
      log.info('check', {
        slackBotToken: 'xoxb-real-token',
        aiApiKey: 'sk-real-key',
        databaseUrl: 'postgresql://user:pass@host/db',
      });
    } finally {
      process.stdout.write = orig;
    }

    const joined = lines.join('');
    expect(joined).not.toContain('xoxb-real-token');
    expect(joined).not.toContain('sk-real-key');
    expect(joined).not.toContain('postgresql://user:pass@host/db');
  });
});
