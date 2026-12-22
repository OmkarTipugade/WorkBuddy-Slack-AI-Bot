import { z } from 'zod';

export const taskStatusSchema = z.enum(['OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const taskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

const optionalDueDateSchema = z
  .union([z.date(), z.string().trim().min(1), z.null(), z.undefined()])
  .transform((val, ctx): Date | null => {
    if (val === null || val === undefined) return null;
    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'Invalid due date' });
        return z.NEVER;
      }
      return val;
    }
    // Accept YYYY-MM-DD (interpreted as end of day UTC) or full ISO datetime string.
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(val) ? `${val}T23:59:59.000Z` : val;
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({ code: 'custom', message: 'Use YYYY-MM-DD or a valid ISO date' });
      return z.NEVER;
    }
    return parsed;
  });

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Task title is required')
    .max(120, 'Task title must be 120 characters or fewer'),
  description: z
    .string()
    .trim()
    .max(1000, 'Description must be 1000 characters or fewer')
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  priority: taskPrioritySchema.default('MEDIUM'),
  dueAt: optionalDueDateSchema.optional(),
  sourceKey: z.string().trim().min(1).max(128).optional(),
});

export type CreateTaskInput = z.input<typeof createTaskSchema>;
export type ParsedCreateTaskInput = z.output<typeof createTaskSchema>;

export const updateTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Task title is required')
    .max(120, 'Task title must be 120 characters or fewer')
    .optional(),
  description: z
    .string()
    .trim()
    .max(1000, 'Description must be 1000 characters or fewer')
    .optional()
    .nullable()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
  priority: taskPrioritySchema.optional(),
  status: z.enum(['OPEN', 'IN_PROGRESS']).optional(),
  dueAt: optionalDueDateSchema.optional(),
});

export type UpdateTaskInput = z.input<typeof updateTaskSchema>;
export type ParsedUpdateTaskInput = z.output<typeof updateTaskSchema>;

export const completeTaskSchema = z.object({
  taskId: z.string().trim().min(1, 'Task ID is required'),
});

export const listTasksSchema = z.object({
  statuses: z.array(taskStatusSchema).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

export type ListTasksFilters = z.input<typeof listTasksSchema>;
