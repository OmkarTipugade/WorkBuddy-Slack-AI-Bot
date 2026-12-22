import type { HomeView, KnownBlock } from '@slack/types';
import {
  ACTION_OPEN_ONBOARDING,
  ACTION_OPEN_PREFERENCES,
  buildWelcomeBlocks,
} from '../blocks/welcome.blocks.js';

export interface HomeViewData {
  preferredName?: string | null;
  onboarded: boolean;
  pendingTasks: number;
  completedTasks: number;
  upcomingReminders: number;
  quietMode: boolean;
  aiEnabled: boolean;
  timezone?: string | null;
}

export function buildHomeView(data: HomeViewData): HomeView {
  const blocks: KnownBlock[] = [];

  if (!data.onboarded) {
    blocks.push(...buildWelcomeBlocks(data.preferredName));
    blocks.push({ type: 'divider' });
  } else {
    const title = data.preferredName ? `Hi, ${data.preferredName}` : 'WorkBuddy Home';
    blocks.push({
      type: 'header',
      text: { type: 'plain_text', text: title, emoji: true },
    });
    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `Time zone: *${data.timezone ?? 'UTC'}*  •  AI replies: *${data.aiEnabled ? 'Enabled' : 'Disabled (manual mode)'}*  •  Quiet mode: *${data.quietMode ? 'On' : 'Off'}*`,
        },
      ],
    });
    blocks.push({ type: 'divider' });
  }

  blocks.push({
    type: 'section',
    fields: [
      { type: 'mrkdwn', text: `*Pending tasks*\n${data.pendingTasks}` },
      { type: 'mrkdwn', text: `*Completed tasks*\n${data.completedTasks}` },
      { type: 'mrkdwn', text: `*Upcoming reminders*\n${data.upcomingReminders}` },
      { type: 'mrkdwn', text: `*Quiet mode*\n${data.quietMode ? 'On' : 'Off'}` },
    ],
  });

  blocks.push({ type: 'divider' });

  blocks.push({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: '*Quick actions*\nTask creation and reminders are arriving in the next phases. You can update your setup and privacy preferences anytime below.',
    },
  });

  blocks.push({
    type: 'actions',
    elements: [
      {
        type: 'button',
        text: {
          type: 'plain_text',
          text: data.onboarded ? 'Settings & Privacy' : 'Complete Onboarding',
          emoji: true,
        },
        action_id: data.onboarded ? ACTION_OPEN_PREFERENCES : ACTION_OPEN_ONBOARDING,
        ...(data.onboarded ? {} : { style: 'primary' as const }),
      },
    ],
  });

  return {
    type: 'home',
    blocks,
  };
}
