import type { ModalView } from '@slack/types';

export const ACTION_OPEN_PRIVACY = 'open_privacy_modal';
export const ACTION_EXPORT_DATA = 'privacy_export_data';
export const CALLBACK_DELETE_DATA_SUBMIT = 'privacy_delete_data_submit';

export function buildPrivacyModal(): ModalView {
  return {
    type: 'modal',
    callback_id: CALLBACK_DELETE_DATA_SUBMIT,
    title: { type: 'plain_text', text: 'Privacy & Data' },
    submit: { type: 'plain_text', text: 'Delete My Data' },
    close: { type: 'plain_text', text: 'Close' },
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*Export your data*\nSend yourself a private summary of your tasks, reminders, approved memories, achievements, and preferences.',
        },
        accessory: {
          type: 'button',
          text: { type: 'plain_text', text: 'Export Data' },
          action_id: ACTION_EXPORT_DATA,
        },
      },
      { type: 'divider' },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*Delete your WorkBuddy data*\nDeleting your data disables all notifications and AI consent, removes your tasks, reminders, memories, achievements, and conversation history, and scrubs queued payloads.\n\n_Limitations:_ Messages already delivered in Slack follow your Slack workspace retention policy. Previously consented AI requests follow JarvisLabs retention policy. Standard database backups age out automatically.',
        },
      },
      {
        type: 'input',
        block_id: 'confirm_delete_block',
        label: { type: 'plain_text', text: 'Confirmation required' },
        element: {
          type: 'checkboxes',
          action_id: 'confirm_delete',
          options: [
            {
              text: {
                type: 'plain_text',
                text: 'I understand this permanently deletes my WorkBuddy data',
              },
              value: 'confirmed',
            },
          ],
        },
      },
    ],
  };
}
