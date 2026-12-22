import { db } from '../../database/prisma.js';
import type { VerifiedActor } from '../../shared/authorization.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';
import {
  createTaskRow,
  findTaskByIdForOwner,
  listTasksForOwner,
  transitionTaskToCancelled,
  transitionTaskToCompleted,
  updateTaskForOwner,
} from './task.repository.js';
import {
  completeTaskSchema,
  createTaskSchema,
  listTasksSchema,
  updateTaskSchema,
  type CreateTaskInput,
  type ListTasksFilters,
  type UpdateTaskInput,
} from './task.schema.js';

const ACTION_EXPIRY_MS = 24 * 60 * 60 * 1000;

export async function createTask(actor: VerifiedActor, rawInput: CreateTaskInput) {
  const parsed = createTaskSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }
  const input = parsed.data;

  if (!input.sourceKey) {
    return createTaskRow({
      userId: actor.userId,
      title: input.title,
      description: input.description ?? null,
      priority: input.priority,
      dueAt: input.dueAt ?? null,
    });
  }

  // Single-use idempotent submission using PendingAction unique(userId, sourceKey).
  return db.transaction(async (tx) => {
    const existingAction = await tx.orm.public.PendingAction.where({
      userId: actor.userId,
      sourceKey: input.sourceKey!,
    }).first();

    if (existingAction) {
      const payload = existingAction.payload as { taskId?: string } | null;
      if (payload?.taskId) {
        const existingTask = await findTaskByIdForOwner(actor.userId, payload.taskId, tx);
        if (existingTask) return existingTask;
      }
      throw new ConflictError('Duplicate task submission already processed');
    }

    const task = await createTaskRow(
      {
        userId: actor.userId,
        title: input.title,
        description: input.description ?? null,
        priority: input.priority,
        dueAt: input.dueAt ?? null,
      },
      tx,
    );

    await tx.orm.public.PendingAction.create({
      userId: actor.userId,
      type: 'CREATE_TASK',
      payload: { taskId: task.id },
      status: 'CONFIRMED',
      expiresAt: new Date(Date.now() + ACTION_EXPIRY_MS),
      sourceKey: input.sourceKey!,
    });

    return task;
  });
}

export async function listTasks(actor: VerifiedActor, rawFilters: ListTasksFilters = {}) {
  const parsed = listTasksSchema.safeParse(rawFilters);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }
  return listTasksForOwner(actor.userId, parsed.data);
}

export async function getTaskById(actor: VerifiedActor, taskId: string) {
  const task = await findTaskByIdForOwner(actor.userId, taskId);
  if (!task) {
    throw new NotFoundError('Task not found');
  }
  return task;
}

export async function updateTask(
  actor: VerifiedActor,
  taskId: string,
  rawInput: UpdateTaskInput,
) {
  const parsed = updateTaskSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }

  const existing = await findTaskByIdForOwner(actor.userId, taskId);
  if (!existing) {
    throw new NotFoundError('Task not found');
  }
  if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
    throw new ConflictError('Cannot edit a completed or cancelled task');
  }

  const updated = await updateTaskForOwner(actor.userId, taskId, parsed.data);
  if (!updated) {
    throw new NotFoundError('Task not found');
  }
  return updated;
}

export async function completeTask(actor: VerifiedActor, taskId: string) {
  const parsed = completeTaskSchema.safeParse({ taskId });
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }

  const completed = await transitionTaskToCompleted(actor.userId, parsed.data.taskId, new Date());
  if (completed) return completed;

  const existing = await findTaskByIdForOwner(actor.userId, parsed.data.taskId);
  if (!existing) {
    throw new NotFoundError('Task not found');
  }
  if (existing.status === 'COMPLETED') {
    return existing; // Idempotent: already completed.
  }
  throw new ConflictError('Cancelled tasks cannot be completed');
}

export async function startTask(actor: VerifiedActor, taskId: string) {
  const parsed = completeTaskSchema.safeParse({ taskId });
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }

  const existing = await findTaskByIdForOwner(actor.userId, parsed.data.taskId);
  if (!existing) {
    throw new NotFoundError('Task not found');
  }
  if (existing.status === 'IN_PROGRESS') {
    return existing;
  }
  if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
    throw new ConflictError('Cannot start a completed or cancelled task');
  }

  const updated = await updateTaskForOwner(actor.userId, parsed.data.taskId, {
    status: 'IN_PROGRESS',
  });
  return updated ?? existing;
}

export async function cancelTask(actor: VerifiedActor, taskId: string) {
  const parsed = completeTaskSchema.safeParse({ taskId });
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues.map((i) => i.message).join('; '));
  }

  const cancelled = await transitionTaskToCancelled(actor.userId, parsed.data.taskId);
  if (cancelled) return cancelled;

  const existing = await findTaskByIdForOwner(actor.userId, parsed.data.taskId);
  if (!existing) {
    throw new NotFoundError('Task not found');
  }
  if (existing.status === 'CANCELLED') {
    return existing; // Idempotent: already cancelled.
  }
  throw new ConflictError('Completed tasks cannot be cancelled');
}
