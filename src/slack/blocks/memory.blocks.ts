import type { KnownBlock } from '@slack/types';

export const ACTION_DELETE_MEMORY = 'delete_memory';

export interface MemoryDisplayItem {
  id: string;
  content: string;
}

export function buildMemorySectionBlocks(memories: MemoryDisplayItem[]): KnownBlock[] {
  const blocks: KnownBlock[] = [
    {
      type: 'section',
      text: { type: 'mrkdwn', text: '*Approved memories*' },
    },
  ];

  if (memories.length === 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '_No saved memories yet. Memories are only stored when you explicitly approve them._',
      },
    });
    return blocks;
  }

  for (const memory of memories.slice(0, 10)) {
    blocks.push({
      type: 'section',
      text: { type: 'mrkdwn', text: `• ${memory.content}` },
      accessory: {
        type: 'button',
        text: { type: 'plain_text', text: 'Delete' },
        style: 'danger',
        action_id: ACTION_DELETE_MEMORY,
        value: memory.id,
      },
    });
  }

  return blocks;
}
