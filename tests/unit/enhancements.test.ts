import { describe, expect, it } from 'vitest';
import {
  ACTION_START_TASK,
  buildTasksSectionBlocks,
} from '../../src/slack/blocks/tasks.blocks.js';
import {
  ACTION_QUICK_CHECK_IN,
  ACTION_QUICK_CHECK_OUT,
  ACTION_TOGGLE_QUIET_MODE,
  buildHomeView,
} from '../../src/slack/views/home.view.js';
import {
  buildTaskModal,
  formatTaskDescriptionWithAssignee,
  parseTaskAssignee,
} from '../../src/slack/views/task.modal.js';

describe('task assignee helpers and Start action', () => {
  it('formats and parses assignee label cleanly in description', () => {
    const formatted = formatTaskDescriptionWithAssignee('@alex', 'Review PR #42');
    expect(formatted).toBe('Assigned to: @alex\n\nReview PR #42');

    expect(parseTaskAssignee(formatted)).toEqual({
      assignee: '@alex',
      body: 'Review PR #42',
    });
    expect(parseTaskAssignee('Assigned to: Me')).toEqual({
      assignee: 'Me',
      body: null,
    });
    expect(parseTaskAssignee('Plain description')).toEqual({
      assignee: null,
      body: 'Plain description',
    });
  });

  it('pre-fills assignee input when editing a task', () => {
    const modal = buildTaskModal({
      mode: 'edit',
      taskId: 't-1',
      initial: { title: 'Demo', description: 'Assigned to: @sam\n\nPrepare slides' },
    });
    const json = JSON.stringify(modal.blocks);
    expect(json).toContain('@sam');
    expect(json).toContain('Prepare slides');
  });

  it('shows Start button on OPEN tasks and hides it on IN_PROGRESS tasks', () => {
    const openBlocks = JSON.stringify(
      buildTasksSectionBlocks([
        {
          id: 't-1',
          title: 'Open task',
          description: null,
          status: 'OPEN',
          priority: 'MEDIUM',
          dueAt: null,
        },
      ]),
    );
    expect(openBlocks).toContain(ACTION_START_TASK);

    const inProgressBlocks = JSON.stringify(
      buildTasksSectionBlocks([
        {
          id: 't-2',
          title: 'Active task',
          description: null,
          status: 'IN_PROGRESS',
          priority: 'HIGH',
          dueAt: null,
        },
      ]),
    );
    expect(inProgressBlocks).not.toContain(ACTION_START_TASK);
  });
});

describe('App Home daily quick actions', () => {
  it('renders Check In, Check Out, and Quiet Mode toggle buttons with status', () => {
    const home = buildHomeView({
      preferredName: 'Omkar',
      onboarded: true,
      pendingTasks: 2,
      completedTasks: 1,
      upcomingReminders: 0,
      quietMode: false,
      aiEnabled: true,
      timezone: 'Asia/Kolkata',
      checkInStatus: { checkedIn: true, checkedOut: false },
    });
    const json = JSON.stringify(home.blocks);
    expect(json).toContain(ACTION_QUICK_CHECK_IN);
    expect(json).toContain(ACTION_QUICK_CHECK_OUT);
    expect(json).toContain(ACTION_TOGGLE_QUIET_MODE);
    expect(json).toContain('Checked In');
    expect(json).toContain('Pause Quiet Mode');
  });
});
