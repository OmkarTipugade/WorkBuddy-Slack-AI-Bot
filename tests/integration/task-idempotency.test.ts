import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VerifiedActor } from '../../src/shared/authorization.js';

type StoredTask = {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  dueAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
};

type StoredAction = {
  userId: string;
  sourceKey: string;
  payload: { taskId: string };
};

const tasks = new Map<string, StoredTask>();
const pendingActions = new Map<string, StoredAction>();
let seq = 0;

function makeTaskQuery(filter: { id?: string; userId?: string }) {
  let allowedStatuses: string[] | null = null;
  const q = {
    where: (arg: unknown) => {
      if (typeof arg === 'function') {
        const proxy = {
          status: {
            in: (vals: string[]) => {
              allowedStatuses = vals;
              return true;
            },
          },
        };
        arg(proxy);
      }
      return q;
    },
    orderBy: () => q,
    limit: () => q,
    first: async () => {
      for (const t of tasks.values()) {
        if (filter.id && t.id !== filter.id) continue;
        if (filter.userId && t.userId !== filter.userId) continue;
        if (allowedStatuses && !allowedStatuses.includes(t.status)) continue;
        return t;
      }
      return null;
    },
    all: async () => {
      return [...tasks.values()].filter((t) => {
        if (filter.userId && t.userId !== filter.userId) return false;
        if (allowedStatuses && !allowedStatuses.includes(t.status)) return false;
        return true;
      });
    },
    updateFirst: async (patch: Partial<StoredTask>) => {
      for (const [id, t] of tasks.entries()) {
        if (filter.id && t.id !== filter.id) continue;
        if (filter.userId && t.userId !== filter.userId) continue;
        if (allowedStatuses && !allowedStatuses.includes(t.status)) continue;
        const updated = { ...t, ...patch };
        tasks.set(id, updated);
        return updated;
      }
      return null;
    },
  };
  return q;
}

const mockClient: {
  orm: {
    public: {
      Task: {
        create: (data: Omit<StoredTask, 'id' | 'createdAt'>) => Promise<StoredTask>;
        where: (filter: { id?: string; userId?: string }) => ReturnType<typeof makeTaskQuery>;
      };
      PendingAction: {
        where: (filter: { userId: string; sourceKey: string }) => {
          first: () => Promise<StoredAction | null>;
        };
        create: (data: StoredAction) => Promise<StoredAction>;
      };
    };
  };
  transaction: <T>(fn: (tx: typeof mockClient) => Promise<T>) => Promise<T>;
} = {
  orm: {
    public: {
      Task: {
        create: async (data) => {
          seq += 1;
          const row: StoredTask = {
            ...data,
            id: `task-${seq}`,
            createdAt: new Date(),
          };
          tasks.set(row.id, row);
          return row;
        },
        where: (filter) => makeTaskQuery(filter),
      },
      PendingAction: {
        where: (filter) => ({
          first: async () =>
            pendingActions.get(`${filter.userId}:${filter.sourceKey}`) ?? null,
        }),
        create: async (data) => {
          pendingActions.set(`${data.userId}:${data.sourceKey}`, data);
          return data;
        },
      },
    },
  },
  transaction: async (fn) => fn(mockClient),
};

vi.mock('../../src/database/prisma.js', () => ({
  db: mockClient,
}));

const { createTask, completeTask, cancelTask, updateTask, listTasks } = await import(
  '../../src/modules/tasks/task.service.js'
);

const alice: VerifiedActor = {
  workspaceId: 'ws-1',
  userId: 'user-alice',
  slackTeamId: 'T1',
  slackUserId: 'U_ALICE',
};

const bob: VerifiedActor = {
  workspaceId: 'ws-1',
  userId: 'user-bob',
  slackTeamId: 'T1',
  slackUserId: 'U_BOB',
};

describe('task service idempotency and ownership', () => {
  beforeEach(() => {
    tasks.clear();
    pendingActions.clear();
    seq = 0;
  });

  it('creates only one task for duplicate sourceKey submissions', async () => {
    const first = await createTask(alice, {
      title: 'Prepare demo',
      priority: 'HIGH',
      sourceKey: 'submit-once-1',
    });
    const duplicate = await createTask(alice, {
      title: 'Prepare demo',
      priority: 'HIGH',
      sourceKey: 'submit-once-1',
    });

    expect(duplicate.id).toBe(first.id);
    expect(tasks.size).toBe(1);
  });

  it('prevents another user from viewing, editing, completing, or cancelling a task', async () => {
    const task = await createTask(alice, { title: 'Private task' });

    const bobTasks = await listTasks(bob);
    expect(bobTasks).toHaveLength(0);

    await expect(updateTask(bob, task.id, { title: 'Hacked' })).rejects.toThrow(/Task not found/);
    await expect(completeTask(bob, task.id)).rejects.toThrow(/Task not found/);
    await expect(cancelTask(bob, task.id)).rejects.toThrow(/Task not found/);
  });

  it('completes a task once and treats repeated completion as idempotent', async () => {
    const task = await createTask(alice, { title: 'Finish Phase 3' });

    const first = await completeTask(alice, task.id);
    expect(first.status).toBe('COMPLETED');
    expect(first.completedAt).toBeInstanceOf(Date);

    const second = await completeTask(alice, task.id);
    expect(second.status).toBe('COMPLETED');
    expect(second.completedAt?.getTime()).toBe(first.completedAt?.getTime());

    await expect(updateTask(alice, task.id, { title: 'Edit after done' })).rejects.toThrow(
      /completed or cancelled/i,
    );
    await expect(cancelTask(alice, task.id)).rejects.toThrow(/Completed tasks cannot be cancelled/i);
  });
});
