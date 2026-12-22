import type { KnownBlock } from '@slack/types';

export const ACTION_CONFIRM_PENDING = 'pending_action_confirm';
export const ACTION_REJECT_PENDING = 'pending_action_reject';

export function buildConfirmationBlocks(params: {
  actionId: string;
  summary: string;
  confirmLabel?: string;
}): KnownBlock[] {
  return [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: params.summary,
      },
    },
    {
      type: 'actions',
      block_id: `confirm_actions_${params.actionId}`,
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: params.confirmLabel ?? 'Confirm' },
          style: 'primary',
          action_id: ACTION_CONFIRM_PENDING,
          value: params.actionId,
        },
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Cancel' },
          style: 'danger',
          action_id: ACTION_REJECT_PENDING,
          value: params.actionId,
        },
      ],
    },
  ];
}
