import { z } from 'zod';

const prioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM');

export const aiIntentSchema = z.discriminatedUnion('intent', [
  z.object({
    intent: z.literal('CHAT'),
    reply: z.string().min(1).max(2000),
  }),
  z.object({
    intent: z.literal('PLAN_DAY'),
    reply: z.string().min(1).max(2000),
  }),
  z.object({
    intent: z.literal('LIST_TASKS'),
    reply: z.string().min(1).max(1000).optional(),
  }),
  z.object({
    intent: z.literal('LIST_REMINDERS'),
    reply: z.string().min(1).max(1000).optional(),
  }),
  z.object({
    intent: z.literal('CREATE_TASK'),
    reply: z.string().min(1).max(1000).optional(),
    task: z.object({
      title: z.string().trim().min(1).max(120),
      description: z.string().trim().max(1000).optional().nullable(),
      priority: prioritySchema,
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    }),
  }),
  z.object({
    intent: z.literal('COMPLETE_TASK'),
    reply: z.string().min(1).max(1000).optional(),
    taskId: z.string().trim().min(1),
    taskTitle: z.string().trim().min(1).max(120).optional(),
  }),
  z.object({
    intent: z.literal('CREATE_REMINDER'),
    reply: z.string().min(1).max(1000).optional(),
    reminder: z.object({
      title: z.string().trim().min(1).max(160),
      localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
      localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional().nullable(),
    }),
  }),
  z.object({
    intent: z.literal('RECORD_ACHIEVEMENT'),
    reply: z.string().min(1).max(1000).optional(),
    achievement: z.object({
      title: z.string().trim().min(1).max(160),
      description: z.string().trim().max(500).optional().nullable(),
    }),
  }),
  z.object({
    intent: z.literal('SAVE_MEMORY'),
    reply: z.string().min(1).max(1000).optional(),
    memory: z.object({
      content: z.string().trim().min(1).max(500),
    }),
  }),
  z.object({
    intent: z.literal('DRAFT_MESSAGE'),
    reply: z.string().min(1).max(1000).optional(),
    draft: z.string().min(1).max(2000),
  }),
  z.object({
    intent: z.literal('PAUSE_NOTIFICATIONS'),
    reply: z.string().min(1).max(1000).optional(),
    minutes: z.number().int().min(15).max(1440).optional().nullable(),
  }),
  z.object({
    intent: z.literal('CHECK_IN'),
    reply: z.string().min(1).max(1000).optional(),
  }),
  z.object({
    intent: z.literal('CHECK_OUT'),
    reply: z.string().min(1).max(1000).optional(),
  }),
]);

export type AiIntent = z.infer<typeof aiIntentSchema>;

/**
 * Neutralizes accidental Slack broadcast mentions in AI-generated text.
 */
export function sanitizeSlackMentions(text: string): string {
  return text
    .replace(/<!channel>/gi, '@channel')
    .replace(/<!here>/gi, '@here')
    .replace(/<!everyone>/gi, '@everyone');
}

function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? (fenced[1] ?? '').trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  return candidate.slice(start, end + 1);
}

/**
 * Parses and validates model output against the strict intent allowlist.
 * Returns null if output is malformed or unrecognized (caller asks for clarification).
 */
export function parseAiIntentOutput(rawText: string): AiIntent | null {
  const jsonStr = extractJsonObject(rawText);
  if (!jsonStr) return null;
  try {
    const parsed = JSON.parse(jsonStr) as unknown;
    const result = aiIntentSchema.safeParse(parsed);
    if (!result.success) return null;
    return result.data;
  } catch {
    return null;
  }
}
