import crypto from 'node:crypto';
import type { ModalView } from '@slack/types';
import type { TaskPriority, TaskStatus } from '../../modules/tasks/task.schema.js';
import {
  CALLBACK_CREATE_TASK_SUBMIT,
  CALLBACK_EDIT_TASK_SUBMIT,
} from '../blocks/tasks.blocks.js';

export interface TaskModalOptions {
  mode: 'create' | 'edit';
  taskId?: string;
  sourceKey?: string;
  initial?: {
    title?: string;
    description?: string | null;
    priority?: TaskPriority;
    status?: TaskStatus;
    dueAt?: Date | null;
  };
}

const PRIORITY_OPTIONS = [
  { text: { type: 'plain_text' as const, text: 'Low' }, value: 'LOW' },
  { text: { type: 'plain_text' as const, text: 'Medium' }, value: 'MEDIUM' },
  { text: { type: 'plain_text' as const, text: 'High' }, value: 'HIGH' },
];

const STATUS_OPTIONS = [
  { text: { type: 'plain_text' as const, text: 'Open' }, value: 'OPEN' },
  { text: { type: 'plain_text' as const, text: 'In progress' }, value: 'IN_PROGRESS' },
];

const ASSIGNED_PREFIX_RE = /^Assigned to:\s*([^\n]+)(?:\n\n?|\n|$)/i;

export function parseTaskAssignee(description: string | null | undefined): {
  assignee: string | null;
  body: string | null;
} {
  if (!description) return { assignee: null, body: null };
  const match = ASSIGNED_PREFIX_RE.exec(description);
  if (!match) return { assignee: null, body: description };
  const assignee = (match[1] ?? '').trim() || null;
  const rest = description.slice(match[0].length).trim();
  return { assignee, body: rest.length > 0 ? rest : null };
}

export function formatTaskDescriptionWithAssignee(
  assignee: string | null | undefined,
  body: string | null | undefined,
): string | null {
  const cleanAssignee = assignee?.trim() ?? '';
  const cleanBody = body?.trim() ?? '';
  if (cleanAssignee && cleanBody) {
    return `Assigned to: ${cleanAssignee}\n\n${cleanBody}`;
  }
  if (cleanAssignee) {
    return `Assigned to: ${cleanAssignee}`;
  }
  return cleanBody || null;
}

export function buildTaskModal(options: TaskModalOptions): ModalView {
  const isEdit = options.mode === 'edit';
  const { assignee: initialAssignee, body: initialBody } = parseTaskAssignee(
    options.initial?.description,
  );
  const priority = options.initial?.priority ?? 'MEDIUM';
  const initialPriority =
    PRIORITY_OPTIONS.find((o) => o.value === priority) ?? PRIORITY_OPTIONS[1]!;

  const status =
    options.initial?.status === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'OPEN';
  const initialStatus =
    STATUS_OPTIONS.find((o) => o.value === status) ?? STATUS_OPTIONS[0]!;

  const initialDueDate = options.initial?.dueAt
    ? options.initial.dueAt.toISOString().slice(0, 10)
    : undefined;

  const sourceKey = options.sourceKey ?? crypto.randomUUID();
  const privateMetadata = JSON.stringify(
    isEdit ? { taskId: options.taskId } : { sourceKey },
  );

  const blocks: ModalView['blocks'] = [
    {
      type: 'input',
      block_id: 'title_block',
      label: { type: 'plain_text', text: 'Title' },
      element: {
        type: 'plain_text_input',
        action_id: 'title',
        max_length: 120,
        ...(options.initial?.title ? { initial_value: options.initial.title } : {}),
      },
    },
    {
      type: 'input',
      block_id: 'assignee_block',
      optional: true,
      label: { type: 'plain_text', text: 'Assign to (optional)' },
      hint: { type: 'plain_text', text: 'Example: Me, @alex, or Design team' },
      element: {
        type: 'plain_text_input',
        action_id: 'assignee',
        max_length: 80,
        ...(initialAssignee ? { initial_value: initialAssignee } : {}),
      },
    },
    {
      type: 'input',
      block_id: 'description_block',
      optional: true,
      label: { type: 'plain_text', text: 'Description' },
      element: {
        type: 'plain_text_input',
        action_id: 'description',
        multiline: true,
        max_length: 900,
        ...(initialBody ? { initial_value: initialBody } : {}),
      },
    },
    {
      type: 'input',
      block_id: 'priority_block',
      label: { type: 'plain_text', text: 'Priority' },
      element: {
        type: 'static_select',
        action_id: 'priority',
        options: PRIORITY_OPTIONS,
        initial_option: initialPriority,
      },
    },
    {
      type: 'input',
      block_id: 'due_date_block',
      optional: true,
      label: { type: 'plain_text', text: 'Due date (optional, YYYY-MM-DD UTC)' },
      element: {
        type: 'datepicker',
        action_id: 'due_date',
        placeholder: { type: 'plain_text', text: 'Select a date' },
        ...(initialDueDate ? { initial_date: initialDueDate } : {}),
      },
    },
  ];

  if (isEdit) {
    blocks.push({
      type: 'input',
      block_id: 'status_block',
      label: { type: 'plain_text', text: 'Status' },
      element: {
        type: 'static_select',
        action_id: 'status',
        options: STATUS_OPTIONS,
        initial_option: initialStatus,
      },
    });
  }

  return {
    type: 'modal',
    callback_id: isEdit ? CALLBACK_EDIT_TASK_SUBMIT : CALLBACK_CREATE_TASK_SUBMIT,
    private_metadata: privateMetadata,
    title: { type: 'plain_text', text: isEdit ? 'Edit Task' : 'New Task' },
    submit: { type: 'plain_text', text: isEdit ? 'Save Changes' : 'Create Task' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks,
  };
}
