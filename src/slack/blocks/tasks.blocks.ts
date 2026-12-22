import type { KnownBlock } from '@slack/types';
import type { TaskPriority, TaskStatus } from '../../modules/tasks/task.schema.js';

export const ACTION_OPEN_CREATE_TASK = 'open_create_task_modal';
export const ACTION_START_TASK = 'start_task';
export const ACTION_EDIT_TASK = 'edit_task_modal';
export const ACTION_COMPLETE_TASK = 'complete_task';
export const ACTION_CANCEL_TASK = 'cancel_task';
export const CALLBACK_CREATE_TASK_SUBMIT = 'create_task_modal_submit';
export const CALLBACK_EDIT_TASK_SUBMIT = 'edit_task_modal_submit';

export interface TaskDisplayItem {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: Date | null;
}

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

const STATUS_BADGE: Record<TaskStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export function formatDueDate(dueAt: Date | null, timezone: string): string {
  if (!dueAt) return 'No due date';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(dueAt);
  } catch {
    return dueAt.toISOString().slice(0, 10);
  }
}

export function buildTasksSectionBlocks(
  tasks: TaskDisplayItem[],
  timezone = 'UTC',
): KnownBlock[] {
  const blocks: KnownBlock[] = [];

  const active = tasks.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS');
  const completed = tasks.filter((t) => t.status === 'COMPLETED').slice(0, 5);

  blocks.push({
    type: 'section',
    text: { type: 'mrkdwn', text: '*Your tasks*' },
    accessory: {
      type: 'button',
      text: { type: 'plain_text', text: 'New Task', emoji: true },
      style: 'primary',
      action_id: ACTION_OPEN_CREATE_TASK,
    },
  });

  if (active.length === 0) {
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: '_No active tasks yet. Click *New Task* to add one._' },
    });
  } else {
    for (const task of active.slice(0, 10)) {
      const metaParts = [
        `Status: ${STATUS_BADGE[task.status]}`,
        `Priority: ${PRIORITY_BADGE[task.priority]}`,
        `Due: ${formatDueDate(task.dueAt, timezone)}`,
      ];
      const desc = task.description ? `\n${task.description}` : '';

      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${task.title}*${desc}\n_${metaParts.join('  •  ')}_`,
        },
      });
      blocks.push({
        type: 'actions',
        block_id: `task_actions_${task.id}`,
        elements: [
          ...(task.status === 'OPEN'
            ? [
                {
                  type: 'button' as const,
                  text: { type: 'plain_text' as const, text: 'Start' },
                  action_id: ACTION_START_TASK,
                  value: task.id,
                },
              ]
            : []),
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Complete' },
            style: 'primary',
            action_id: ACTION_COMPLETE_TASK,
            value: task.id,
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Edit' },
            action_id: ACTION_EDIT_TASK,
            value: task.id,
          },
          {
            type: 'button',
            text: { type: 'plain_text', text: 'Cancel' },
            style: 'danger',
            action_id: ACTION_CANCEL_TASK,
            value: task.id,
          },
        ],
      });
    }
    if (active.length > 10) {
      blocks.push({
        type: 'context',
        elements: [
          { type: 'mrkdwn', text: `Showing 10 of ${active.length} active tasks.` },
        ],
      });
    }
  }

  if (completed.length > 0) {
    blocks.push({ type: 'divider' });
    const lines = completed.map((t) => `• ~${t.title}~`);
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Recently completed*\n${lines.join('\n')}`,
      },
    });
  }

  return blocks;
}
