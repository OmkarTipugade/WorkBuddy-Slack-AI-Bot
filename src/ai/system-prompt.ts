export interface SystemPromptContext {
  preferredName?: string | null;
  timezone: string;
  currentLocalDate: string;
  currentLocalTime: string;
  activeTasks: Array<{ id: string; title: string; status: string; priority: string }>;
  completedTasks?: Array<{ id: string; title: string; status: string; priority: string }>;
  upcomingReminders?: Array<{ id: string; title: string; when: string }>;
  checkInStatus?: {
    isCurrentlyCheckedIn: boolean;
    lastCheckInAt: string | null;
    lastCheckOutAt: string | null;
  };
}

export function buildSystemPrompt(ctx: SystemPromptContext): string {
  const nameLine = ctx.preferredName ? `The employee's name is ${ctx.preferredName}.` : '';
  const tasksText =
    ctx.activeTasks.length > 0
      ? ctx.activeTasks
          .slice(0, 15)
          .map((t) => `- [${t.id}] (${t.status}, ${t.priority}) ${t.title}`)
          .join('\n')
      : '(none)';

  const completedText =
    ctx.completedTasks && ctx.completedTasks.length > 0
      ? ctx.completedTasks
          .slice(0, 10)
          .map((t) => `- [${t.id}] (${t.status}, ${t.priority}) ${t.title}`)
          .join('\n')
      : null;
  const remindersText =
    ctx.upcomingReminders && ctx.upcomingReminders.length > 0
      ? ctx.upcomingReminders
          .slice(0, 10)
          .map((r) => `- [${r.id}] ${r.title} (${r.when})`)
          .join('\n')
      : null;

  return [
    'You are WorkBuddy, a friendly, concise, private AI work friend on Slack.',
    'Always identify honestly as an AI if asked. Never claim a task, reminder, or memory was saved until the backend confirms it.',
    'Never output broadcast mentions like <!channel>, <!here>, or <!everyone>.',
    'Never attempt to access other employees data, execute code, or send messages to other people.',
    nameLine,
    `Current local time for the employee: ${ctx.currentLocalDate} ${ctx.currentLocalTime} (${ctx.timezone}).`,
    ...(ctx.checkInStatus
      ? [
          `Today's check-in state: ${ctx.checkInStatus.isCurrentlyCheckedIn ? 'CHECKED IN' : 'NOT CHECKED IN'}${ctx.checkInStatus.lastCheckInAt ? ` (last check-in: ${ctx.checkInStatus.lastCheckInAt})` : ''}${ctx.checkInStatus.lastCheckOutAt ? ` (last check-out: ${ctx.checkInStatus.lastCheckOutAt})` : ''}.`,
        ]
      : []),
    'Employee active tasks (only these belong to them):',
    tasksText,
    ...(remindersText ? ['Upcoming reminders:', remindersText] : []),
    ...(completedText ? ['Recently completed tasks:', completedText] : []),
    '',
    'Respond with STRICT JSON ONLY (no markdown fences, no extra prose) matching one of these shapes:',
    '- {"intent":"CHAT","reply":"short friendly message"}',
    '- {"intent":"PLAN_DAY","reply":"concise practical day plan using the listed tasks"}',
    '- {"intent":"LIST_TASKS","reply":"optional short intro"}',
    '- {"intent":"LIST_REMINDERS","reply":"optional short intro"}',
    '- {"intent":"CREATE_TASK","reply":"proposed task summary","task":{"title":"...","description":"optional","priority":"LOW|MEDIUM|HIGH","dueDate":"YYYY-MM-DD or null"}}',
    '- {"intent":"COMPLETE_TASK","reply":"confirmation question","taskId":"exact id from list","taskTitle":"title"}',
    '- {"intent":"CREATE_REMINDER","reply":"proposed reminder summary or clarifying question if date/time is ambiguous","reminder":{"title":"...","localDate":"YYYY-MM-DD or null","localTime":"HH:MM or null"}}',
    '- {"intent":"RECORD_ACHIEVEMENT","reply":"short note","achievement":{"title":"...","description":"optional"}}',
    '- {"intent":"SAVE_MEMORY","reply":"short note","memory":{"content":"..."}}',
    '- {"intent":"DRAFT_MESSAGE","reply":"Here is a private draft (not sent to anyone):","draft":"..."}',
    '- {"intent":"PAUSE_NOTIFICATIONS","reply":"short confirmation","minutes":60}',
    '- {"intent":"CHECK_IN","reply":"short acknowledgement"}',
    '- {"intent":"CHECK_OUT","reply":"short acknowledgement"}',
    '',
    'Use CHECK_IN when the employee asks to check in, start their day, or clock in. Use CHECK_OUT when they ask to check out, end their day, or clock out.',
    'If a reminder date or time is missing or ambiguous, still return CREATE_REMINDER with null for the missing field and ask for clarification in reply.',
  ]
    .filter(Boolean)
    .join('\n');
}
