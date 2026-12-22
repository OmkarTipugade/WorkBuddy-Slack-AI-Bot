import { describe, expect, it } from 'vitest';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
  isBotOrUnsupportedMessage,
} from '../../src/shared/authorization.js';
import { onboardingPreferencesSchema } from '../../src/modules/preferences/preference.schema.js';
import { buildHomeView } from '../../src/slack/views/home.view.js';
import { buildOnboardingModal } from '../../src/slack/views/onboarding.modal.js';
import {
  ACTION_OPEN_ONBOARDING,
  ACTION_OPEN_PREFERENCES,
  CALLBACK_ONBOARDING_SUBMIT,
} from '../../src/slack/blocks/welcome.blocks.js';

describe('authorization helpers', () => {
  it('allows matching workspace and rejects unauthorized or missing team IDs', () => {
    expect(assertAllowedWorkspace('T123', 'T123')).toBe('T123');
    expect(() => assertAllowedWorkspace('T999', 'T123')).toThrow(/not authorized/i);
    expect(() => assertAllowedWorkspace(undefined, 'T123')).toThrow(/Missing Slack workspace/i);
  });

  it('requires a verified Slack user ID', () => {
    expect(assertVerifiedSlackUser('U123')).toBe('U123');
    expect(() => assertVerifiedSlackUser(undefined)).toThrow(/Missing Slack user/i);
  });

  it('filters bot messages, subtypes, and non-IM channels', () => {
    expect(isBotOrUnsupportedMessage({ bot_id: 'B1', channel_type: 'im' })).toBe(true);
    expect(isBotOrUnsupportedMessage({ subtype: 'message_changed', channel_type: 'im' })).toBe(true);
    expect(isBotOrUnsupportedMessage({ channel_type: 'channel' })).toBe(true);
    expect(isBotOrUnsupportedMessage({ channel_type: 'im' })).toBe(false);
  });
});

describe('onboardingPreferencesSchema', () => {
  it('accepts valid preferences with check-ins and AI disabled by default', () => {
    const parsed = onboardingPreferencesSchema.parse({
      preferredName: 'Omkar',
      timezone: 'Asia/Kolkata',
      workingDays: [1, 2, 3, 4, 5],
      workStart: '09:00',
      workEnd: '18:00',
    });

    expect(parsed.morningEnabled).toBe(false);
    expect(parsed.eveningEnabled).toBe(false);
    expect(parsed.aiConsent).toBe(false);
    expect(parsed.memoryEnabled).toBe(false);
  });

  it('rejects invalid time zone and reversed work hours', () => {
    const res = onboardingPreferencesSchema.safeParse({
      preferredName: 'Omkar',
      timezone: 'Mars/Olympus',
      workingDays: [1, 2],
      workStart: '18:00',
      workEnd: '09:00',
    });

    expect(res.success).toBe(false);
    if (!res.success) {
      const paths = res.error.issues.map((i) => i.path[0]);
      expect(paths).toContain('timezone');
      expect(paths).toContain('workEnd');
    }
  });
});

describe('Slack Block Kit views', () => {
  it('renders welcome onboarding button before setup', () => {
    const view = buildHomeView({
      onboarded: false,
      pendingTasks: 0,
      completedTasks: 0,
      upcomingReminders: 0,
      quietMode: false,
      aiEnabled: false,
    });

    expect(view.type).toBe('home');
    const serialized = JSON.stringify(view.blocks);
    expect(serialized).toContain(ACTION_OPEN_ONBOARDING);
    expect(serialized).toContain('Welcome to WorkBuddy');
  });

  it('renders settings button after onboarding with manual mode label when AI declined', () => {
    const view = buildHomeView({
      preferredName: 'Omkar',
      onboarded: true,
      pendingTasks: 2,
      completedTasks: 5,
      upcomingReminders: 1,
      quietMode: true,
      aiEnabled: false,
      timezone: 'Asia/Kolkata',
    });

    const serialized = JSON.stringify(view.blocks);
    expect(serialized).toContain(ACTION_OPEN_PREFERENCES);
    expect(serialized).toContain('Disabled (manual mode)');
    expect(serialized).toContain('Asia/Kolkata');
  });

  it('builds onboarding modal with privacy notice and callback ID', () => {
    const modal = buildOnboardingModal({ timezone: 'Asia/Kolkata' });
    expect(modal.type).toBe('modal');
    expect(modal.callback_id).toBe(CALLBACK_ONBOARDING_SUBMIT);
    expect(JSON.stringify(modal.blocks)).toContain('Privacy notice');
    expect(JSON.stringify(modal.blocks)).toContain('Asia/Kolkata');
  });
});
