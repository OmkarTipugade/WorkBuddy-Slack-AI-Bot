import type { PgBoss } from 'pg-boss';
import type { KnownBlock } from '@slack/types';
import {
  parseAiIntentOutput,
  sanitizeSlackMentions,
} from '../ai/intent.schema.js';
import type { AIProvider } from '../ai/provider.interface.js';
import { buildSystemPrompt } from '../ai/system-prompt.js';
import { db } from '../database/prisma.js';
import {
  getTodayCheckInStatus,
  recordManualCheckIn,
} from '../modules/check-ins/check-in.service.js';
import {
  loadRecentConversationContext,
  recordConversationMessage,
} from '../modules/conversations/conversation.service.js';
import { createPendingProposal } from '../modules/pending-actions/pending-action.service.js';
import { listUpcomingRemindersForOwner } from '../modules/reminders/reminder.repository.js';
import { formatLocalDateTime, getLocalDateString } from '../shared/time.js';
import type { Logger } from '../shared/logger.js';
import { buildConfirmationBlocks } from '../slack/blocks/conversation.blocks.js';
import {
  deliverSlackMessageOnce,
  type SlackPostMessageClient,
} from '../slack/delivery.service.js';
import { QUEUE_DM_REPLY, type DmReplyJobPayload } from './queue.js';

function getLocalTimeHHMM(instant: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(instant);
  } catch {
    return instant.toISOString().slice(11, 16);
  }
}

