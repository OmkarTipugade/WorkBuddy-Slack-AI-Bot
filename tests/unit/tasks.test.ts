import { describe, expect, it } from 'vitest';
import {
  createTaskSchema,
  listTasksSchema,
  updateTaskSchema,
} from '../../src/modules/tasks/task.schema.js';
import {
  ACTION_CANCEL_TASK,
  ACTION_COMPLETE_TASK,
  ACTION_EDIT_TASK,
  ACTION_OPEN_CREATE_TASK,
  buildTasksSectionBlocks,
  CALLBACK_CREATE_TASK_SUBMIT,
  CALLBACK_EDIT_TASK_SUBMIT,
} from '../../src/slack/blocks/tasks.blocks.js';
import { buildTaskModal } from '../../src/slack/views/task.modal.js';

describe('task schemas', () => {
  it('validates createTaskSchema with defaults and parses YYYY-MM-DD dates', () => {
    const parsed = createTaskSchema.parse({
      title: '  Ship Phase 3  ',
      dueAt: '2026-12-31',
    });

    expect(parsed.title).toBe('Ship Phase 3');
    expect(parsed.description).toBeNull();
    expect(parsed.priority).toBe('MEDIUM');
    expect(parsed.dueAt).toBeInstanceOf(Date);
    expect(parsed.dueAt?.toISOString()).toBe('2026-12-31T23:59:59.000Z');
  });

  it('rejects empty title, invalid priority, and invalid due date', () => {
    expect(createTaskSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'Valid', priority: 'URGENT' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'Valid', dueAt: 'not-a-date' }).success).toBe(false);
  });

  it('validates updateTaskSchema and rejects terminal statuses', () => {
    expect(updateTaskSchema.safeParse({ status: 'IN_PROGRESS' }).success).toBe(true);
    expect(updateTaskSchema.safeParse({ status: 'COMPLETED' }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ status: 'CANCELLED' }).success).toBe(false);
  });

  it('defaults listTasksSchema limit safely', () => {
    const parsed = listTasksSchema.parse({});
    expect(parsed.limit).toBe(20);
    expect(listTasksSchema.safeParse({ limit: 100 }).success).toBe(false);
  });
});

describe('task Block Kit views', () => {
  it('renders empty state with New Task button', () => {
    const blocks = buildTasksSectionBlocks([], 'Asia/Kolkata');
    const json = JSON.stringify(blocks);
    expect(json).toContain(ACTION_OPEN_CREATE_TASK);
    expect(json).toContain('No active tasks yet');
  });

  it('renders active tasks with Complete, Edit, and Cancel buttons and completed list', () => {
    const blocks = buildTasksSectionBlocks(
      [
        {
          id: 'task-1',
          title: 'Write docs',
          description: 'Finish README',
          status: 'OPEN',
          priority: 'HIGH',
          dueAt: new Date('2026-12-30T12:00:00Z'),
        },
        {
          id: 'task-2',
          title: 'Setup DB',
          description: null,
          status: 'COMPLETED',
          priority: 'LOW',
          dueAt: null,
        },
      ],
      'Asia/Kolkata',
    );
    const json = JSON.stringify(blocks);
    expect(json).toContain('Write docs');
    expect(json).toContain(ACTION_COMPLETE_TASK);
    expect(json).toContain(ACTION_EDIT_TASK);
    expect(json).toContain(ACTION_CANCEL_TASK);
    expect(json).toContain('Recently completed');
    expect(json).toContain('Setup DB');
  });

  it('builds create and edit modals with proper callback IDs and sourceKey', () => {
    const createModal = buildTaskModal({ mode: 'create', sourceKey: 'src-123' });
    expect(createModal.callback_id).toBe(CALLBACK_CREATE_TASK_SUBMIT);
    expect(createModal.private_metadata).toContain('src-123');

    const editModal = buildTaskModal({
      mode: 'edit',
      taskId: 'task-1',
      initial: { title: 'My task', priority: 'HIGH', status: 'IN_PROGRESS' },
    });
    expect(editModal.callback_id).toBe(CALLBACK_EDIT_TASK_SUBMIT);
    expect(editModal.private_metadata).toContain('task-1');
  });
});
