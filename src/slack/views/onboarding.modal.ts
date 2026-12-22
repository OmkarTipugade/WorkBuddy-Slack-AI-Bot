import type { ModalView } from '@slack/types';
import { CALLBACK_ONBOARDING_SUBMIT } from '../blocks/welcome.blocks.js';

export interface OnboardingModalDefaults {
  preferredName?: string | null;
  timezone?: string | null;
  workingDays?: number[];
  workStart?: string;
  workEnd?: string;
  morningEnabled?: boolean;
  eveningEnabled?: boolean;
  aiConsent?: boolean;
  memoryEnabled?: boolean;
}

const DAY_OPTIONS = [
  { text: { type: 'plain_text' as const, text: 'Mon' }, value: '1' },
  { text: { type: 'plain_text' as const, text: 'Tue' }, value: '2' },
  { text: { type: 'plain_text' as const, text: 'Wed' }, value: '3' },
  { text: { type: 'plain_text' as const, text: 'Thu' }, value: '4' },
  { text: { type: 'plain_text' as const, text: 'Fri' }, value: '5' },
  { text: { type: 'plain_text' as const, text: 'Sat' }, value: '6' },
  { text: { type: 'plain_text' as const, text: 'Sun' }, value: '7' },
];

export function buildOnboardingModal(defaults: OnboardingModalDefaults = {}): ModalView {
  const workingDays = defaults.workingDays ?? [1, 2, 3, 4, 5];
  const initialDayOptions = DAY_OPTIONS.filter((opt) =>
    workingDays.includes(Number(opt.value)),
  );

  const checkInOptions = [
    {
      text: { type: 'plain_text' as const, text: 'Morning planning check-in (opt-in)' },
      value: 'morning',
    },
    {
      text: { type: 'plain_text' as const, text: 'Evening reflection check-in (opt-in)' },
      value: 'evening',
    },
  ];
  const initialCheckIns = checkInOptions.filter(
    (opt) =>
      (opt.value === 'morning' && defaults.morningEnabled) ||
      (opt.value === 'evening' && defaults.eveningEnabled),
  );

  const consentOptions = [
    {
      text: {
        type: 'plain_text' as const,
        text: 'Allow external AI processing (Gemma via JarvisLabs)',
      },
      value: 'ai_consent',
    },
    {
      text: {
        type: 'plain_text' as const,
        text: 'Allow optional saved memories (requires per-item approval)',
      },
      value: 'memory_enabled',
    },
  ];
  const initialConsents = consentOptions.filter(
    (opt) =>
      (opt.value === 'ai_consent' && defaults.aiConsent) ||
      (opt.value === 'memory_enabled' && defaults.memoryEnabled),
  );

  return {
    type: 'modal',
    callback_id: CALLBACK_ONBOARDING_SUBMIT,
    title: { type: 'plain_text', text: 'WorkBuddy Setup' },
    submit: { type: 'plain_text', text: 'Save' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*Privacy notice:* WorkBuddy only reads DMs sent directly to it. External AI processing is optional and off unless you check the consent box below. You can still use manual features without AI consent.',
        },
      },
      {
        type: 'input',
        block_id: 'preferred_name_block',
        label: { type: 'plain_text', text: 'Preferred name' },
        element: {
          type: 'plain_text_input',
          action_id: 'preferred_name',
          ...(defaults.preferredName ? { initial_value: defaults.preferredName } : {}),
        },
      },
      {
        type: 'input',
        block_id: 'timezone_block',
        label: { type: 'plain_text', text: 'IANA time zone' },
        hint: { type: 'plain_text', text: 'Examples: Asia/Kolkata, America/New_York, UTC' },
        element: {
          type: 'plain_text_input',
          action_id: 'timezone',
          initial_value: defaults.timezone ?? 'UTC',
        },
      },
      {
        type: 'input',
        block_id: 'working_days_block',
        label: { type: 'plain_text', text: 'Working days' },
        element: {
          type: 'checkboxes',
          action_id: 'working_days',
          options: DAY_OPTIONS,
          ...(initialDayOptions.length > 0 ? { initial_options: initialDayOptions } : {}),
        },
      },
      {
        type: 'input',
        block_id: 'work_start_block',
        label: { type: 'plain_text', text: 'Work start time (HH:MM, 24h)' },
        element: {
          type: 'plain_text_input',
          action_id: 'work_start',
          initial_value: defaults.workStart ?? '09:00',
        },
      },
      {
        type: 'input',
        block_id: 'work_end_block',
        label: { type: 'plain_text', text: 'Work end time (HH:MM, 24h)' },
        element: {
          type: 'plain_text_input',
          action_id: 'work_end',
          initial_value: defaults.workEnd ?? '17:00',
        },
      },
      {
        type: 'input',
        block_id: 'checkins_block',
        optional: true,
        label: { type: 'plain_text', text: 'Optional proactive check-ins' },
        element: {
          type: 'checkboxes',
          action_id: 'checkins',
          options: checkInOptions,
          ...(initialCheckIns.length > 0 ? { initial_options: initialCheckIns } : {}),
        },
      },
      {
        type: 'input',
        block_id: 'consent_block',
        optional: true,
        label: { type: 'plain_text', text: 'AI & memory consent' },
        element: {
          type: 'checkboxes',
          action_id: 'consent',
          options: consentOptions,
          ...(initialConsents.length > 0 ? { initial_options: initialConsents } : {}),
        },
      },
    ],
  };
}