export async function handleConversationJob(
  data: DmReplyJobPayload,
  deps: {
    aiProvider: AIProvider | null;
    slackClient: SlackPostMessageClient;
    logger: Logger;
  },
): Promise<void> {
  const user = await db.orm.public.User.where({ id: data.userId }).first();
  if (!user || user.deletedAt !== null) {
    deps.logger.info('Skipping DM reply for missing or deleted user', { userId: data.userId });
    return;
  }

  const pref = await db.orm.public.UserPreference.where({ userId: user.id }).first();
  const hasAiConsent = Boolean(pref?.aiConsentAt);

  const send = async (text: string, blocks?: KnownBlock[]) => {
    const safeText = sanitizeSlackMentions(text);
    return deliverSlackMessageOnce({
      userId: user.id,
      deliveryKey: data.deliveryKey,
      channelId: data.channelId,
      text: safeText,
      ...(blocks ? { blocks } : {}),
      slackClient: deps.slackClient,
      logger: deps.logger,
    });
  };

  if (!hasAiConsent) {
    await send(
      "Hi! I'm WorkBuddy. AI replies are currently turned off for your account — you can still manage tasks and reminders directly from my *Home* tab, or enable AI processing in *Settings & Privacy*.",
    );
    return;
  }

  if (!deps.aiProvider) {
    await send(
      "Hi! I'm WorkBuddy. My AI service isn't configured right now, but you can still create tasks and reminders directly from my *Home* tab.",
    );
    return;
  }

  const timezone = pref?.timezone ?? 'UTC';
  const activeTasks = await db.orm.public.Task.where({ userId: user.id })
    .where((t) => t.status.in(['OPEN', 'IN_PROGRESS']))
    .orderBy((t) => t.createdAt.desc())
    .limit(15)
    .all();

  const completedTasks = await db.orm.public.Task.where({ userId: user.id })
    .where((t) => t.status.eq('COMPLETED'))
    .orderBy((t) => t.completedAt.desc())
    .limit(10)
    .all();

  const history = await loadRecentConversationContext(user.id, 10);
  await recordConversationMessage({
    userId: user.id,
    role: 'USER',
    body: data.text,
    slackMessageTs: data.messageTs,
  });

  const now = new Date();
  const localDate = getLocalDateString(now, timezone);
  const checkInStatus = await getTodayCheckInStatus(user.id, localDate);
  const upcomingReminders = await listUpcomingRemindersForOwner(user.id, 15);
  const systemPrompt = buildSystemPrompt({
    preferredName: user.preferredName,
    timezone,
    currentLocalDate: localDate,
    currentLocalTime: getLocalTimeHHMM(now, timezone),
    activeTasks: activeTasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
    })),
    completedTasks: completedTasks.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      priority: t.priority,
    })),
    upcomingReminders: upcomingReminders.map((r) => ({
      id: r.id,
      title: r.title,
      when: `${formatLocalDateTime(r.dueAt, r.timezone)} (${r.timezone})`,
    })),
    checkInStatus,
  });

  let rawText: string;
  try {
    const completion = await deps.aiProvider.complete({
      messages: [
        { role: 'system', content: systemPrompt },
        ...history,
        { role: 'user', content: data.text },
      ],
    });
    rawText = completion.rawText;
  } catch (err) {
    deps.logger.error('AI provider error during DM conversation', { err });
    await send(
      "I'm having trouble reaching my AI brain right now. You can still use my *Home* tab to manage tasks and reminders, or try sending that again in a moment.",
    );
    return;
  }

  const intent = parseAiIntentOutput(rawText);
  if (!intent) {
    deps.logger.warn('Could not parse structured AI intent; sending clarification');
    await send(
      "I'm not quite sure how to help with that yet. Could you rephrase, or use the *Home* tab buttons to create tasks and reminders?",
    );
    return;
  }

  let replyText = '';
  let blocks: KnownBlock[] | undefined;

  switch (intent.intent) {
    case 'CHAT':
    case 'PLAN_DAY': {
      replyText = intent.reply;
      break;
    }

    case 'LIST_TASKS': {
      if (activeTasks.length === 0) {
        replyText = "You don't have any active tasks right now. Want to add one from the *Home* tab?";
      } else {
        const lines = activeTasks
          .slice(0, 10)
          .map((t) => `• *${t.title}* (${t.priority}, ${t.status})`);
        replyText = `${intent.reply ?? 'Here are your active tasks:'}\n${lines.join('\n')}`;
      }
      break;
    }

    case 'LIST_REMINDERS': {
      if (upcomingReminders.length === 0) {
        replyText = "You don't have any upcoming reminders scheduled. Click *New Reminder* on my *Home* tab or ask me to set one!";
      } else {
        const lines = upcomingReminders
          .slice(0, 10)
          .map((r) => `• *${r.title}* — ${formatLocalDateTime(r.dueAt, r.timezone)} (${r.timezone})`);
        replyText = `${intent.reply ?? 'Here are your upcoming reminders:'}\n${lines.join('\n')}`;
      }
      break;
    }

    case 'DRAFT_MESSAGE': {
      replyText = `${intent.reply ?? 'Here is a private draft (not sent to anyone):'}\n\n>${sanitizeSlackMentions(intent.draft).replace(/\n/g, '\n>')}`;
      break;
    }

    case 'CREATE_TASK': {
      const proposal = await createPendingProposal({
        userId: user.id,
        type: 'CREATE_TASK',
        payload: {
          title: intent.task.title,
          description: intent.task.description ?? null,
          priority: intent.task.priority,
          dueDate: intent.task.dueDate ?? null,
        },
        sourceKey: `ai:${data.deliveryKey}:create-task`,
      });
      const due = intent.task.dueDate ? ` (due ${intent.task.dueDate})` : '';
      replyText = `Confirm creating task: ${intent.task.title}`;
      blocks = buildConfirmationBlocks({
        actionId: proposal.id,
        confirmLabel: 'Create Task',
        summary: `Should I create this task?\n• *Title:* ${intent.task.title}\n• *Priority:* ${intent.task.priority}${due}`,
      });
      break;
    }

    case 'COMPLETE_TASK': {
      const owned = activeTasks.find((t) => t.id === intent.taskId);
      if (!owned) {
        replyText = "I couldn't find that task in your active task list. Open the *Home* tab to complete tasks directly.";
        break;
      }
      const proposal = await createPendingProposal({
        userId: user.id,
        type: 'COMPLETE_TASK',
        payload: { taskId: owned.id, title: owned.title },
        sourceKey: `ai:${data.deliveryKey}:complete-task`,
      });
      replyText = `Confirm completing task: ${owned.title}`;
      blocks = buildConfirmationBlocks({
        actionId: proposal.id,
        confirmLabel: 'Mark Complete',
        summary: `Should I mark *${owned.title}* as completed?`,
      });
      break;
    }

    case 'CREATE_REMINDER': {
      if (!intent.reminder.localDate || !intent.reminder.localTime) {
        replyText =
          intent.reply ??
          `When should I remind you about *${intent.reminder.title}*? Please include a date and time (e.g. tomorrow at 10:00 in ${timezone}).`;
        break;
      }
      const proposal = await createPendingProposal({
        userId: user.id,
        type: 'CREATE_REMINDER',
        payload: {
          title: intent.reminder.title,
          localDate: intent.reminder.localDate,
          localTime: intent.reminder.localTime,
          timezone,
        },
        sourceKey: `ai:${data.deliveryKey}:create-reminder`,
      });
      replyText = `Confirm scheduling reminder: ${intent.reminder.title}`;
      blocks = buildConfirmationBlocks({
        actionId: proposal.id,
        confirmLabel: 'Schedule Reminder',
        summary: `Should I schedule this reminder?\n• *Title:* ${intent.reminder.title}\n• *When:* ${intent.reminder.localDate} ${intent.reminder.localTime} (${timezone})`,
      });
      break;
    }

    case 'CHECK_IN': {
      const result = await recordManualCheckIn({
        userId: user.id,
        kind: 'MORNING',
        localDate,
      });
      if (result.skipped) {
        const lastIn = result.state.lastCheckInAt
          ? formatLocalDateTime(new Date(result.state.lastCheckInAt), timezone)
          : 'earlier today';
        replyText = `You're already checked in (at *${lastIn}*). Let me know when you're ready to check out!`;
      } else {
        const when = formatLocalDateTime(new Date(result.at!), timezone);
        replyText = `Checked in at *${when}* (${timezone}). Have a productive day!`;
      }
      break;
    }

    case 'CHECK_OUT': {
      const result = await recordManualCheckIn({
        userId: user.id,
        kind: 'EVENING',
        localDate,
      });
      if (result.skipped) {
        replyText = "You aren't checked in right now. Say *check in* (or click **Check In** on my Home tab) when you start your day.";
      } else {
        const when = formatLocalDateTime(new Date(result.at!), timezone);
        replyText = `Checked out at *${when}* (${timezone}). Great work today — you can check in again anytime!`;
      }
      break;
    }

    case 'PAUSE_NOTIFICATIONS': {
      const mins = intent.minutes ?? 60;
      const proposal = await createPendingProposal({
        userId: user.id,
        type: 'PAUSE_NOTIFICATIONS',
        payload: { minutes: mins },
        sourceKey: `ai:${data.deliveryKey}:pause`,
      });
      const until = formatLocalDateTime(new Date(Date.now() + mins * 60_000), timezone);
      replyText = `Confirm pausing notifications until ${until}`;
      blocks = buildConfirmationBlocks({
        actionId: proposal.id,
        confirmLabel: 'Pause Notifications',
        summary: `Should I pause proactive notifications for *${mins} minutes* (until ${until})?`,
      });
      break;
    }

    case 'RECORD_ACHIEVEMENT': {
      const proposal = await createPendingProposal({
        userId: user.id,
        type: 'RECORD_ACHIEVEMENT',
        payload: {
          title: intent.achievement.title,
          description: intent.achievement.description ?? null,
        },
        sourceKey: `ai:${data.deliveryKey}:achievement`,
      });
      replyText = `Confirm saving private win: ${intent.achievement.title}`;
      blocks = buildConfirmationBlocks({
        actionId: proposal.id,
        confirmLabel: 'Save Win',
        summary: `Should I record this private achievement?\n• *Title:* ${intent.achievement.title}`,
      });
      break;
    }

    case 'SAVE_MEMORY': {
      if (!pref?.memoryEnabled) {
        replyText =
          'Saved memories are currently turned off in your *Settings & Privacy* preferences. Enable them on the *Home* tab if you want me to ask before remembering notes.';
        break;
      }
      const proposal = await createPendingProposal({
        userId: user.id,
        type: 'SAVE_MEMORY',
        payload: {
          content: intent.memory.content,
        },
        sourceKey: `ai:${data.deliveryKey}:memory`,
      });
      replyText = `Confirm saving memory: ${intent.memory.content}`;
      blocks = buildConfirmationBlocks({
        actionId: proposal.id,
        confirmLabel: 'Remember This',
        summary: `Should I remember this note? (You can delete it anytime from your *Home* tab.)\n> ${intent.memory.content}`,
      });
      break;
    }
  }

  // Recheck consent right before delivering AI-generated content.
  const latestPref = await db.orm.public.UserPreference.where({ userId: user.id }).first();
  if (!latestPref?.aiConsentAt) {
    await send('AI processing was disabled before I replied. Your manual controls are available on the *Home* tab.');
    return;
  }

  await recordConversationMessage({
    userId: user.id,
    role: 'ASSISTANT',
    body: replyText,
  });

  await send(replyText, blocks);
}

export async function registerConversationWorker(
  boss: PgBoss,
  deps: {
    aiProvider: AIProvider | null;
    slackClient: SlackPostMessageClient;
    logger: Logger;
  },
): Promise<void> {
  await boss.work<DmReplyJobPayload>(QUEUE_DM_REPLY, async (jobs) => {
    for (const job of jobs) {
      await handleConversationJob(job.data, deps);
    }
  });
}
