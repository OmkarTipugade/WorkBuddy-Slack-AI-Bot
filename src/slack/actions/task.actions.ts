import type { App } from '@slack/bolt';
import {
  cancelTask,
  completeTask,
  createTask,
  getTaskById,
  startTask,
  updateTask,
} from '../../modules/tasks/task.service.js';
import { getUserWithWorkspace } from '../../modules/users/user.service.js';
import {
  assertAllowedWorkspace,
  assertVerifiedSlackUser,
  type VerifiedActor,
} from '../../shared/authorization.js';
import { AppError, ValidationError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import {
  ACTION_CANCEL_TASK,
  ACTION_COMPLETE_TASK,
  ACTION_EDIT_TASK,
  ACTION_OPEN_CREATE_TASK,
  ACTION_START_TASK,
  CALLBACK_CREATE_TASK_SUBMIT,
  CALLBACK_EDIT_TASK_SUBMIT,
} from '../blocks/tasks.blocks.js';
import { publishHomeView as refreshHomeView } from './preferences.actions.js';
import {
  buildTaskModal,
  formatTaskDescriptionWithAssignee,
} from '../views/task.modal.js';

async function resolveActor(
  teamIdRaw: string | undefined,
  userIdRaw: string | undefined,
  allowedTeamId: string | undefined,
): Promise<VerifiedActor> {
  const slackTeamId = assertAllowedWorkspace(teamIdRaw, allowedTeamId);
  const slackUserId = assertVerifiedSlackUser(userIdRaw);
  const { workspace, user } = await getUserWithWorkspace(slackTeamId, slackUserId);
  return {
    workspaceId: workspace.id,
    userId: user.id,
    slackTeamId,
    slackUserId,
  };
}

export function registerTaskHandlers(
  app: App,
  options: { allowedTeamId?: string | undefined; logger: Logger },
): void {
  app.action(ACTION_OPEN_CREATE_TASK, async ({ ack, body, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string }; trigger_id?: string };
      assertAllowedWorkspace(b.team?.id, options.allowedTeamId);
      assertVerifiedSlackUser(b.user.id);
      if (!b.trigger_id) return;

      await client.views.open({
        trigger_id: b.trigger_id,
        view: buildTaskModal({ mode: 'create' }),
      });
    } catch (err) {
      options.logger.error('Failed to open create task modal', { err });
    }
  });

  app.action(ACTION_EDIT_TASK, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string }; trigger_id?: string };
      const act = action as { value?: string };
      if (!b.trigger_id || !act.value) return;

      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      const task = await getTaskById(actor, act.value);

      await client.views.open({
        trigger_id: b.trigger_id,
        view: buildTaskModal({
          mode: 'edit',
          taskId: task.id,
          initial: {
            title: task.title,
            description: task.description,
            priority: task.priority,
            status: task.status,
            dueAt: task.dueAt,
          },
        }),
      });
    } catch (err) {
      options.logger.error('Failed to open edit task modal', { err });
    }
  });

  app.action(ACTION_START_TASK, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;

      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      await startTask(actor, act.value);
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to start task', { err });
    }
  });

  app.action(ACTION_COMPLETE_TASK, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;

      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      await completeTask(actor, act.value);
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to complete task', { err });
    }
  });

  app.action(ACTION_CANCEL_TASK, async ({ ack, body, action, client }) => {
    await ack();
    try {
      const b = body as { team?: { id?: string } | null; user: { id: string } };
      const act = action as { value?: string };
      if (!act.value) return;

      const actor = await resolveActor(b.team?.id, b.user.id, options.allowedTeamId);
      await cancelTask(actor, act.value);
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to cancel task', { err });
    }
  });

  app.view(CALLBACK_CREATE_TASK_SUBMIT, async ({ ack, body, view, client }) => {
    try {
      const actor = await resolveActor(body.team?.id, body.user.id, options.allowedTeamId);
      const values = view.state.values;
      const title = values['title_block']?.['title']?.value ?? '';
      const assignee = values['assignee_block']?.['assignee']?.value ?? null;
      const bodyText = values['description_block']?.['description']?.value ?? null;
      const description = formatTaskDescriptionWithAssignee(assignee, bodyText);
      const priority = values['priority_block']?.['priority']?.selected_option?.value ?? 'MEDIUM';
      const dueDate = values['due_date_block']?.['due_date']?.selected_date ?? null;

      let sourceKey: string | undefined;
      if (view.private_metadata) {
        try {
          const meta = JSON.parse(view.private_metadata) as { sourceKey?: string };
          sourceKey = meta.sourceKey;
        } catch {
          sourceKey = undefined;
        }
      }

      await createTask(actor, {
        title,
        description,
        priority: priority as 'LOW' | 'MEDIUM' | 'HIGH',
        dueAt: dueDate,
        ...(sourceKey ? { sourceKey } : {}),
      });

      await ack();
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to create task from modal', { err });
      const msg =
        err instanceof ValidationError || err instanceof AppError
          ? err.message
          : 'Could not save task right now. Please try again.';
      await ack({
        response_action: 'errors',
        errors: { title_block: msg },
      });
    }
  });

  app.view(CALLBACK_EDIT_TASK_SUBMIT, async ({ ack, body, view, client }) => {
    try {
      const actor = await resolveActor(body.team?.id, body.user.id, options.allowedTeamId);
      const meta = JSON.parse(view.private_metadata || '{}') as { taskId?: string };
      if (!meta.taskId) {
        await ack({
          response_action: 'errors',
          errors: { title_block: 'This task reference has expired. Please reopen it.' },
        });
        return;
      }

      const values = view.state.values;
      const title = values['title_block']?.['title']?.value ?? '';
      const assignee = values['assignee_block']?.['assignee']?.value ?? null;
      const bodyText = values['description_block']?.['description']?.value ?? null;
      const description = formatTaskDescriptionWithAssignee(assignee, bodyText);
      const priority = values['priority_block']?.['priority']?.selected_option?.value ?? 'MEDIUM';
      const status = values['status_block']?.['status']?.selected_option?.value ?? 'OPEN';
      const dueDate = values['due_date_block']?.['due_date']?.selected_date ?? null;

      await updateTask(actor, meta.taskId, {
        title,
        description,
        priority: priority as 'LOW' | 'MEDIUM' | 'HIGH',
        status: status as 'OPEN' | 'IN_PROGRESS',
        dueAt: dueDate,
      });

      await ack();
      await refreshHomeView(client, actor.slackTeamId, actor.slackUserId);
    } catch (err) {
      options.logger.error('Failed to edit task from modal', { err });
      const msg =
        err instanceof ValidationError || err instanceof AppError
          ? err.message
          : 'Could not update task right now. Please try again.';
      await ack({
        response_action: 'errors',
        errors: { title_block: msg },
      });
    }
  });
}
