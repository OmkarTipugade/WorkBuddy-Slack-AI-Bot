import { describe, expect, it } from 'vitest';
import { achievementSchema } from '../../src/modules/achievements/achievement.service.js';
import { buildDeterministicCheckInText } from '../../src/modules/check-ins/check-in.service.js';
import { memoryContentSchema } from '../../src/modules/memories/memory.service.js';
import { buildAchievementsSectionBlocks } from '../../src/slack/blocks/achievements.blocks.js';
import { buildCheckInBlocks } from '../../src/slack/blocks/check-in.blocks.js';
import {
  ACTION_DELETE_MEMORY,
  buildMemorySectionBlocks,
} from '../../src/slack/blocks/memory.blocks.js';

describe('check-ins', () => {
  it('builds deterministic morning and evening check-in text', () => {
    const morning = buildDeterministicCheckInText({
      kind: 'MORNING',
      preferredName: 'Omkar',
      pendingCount: 3,
    });
    expect(morning).toContain('good morning');
    expect(morning).toContain('Omkar');
    expect(morning).toContain('3');

    const evening = buildDeterministicCheckInText({
      kind: 'EVENING',
      pendingCount: 0,
    });
    expect(evening).toContain('wrapping up');
  });

  it('builds check-in blocks stating no follow-ups will be sent', () => {
    const blocks = buildCheckInBlocks({ kind: 'MORNING', text: 'Ready for today?' });
    const json = JSON.stringify(blocks);
    expect(json).toContain('Morning Check-In');
    expect(json).toContain('no follow-ups');
  });
});

describe('memories and achievements', () => {
  it('validates memory content and achievement input', () => {
    expect(memoryContentSchema.safeParse('Prefers concise bullet points').success).toBe(true);
    expect(memoryContentSchema.safeParse('   ').success).toBe(false);

    expect(achievementSchema.safeParse({ title: 'Launched MVP', taskId: 't-1' }).success).toBe(
      true,
    );
    expect(achievementSchema.safeParse({ title: '' }).success).toBe(false);
  });

  it('renders memory blocks with Delete button and empty state', () => {
    const empty = JSON.stringify(buildMemorySectionBlocks([]));
    expect(empty).toContain('No saved memories yet');

    const populated = JSON.stringify(
      buildMemorySectionBlocks([{ id: 'm-1', content: 'Likes morning planning' }]),
    );
    expect(populated).toContain('Likes morning planning');
    expect(populated).toContain(ACTION_DELETE_MEMORY);
  });

  it('renders private achievement blocks without leaderboards', () => {
    const blocks = buildAchievementsSectionBlocks([
      { id: 'a-1', title: 'Completed Phase 6', description: 'Personalization shipped' },
    ]);
    const json = JSON.stringify(blocks);
    expect(json).toContain('Your private wins');
    expect(json).toContain('Completed Phase 6');
    expect(json).not.toContain('leaderboard');
  });
});
