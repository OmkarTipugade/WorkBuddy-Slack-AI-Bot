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
  it('shows only Check Out with timestamp when currently checked in', () => {
    const home = buildHomeView({
      preferredName: 'Omkar',
      onboarded: true,
      pendingTasks: 2,
      completedTasks: 1,
      upcomingReminders: 0,
      quietMode: false,
      aiEnabled: true,
      timezone: 'Asia/Kolkata',
      checkInStatus: {
        checkedIn: true,
        checkedOut: false,
        isCurrentlyCheckedIn: true,
        lastCheckInAt: '2026-12-23T03:30:00.000Z',
        lastCheckOutAt: null,
      },
    });
    const json = JSON.stringify(home.blocks);
    expect(json).not.toContain(ACTION_QUICK_CHECK_IN);
    expect(json).toContain(ACTION_QUICK_CHECK_OUT);
    expect(json).toContain(ACTION_TOGGLE_QUIET_MODE);
    expect(json).toContain('Checked in at');
    expect(json).toContain('9:00');
  });

  it('shows only Check In with last checkout timestamp after checking out', () => {
    const home = buildHomeView({
      preferredName: 'Omkar',
      onboarded: true,
      pendingTasks: 2,
      completedTasks: 1,
      upcomingReminders: 0,
      quietMode: false,
      aiEnabled: true,
      timezone: 'Asia/Kolkata',
      checkInStatus: {
        checkedIn: true,
        checkedOut: true,
        isCurrentlyCheckedIn: false,
        lastCheckInAt: '2026-12-23T03:30:00.000Z',
        lastCheckOutAt: '2026-12-23T12:30:00.000Z',
      },
    });
    const json = JSON.stringify(home.blocks);
    expect(json).toContain(ACTION_QUICK_CHECK_IN);
    expect(json).not.toContain(ACTION_QUICK_CHECK_OUT);
    expect(json).toContain('Checked out at');
    expect(json).toContain('6:00');
  });
});
