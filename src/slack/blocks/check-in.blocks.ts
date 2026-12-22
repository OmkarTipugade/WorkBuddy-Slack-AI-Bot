import type { KnownBlock } from '@slack/types';
import type { CheckInKind } from '../../modules/check-ins/check-in.service.js';

export function buildCheckInBlocks(params: {
  kind: CheckInKind;
  text: string;
}): KnownBlock[] {
  const header = params.kind === 'MORNING' ? '🌅 Morning Check-In' : '🌙 Evening Reflection';
  return [
    {
      type: 'header',
      text: { type: 'plain_text', text: header, emoji: true },
    },
    {
      type: 'section',
      text: { type: 'mrkdwn', text: params.text },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: 'Reply anytime if you feel like it — no follow-ups will be sent if you skip this check-in.',
        },
      ],
    },
  ];
}
