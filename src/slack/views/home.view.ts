import type { HomeView, KnownBlock } from '@slack/types';
import {
  ACTION_REMINDER_CANCEL,
  ACTION_REMINDER_SNOOZE_15,
} from '../../jobs/reminder.worker.js';
import { formatLocalDateTime } from '../../shared/time.js';
import {
  buildAchievementsSectionBlocks,
  type AchievementDisplayItem,
} from '../blocks/achievements.blocks.js';
import {
  buildMemorySectionBlocks,
  type MemoryDisplayItem,
} from '../blocks/memory.blocks.js';
import {
  buildTasksSectionBlocks,
  type TaskDisplayItem,
} from '../blocks/tasks.blocks.js';
import {
  ACTION_OPEN_ONBOARDING,
  ACTION_OPEN_PREFERENCES,
  buildWelcomeBlocks,
} from '../blocks/welcome.blocks.js';
import { ACTION_OPEN_PRIVACY } from './privacy.modal.js';
import { ACTION_OPEN_CREATE_REMINDER } from './reminder.modal.js';

export const ACTION_QUICK_CHECK_IN = 'quick_check_in';
export const ACTION_QUICK_CHECK_OUT = 'quick_check_out';
export const ACTION_TOGGLE_QUIET_MODE = 'toggle_quiet_mode';

export interface ReminderDisplayItem {
  id: string;
  title: string;
  dueAt: Date;
  timezone: string;
}

export interface HomeViewData {
  preferredName?: string | null;
  onboarded: boolean;
  pendingTasks: number;
  completedTasks: number;
  upcomingReminders: number;
  quietMode: boolean;
  aiEnabled: boolean;
  timezone?: string | null;
  tasks?: TaskDisplayItem[];
  reminders?: ReminderDisplayItem[];
  memories?: MemoryDisplayItem[];
  achievements?: AchievementDisplayItem[];
  checkInStatus?: {
    checkedIn: boolean;
    checkedOut: boolean;
    isCurrentlyCheckedIn?: boolean;
    lastCheckInAt?: string | null;
    lastCheckOutAt?: string | null;
  };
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

  const tz = data.timezone ?? 'UTC';
  const isCheckedIn = data.checkInStatus?.isCurrentlyCheckedIn ?? false;
  const lastIn = data.checkInStatus?.lastCheckInAt
    ? formatLocalDateTime(new Date(data.checkInStatus.lastCheckInAt), tz)
    : null;
  const lastOut = data.checkInStatus?.lastCheckOutAt
    ? formatLocalDateTime(new Date(data.checkInStatus.lastCheckOutAt), tz)
    : null;

  let dayStatus = 'Not checked in yet';
  if (isCheckedIn) {
    dayStatus = lastIn ? `Checked in at *${lastIn}*` : 'Checked in for today';
  } else if (lastOut) {
    dayStatus = `Checked out at *${lastOut}*`;
  } else if (data.checkInStatus?.checkedOut) {
    dayStatus = 'Checked out for today';
  }

  blocks.push({
    type: 'context',
    elements: [{ type: 'mrkdwn', text: `*Today:* ${dayStatus}` }],
  });
  blocks.push({
    type: 'actions',
    block_id: 'quick_daily_actions',
    elements: [
      ...(isCheckedIn
        ? [
            {
              type: 'button' as const,
              text: { type: 'plain_text' as const, text: 'Check Out', emoji: true },
              style: 'danger' as const,
              action_id: ACTION_QUICK_CHECK_OUT,
            },
          ]
        : [
            {
              type: 'button' as const,
              text: { type: 'plain_text' as const, text: 'Check In', emoji: true },
              style: 'primary' as const,
              action_id: ACTION_QUICK_CHECK_IN,
            },
          ]),
      {
        type: 'button',
        text: {
          type: 'plain_text',
          text: data.quietMode ? 'Resume Notifications' : 'Pause Quiet Mode',
          emoji: true,
        },
        action_id: ACTION_TOGGLE_QUIET_MODE,
      },
    ],
  });

  blocks.push({ type: 'divider' });
  blocks.push(...buildTasksSectionBlocks(data.tasks ?? [], data.timezone ?? 'UTC'));
  blocks.push({ type: 'divider' });

  blocks.push({
    type: 'section',
    text: { type: 'mrkdwn', text: '*Upcoming reminders*' },
    accessory: {
      type: 'button',
      text: { type: 'plain_text', text: 'New Reminder', emoji: true },
      action_id: ACTION_OPEN_CREATE_REMINDER,
    },
  });

  const reminders = data.reminders ?? [];
  if (reminders.length === 0) {
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: '_No upcoming reminders scheduled._' },
    });
  } else {
    for (const r of reminders.slice(0, 5)) {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `⏰ *${r.title}*\n_${formatLocalDateTime(r.dueAt, r.timezone)} (${r.timezone})_`,
        },
      });
      blocks.push({
        type: 'actions',
        block_id: `home_reminder_actions_${r.id}`,
        elements: [
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Snooze 15m' },
            action_id: ACTION_REMINDER_SNOOZE_15,
            value: r.id,
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Cancel' },
            style: 'danger',
            action_id: ACTION_REMINDER_CANCEL,
            value: r.id,
          },
        ],
      });
    }
  }

  blocks.push({ type: 'divider' });
  blocks.push(...buildMemorySectionBlocks(data.memories ?? []));
  blocks.push({ type: 'divider' });
  blocks.push(...buildAchievementsSectionBlocks(data.achievements ?? []));
  blocks.push({ type: 'divider' });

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
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Export / Delete Data', emoji: true },
        action_id: ACTION_OPEN_PRIVACY,
      },
    ],
  });

  return {
    type: 'home',
    blocks,
  };
}
