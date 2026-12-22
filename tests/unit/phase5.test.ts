import { describe, expect, it } from 'vitest';
import {
  parseAiIntentOutput,
  sanitizeSlackMentions,
} from '../../src/ai/intent.schema.js';
import { buildSystemPrompt } from '../../src/ai/system-prompt.js';
import {
  ACTION_CONFIRM_PENDING,
  ACTION_REJECT_PENDING,
  buildConfirmationBlocks,
} from '../../src/slack/blocks/conversation.blocks.js';

describe('AI intent schema and parsing', () => {
  it('parses valid CHAT and CREATE_TASK JSON including fenced output', () => {
    const chat = parseAiIntentOutput('{"intent":"CHAT","reply":"Hey! How can I help today?"}');
    expect(chat).toEqual({ intent: 'CHAT', reply: 'Hey! How can I help today?' });

    const task = parseAiIntentOutput(
      '```json\n{"intent":"CREATE_TASK","task":{"title":"Review PR","priority":"HIGH","dueDate":"2026-12-30"}}\n```',
    );
    expect(task?.intent).toBe('CREATE_TASK');
    if (task?.intent === 'CREATE_TASK') {
      expect(task.task.title).toBe('Review PR');
      expect(task.task.priority).toBe('HIGH');
    }
  });

  it('parses ambiguous CREATE_REMINDER with null date/time for clarification', () => {
    const res = parseAiIntentOutput(
      JSON.stringify({
        intent: 'CREATE_REMINDER',
        reply: 'What time should I remind you?',
        reminder: { title: 'Call Alex', localDate: null, localTime: null },
      }),
    );
    expect(res?.intent).toBe('CREATE_REMINDER');
    if (res?.intent === 'CREATE_REMINDER') {
      expect(res.reminder.localDate).toBeNull();
      expect(res.reminder.localTime).toBeNull();
    }
  });

  it('parses DRAFT_MESSAGE without sending anything externally', () => {
    const res = parseAiIntentOutput(
      JSON.stringify({
        intent: 'DRAFT_MESSAGE',
        reply: 'Here is a draft:',
        draft: 'Yesterday: finished Phase 4. Today: starting Phase 5.',
      }),
    );
    expect(res?.intent).toBe('DRAFT_MESSAGE');
  });

  it('parses CHECK_IN, CHECK_OUT, and LIST_REMINDERS intents', () => {
    expect(parseAiIntentOutput('{"intent":"CHECK_IN","reply":"Checking you in"}')?.intent).toBe(
      'CHECK_IN',
    );
    expect(parseAiIntentOutput('{"intent":"CHECK_OUT","reply":"Checking you out"}')?.intent).toBe(
      'CHECK_OUT',
    );
    expect(
      parseAiIntentOutput('{"intent":"LIST_REMINDERS","reply":"Here are your reminders:"}')?.intent,
    ).toBe('LIST_REMINDERS');
  });

  it('rejects unknown intents, malformed JSON, and SQL/arbitrary actions', () => {
    expect(parseAiIntentOutput('not json at all')).toBeNull();
    expect(parseAiIntentOutput('{"intent":"RUN_SQL","sql":"DROP TABLE users"}')).toBeNull();
    expect(parseAiIntentOutput('{"intent":"CREATE_TASK","task":{}}')).toBeNull();
    expect(parseAiIntentOutput('{"intent":"COMPLETE_TASK"}')).toBeNull();
  });

  it('sanitizes broadcast Slack mentions', () => {
    expect(sanitizeSlackMentions('Hello <!channel> and <!here> and <!everyone>')).toBe(
      'Hello @channel and @here and @everyone',
    );
  });
});

describe('system prompt and confirmation blocks', () => {
  it('builds system prompt with only the authenticated employee context', () => {
    const prompt = buildSystemPrompt({
      preferredName: 'Omkar',
      timezone: 'Asia/Kolkata',
      currentLocalDate: '2026-12-23',
      currentLocalTime: '00:30',
      activeTasks: [{ id: 't-1', title: 'Finish Phase 5', status: 'OPEN', priority: 'HIGH' }],
    });
    expect(prompt).toContain('Omkar');
    expect(prompt).toContain('Asia/Kolkata');
    expect(prompt).toContain('Finish Phase 5');
    expect(prompt).toContain('Never attempt to access other employees data');
  });

  it('renders confirmation and cancel buttons with pending action ID', () => {
    const blocks = buildConfirmationBlocks({
      actionId: 'pa-123',
      summary: 'Create task?',
      confirmLabel: 'Create Task',
    });
    const json = JSON.stringify(blocks);
    expect(json).toContain(ACTION_CONFIRM_PENDING);
    expect(json).toContain(ACTION_REJECT_PENDING);
    expect(json).toContain('pa-123');
  });
});
