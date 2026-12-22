import type { KnownBlock } from '@slack/types';

export interface AchievementDisplayItem {
  id: string;
  title: string;
  description: string | null;
}

export function buildAchievementsSectionBlocks(
  achievements: AchievementDisplayItem[],
): KnownBlock[] {
  const blocks: KnownBlock[] = [
    {
      type: 'section',
      text: { type: 'mrkdwn', text: '*Your private wins*' },
    },
  ];

  if (achievements.length === 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '_Completed tasks and personal wins will show up here privately._',
      },
    });
    return blocks;
  }

  const lines = achievements
    .slice(0, 5)
    .map((a) => (a.description ? `• *${a.title}* — ${a.description}` : `• *${a.title}*`));

  blocks.push({
    type: 'section',
    text: { type: 'mrkdwn', text: lines.join('\n') },
  });

  return blocks;
}
