import type { KnownBlock } from '@slack/types';

export const ACTION_OPEN_ONBOARDING = 'open_onboarding_modal';
export const ACTION_OPEN_PREFERENCES = 'open_preferences_modal';
export const CALLBACK_ONBOARDING_SUBMIT = 'onboarding_modal_submit';

export function buildWelcomeBlocks(preferredName?: string | null): KnownBlock[] {
  const greeting = preferredName ? `Welcome, ${preferredName}!` : 'Welcome to WorkBuddy';
  return [
    {
      type: 'header',
      text: { type: 'plain_text', text: greeting, emoji: true },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: 'I am your private AI work friend on Slack. Complete a quick setup so I know your time zone, working hours, and privacy choices.\n\n*Proactive check-ins are disabled by default* and AI processing only runs if you explicitly opt in.',
      },
      accessory: {
        type: 'button',
        text: { type: 'plain_text', text: 'Start Setup', emoji: true },
        style: 'primary',
        action_id: ACTION_OPEN_ONBOARDING,
      },
    },
  ];
}
