import { db } from '../../database/prisma.js';
import type { DbClient } from '../users/user.service.js';
import type { TaskPriority, TaskStatus } from './task.schema.js';

export interface TaskRecord {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
}

export async function createTaskRow(
  data: {
    userId: string;
    title: string;
    description: string | null;
    priority: TaskPriority;
    dueAt: Date | null;
  },
  client: DbClient = db,
) {
  return client.orm.public.Task.create({
    userId: data.userId,
    title: data.title,
    description: data.description,
    priority: data.priority,
    status: 'OPEN',
    dueAt: data.dueAt,
    completedAt: null,
  });
}

export async function findTaskByIdForOwner(
  userId: string,
  taskId: string,
  client: DbClient = db,
) {
  return client.orm.public.Task.where({ id: taskId, userId }).first();
}

export async function listTasksForOwner(
  userId: string,
  filters: { statuses?: TaskStatus[] | undefined; limit: number },
  client: DbClient = db,
) {
  let query = client.orm.public.Task.where({ userId });
  if (filters.statuses && filters.statuses.length > 0) {
    const allowed = filters.statuses;
    query = query.where((t) => t.status.in(allowed));
  }
  return query.orderBy((t) => t.createdAt.desc()).limit(filters.limit).all();
}

export async function updateTaskForOwner(
  userId: string,
  taskId: string,
  patch: {
    title?: string | undefined;
    description?: string | null | undefined;
    priority?: TaskPriority | undefined;
    status?: 'OPEN' | 'IN_PROGRESS' | undefined;
    dueAt?: Date | null | undefined;
  },
  client: DbClient = db,
) {
  const data: Record<string, unknown> = {};
  if (patch.title !== undefined) data['title'] = patch.title;
  if (patch.description !== undefined) data['description'] = patch.description;
  if (patch.priority !== undefined) data['priority'] = patch.priority;
  if (patch.status !== undefined) data['status'] = patch.status;
  if (patch.dueAt !== undefined) data['dueAt'] = patch.dueAt;

  return client.orm.public.Task.where({ id: taskId, userId }).updateFirst(data);
}

/**
 * Atomic transition to COMPLETED: only updates when current status is OPEN or IN_PROGRESS.
 * Returns null if task doesn't exist, belongs to another user, or is already terminal.
 */
export async function transitionTaskToCompleted(
  userId: string,
  taskId: string,
  completedAt: Date,
  client: DbClient = db,
) {
  return client.orm.public.Task.where({ id: taskId, userId })
    .where((t) => t.status.in(['OPEN', 'IN_PROGRESS']))
    .updateFirst({
      status: 'COMPLETED',
      completedAt,
    });
}

/**
 * Atomic transition to CANCELLED: only updates when current status is OPEN or IN_PROGRESS.
 * Returns null if task doesn't exist, belongs to another user, or is already terminal.
 */
export async function transitionTaskToCancelled(
  userId: string,
  taskId: string,
  client: DbClient = db,
) {
  return client.orm.public.Task.where({ id: taskId, userId })
    .where((t) => t.status.in(['OPEN', 'IN_PROGRESS']))
    .updateFirst({
      status: 'CANCELLED',
    });
}
