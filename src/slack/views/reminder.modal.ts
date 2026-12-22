import type { ModalView } from '@slack/types';
import { getLocalDateString } from '../../shared/time.js';

export const ACTION_OPEN_CREATE_REMINDER = 'open_create_reminder_modal';
export const CALLBACK_CREATE_REMINDER_SUBMIT = 'create_reminder_modal_submit';

export function buildReminderModal(timezone = 'UTC'): ModalView {
  const defaultDate = getLocalDateString(new Date(), timezone);
  return {
    type: 'modal',
    callback_id: CALLBACK_CREATE_REMINDER_SUBMIT,
    title: { type: 'plain_text', text: 'New Reminder' },
    submit: { type: 'plain_text', text: 'Schedule' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn',
            text: `Times are interpreted in your time zone: *${timezone}*`,
          },
        ],
      },
      {
        type: 'input',
        block_id: 'reminder_title_block',
        label: { type: 'plain_text', text: 'What should I remind you about?' },
        element: {
          type: 'plain_text_input',
          action_id: 'title',
          max_length: 160,
        },
      },
      {
        type: 'input',
        block_id: 'reminder_date_block',
        label: { type: 'plain_text', text: 'Date' },
        element: {
          type: 'datepicker',
          action_id: 'local_date',
          initial_date: defaultDate,
        },
      },
      {
        type: 'input',
        block_id: 'reminder_time_block',
        label: { type: 'plain_text', text: 'Time (HH:MM, 24h)' },
        hint: { type: 'plain_text', text: 'Example: 14:30 for 2:30 PM' },
        element: {
          type: 'plain_text_input',
          action_id: 'local_time',
          initial_value: '09:00',
        },
      },
    ],
  };
}
