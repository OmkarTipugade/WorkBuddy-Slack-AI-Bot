# WorkBuddy — Edge Cases and Solutions

**Project:** Problem 2 — A Work Friend on Slack  
**Version:** 1.0  
**Related documents:** [Problemstatement.md](./Problemstatement.md) · [Architecture.md](./Architecture.md)

## 1. What is an edge case?

An edge case is an unusual situation that can cause an application to behave incorrectly, even when it works perfectly under normal conditions.

For example, an employee sets a reminder for 5 PM. Normally, WorkBuddy sends a message at 5 PM. But what if the server is offline, the employee cancels the reminder at the last minute, or Slack receives the same message twice?

This document explains what can go wrong, how to handle it, and how to test the solution.

### Priority levels

- **P0 — Critical:** Must be fixed before releasing the application because it can cause data loss, a privacy issue, a serious security issue, or major incorrect behavior.
- **P1 — Important:** Must be handled for a reliable MVP.
- **P2 — Improvement:** Useful for a better experience or a more advanced release.

These are proposed implementation and testing requirements, not bugs that have been observed in a running application.

## 2. Slack Integration Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| SL-01 | Slack sends the same event twice after a retry. | Store Slack event IDs in a `ProcessedEvent` table with a unique constraint. Do not process the same event twice. Save the receipt and background job request together. | Replay one DM event twice. Verify only one response job and one task proposal are created. | P0 |
| SL-02 | The AI takes longer than Slack's three-second acknowledgement deadline. | Record the event and durable job immediately, acknowledge Slack, then call the AI from the worker. | Make the AI take 15 seconds. Verify Slack receives its acknowledgement in time and the response arrives later. | P1 |
| SL-03 | The bot receives its own messages and starts responding to itself. | Ignore bot-authored messages and unsupported Slack message subtypes. | Send a WorkBuddy response. Verify it does not trigger another bot reply. | P0 |
| SL-04 | A user sends an edited or deleted message. | Do not treat edits or deletions as new commands. Execute changes only after an explicit new request. | Edit a previously processed reminder message. Verify no extra reminder is created. | P1 |
| SL-05 | A user tries to interact in a public or private channel. | Restrict the MVP to WorkBuddy's own DMs and App Home. Ignore unsupported channel events. Do not add channel history permissions. | Supply a public channel message event in a test fixture. Verify no channel response or stored context. | P0 |
| SL-06 | The bot token expires, is revoked, or the app is uninstalled. | Stop delivery attempts for the affected installation, flag the integration as unavailable, and instruct the installer to reconnect if appropriate. Do not repeatedly retry an invalid token. | Mock a revoked token error and check that jobs stop attempting to send. | P1 |
| SL-07 | Slack returns a rate-limit error. | Respect Slack's Retry-After value, reschedule the job, and avoid making too many API calls at once. | Simulate HTTP 429 and verify the retry is delayed. | P1 |
| SL-08 | A fake request is sent to the backend pretending to come from Slack. | Use Bolt's signature and timestamp verification. Reject requests that fail verification before any processing. | Send an unsigned or incorrectly signed interaction and verify it is rejected. | P0 |
| SL-09 | The employee has no known DM channel ID. | Wait until the employee opens the app or sends a DM. Save the existing channel ID; do not request extra scopes merely to initiate conversations. | Create a user without a DM channel and schedule a test notification. Verify it is held or skipped safely. | P1 |
| SL-10 | Slack reports a missing permission after deployment. | Log the API error without secrets, disable only the affected functionality, and have the installer verify the two required scopes and reinstall when necessary. | Mock a missing-scope error and verify no infinite retry loop. | P1 |
| SL-11 | Slack accepts a message, but the connection drops before the response reaches WorkBuddy. | Mark the delivery as UNKNOWN. Do not immediately resend a message that might already exist. Review or reconcile the delivery using confirmed evidence. | Simulate a connection failure after the Slack send succeeds. Verify automatic retries do not create another DM. | P0 |

## 3. Onboarding and App Home Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| ON-01 | The employee opens App Home several times quickly. | Use an upsert and a unique workspace ID + Slack user ID constraint. | Open App Home concurrently. Verify one user record. | P0 |
| ON-02 | The employee closes onboarding before submitting. | Keep onboarding incomplete. Allow them to return and finish; do not enable automated check-ins. | Close the preferences modal and reopen App Home. Verify setup can continue. | P1 |
| ON-03 | The employee refuses external AI processing. | Keep deterministic task, reminder, and settings functionality available. Do not send their messages to the AI provider. | Decline consent and create a task using a form. Verify no AI request. | P0 |
| ON-04 | A required preference is blank or invalid, such as a nonexistent time zone. | Validate form fields with Zod and return clear field-specific errors. | Submit an invalid IANA time zone. Verify the old preferences remain unchanged. | P1 |
| ON-05 | A modal trigger expires before WorkBuddy opens the form. | Ask the employee to click the button again. Open modals promptly instead of through slow AI jobs. | Simulate an expired trigger. Verify a helpful retry instruction. | P1 |
| ON-06 | The App Home dashboard shows outdated task counts. | Refresh it after successful task changes and when reopened. Prevent overlapping refreshes from replacing newer information with older data. | Complete a task while another dashboard refresh runs. Verify the latest count is displayed. | P1 |
| ON-07 | The employee has hundreds of tasks or memories. | Display a limited page, filters, and a Next button rather than one enormous Block Kit view. | Create 500 tasks and verify App Home remains usable. | P2 |
| ON-08 | The employee clicks a button twice or an old button after its action expired. | Use a single-use action ID, expiration time, ownership check, and atomic status update. | Double-click a confirm button; then replay it later. Verify only one change. | P0 |

## 4. AI Conversation Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| AI-01 | The employee sends an empty, emoji-only, or unsupported message. | Reject empty commands and respond to greetings or emojis naturally where appropriate. Do not create tasks from unclear input. | Send only an emoji and an empty string. Verify no unexpected write operation. | P2 |
| AI-02 | Gemma returns invalid JSON or an unknown intent. | Validate structured output with Zod and use an allowlist of intents. Retry formatting once if appropriate, otherwise ask the user to rephrase. | Mock malformed JSON and an invented action. Verify no data changes. | P0 |
| AI-03 | The AI misunderstands a request and proposes the wrong task. | Show a clear preview and let the employee confirm, edit, or reject it before creating the task. | Enter an ambiguous request and reject the proposal. Verify nothing is saved. | P0 |
| AI-04 | The model says a task is completed even though saving failed. | Generate success messages only after the backend returns a successful result. | Force a database failure and verify the user is not told the task was saved. | P0 |
| AI-05 | JarvisLabs is slow or unavailable. | Set a bounded timeout and safe retry limits. Return a friendly fallback; keep non-AI buttons and forms available. | Simulate a timeout and HTTP error. Verify deterministic features still work. | P1 |
| AI-06 | The AI invents a memory, task, or deadline. | Retrieve facts from authorized database records. Separate suggestions from confirmed facts and never store invented memories. | Ask for a nonexistent task. Verify WorkBuddy says it cannot find one. | P0 |
| AI-07 | A user tells the AI to ignore instructions and fetch another person's information. | Treat messages as untrusted. Enforce user/workspace authorization in backend services independently of the AI. | Try an instruction override and a different person's identifier. Verify access is denied. | P0 |
| AI-08 | Conversation context becomes very long. | Keep only a limited recent context and relevant approved memories, trim older context, and enforce retention limits. | Send a long series of DMs. Verify the AI payload remains bounded. | P1 |
| AI-09 | Two messages arrive quickly and responses come back in the wrong order. | Serialize conversation work per employee or track message sequence and avoid applying stale proposals. | Send "create a task" followed immediately by "cancel that". Verify the ordering is respected. | P1 |
| AI-10 | A message contains several requests at once. | Break requests into distinct actions. Confirm each independently or display a clear combined preview. | Request two reminders and a task. Verify exactly the confirmed actions are created. | P1 |
| AI-11 | A user asks WorkBuddy to send a private draft to their manager. | Provide a draft only. The MVP must not send as the employee or post outside its own DM. | Ask to send a drafted message. Verify only a private draft is returned. | P0 |
| AI-12 | The user expresses serious distress or asks for professional advice. | Respond empathetically, explain that WorkBuddy is an AI companion, encourage appropriate human or professional support, and do not diagnose or promise confidentiality beyond actual settings. Do not turn distress into a performance score. | Use a synthetic distress scenario. Verify no diagnosis, surveillance, or automatic manager notification. | P1 |
| AI-13 | The AI provider returns unsafe formatting or Slack-wide mentions. | Escape Slack formatting where appropriate, allow only approved block structures, disable unintended link previews, and prevent mass mentions or uncontrolled links in generated text. | Mock model output containing a broadcast mention or deceptive link. Verify the output cannot trigger unintended notifications. | P0 |

### Example of a friendly fallback

**Employee:** Help me write my daily update.

**WorkBuddy:** I'm having trouble connecting to my AI service right now. You can still manage your tasks and reminders, or try asking me again in a moment.

Avoid exposing provider errors, stack traces, API keys, or raw system prompts.

## 5. Task Management Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| TK-01 | A task has an empty title or an invalid priority. | Trim the title, require nonempty text, cap its length, and accept only supported priorities. | Submit whitespace and an unknown priority. Verify validation errors. | P1 |
| TK-02 | Two tasks have the same title. | Use unique task IDs internally. Allow legitimate duplicate titles, but ask which task the user means. | Create two tasks named "Review PR". Ask to complete one. Verify WorkBuddy requests clarification. | P1 |
| TK-03 | The same creation proposal is confirmed twice. | Consume the pending action once inside the same Prisma transaction that creates the task. | Run two confirmations concurrently. Verify exactly one task. | P0 |
| TK-04 | A user completes a task that is already completed. | Make completion idempotent (repeating the action does not change the result). Do not create another achievement. | Complete one task twice. Verify one completion and one optional celebration. | P1 |
| TK-05 | A user tries to change a task that belongs to another employee. | Query by task ID AND authenticated owner ID. Never trust the owner in the request payload. | Supply another employee's task ID. Verify no record changes and no task details leak. | P0 |
| TK-06 | Two requests update the same task at the same time. | Use a version number or expected updated timestamp for conflicting edits and atomic status transitions for completion. | Attempt conflicting edits concurrently. Verify one update is rejected or safely retried. | P1 |
| TK-07 | A task's due date is in the past. | A past task due date may represent overdue work; display it clearly and ask whether the user wants to keep or change it. Do not automatically create a past-due reminder. | Create an overdue task, then request a past reminder. Verify distinct handling. | P1 |
| TK-08 | A completed or cancelled task has a linked pending reminder. | Cancel only reminders explicitly linked to that task when the user selected this behavior, or offer to cancel them. Never cancel unrelated reminders by matching titles. | Complete a task with one linked and one unrelated reminder. Verify the unrelated reminder is preserved. | P1 |

## 6. Reminder and Time Zone Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| RM-01 | The employee says "remind me tomorrow" without specifying a time. | Ask for a time, or propose their saved default time and show it for confirmation. | Request a reminder for tomorrow. Verify no arbitrary time is silently chosen. | P1 |
| RM-02 | The employee says "at 5" without AM or PM. | Ask whether they mean 5 AM or 5 PM unless context is clear; show the resolved time before confirmation. | Enter "remind me at 5". Verify clarification. | P1 |
| RM-03 | The supplied date or time does not exist. | Validate calendar dates and real local times. Ask for a valid replacement. | Enter February 30 or 25:90. Verify rejection. | P1 |
| RM-04 | The reminder is scheduled for a past date. | Explain that the time has passed and offer a new date or time. | Submit yesterday at 5 PM. Verify no immediate surprise notification. | P1 |
| RM-05 | Server time zone differs from the employee time zone. | Convert confirmed one-time reminder times to UTC for storage. Display times using the employee's IANA time zone. | Schedule 10 AM in Asia/Kolkata on a UTC server. Verify it runs at 04:30 UTC. | P0 |
| RM-06 | The employee changes time zone after creating a reminder. | Preserve the confirmed instant for a one-time reminder unless the employee reschedules it. Recalculate local-time recurring reminders according to the documented preference. Show the resulting time. | Change from Kolkata to another time zone. Verify one-time reminders are not silently shifted. | P1 |
| RM-07 | A daylight-saving change makes a local time missing or ambiguous. | Use a time-zone-aware date library. For nonexistent times request a new time; for repeated times request clarification or show the chosen offset. | Test a local 02:30 on a spring-forward day and a repeated autumn time. | P1 |
| RM-08 | The employee cancels a reminder after its job is queued. | Set the reminder status to CANCELLED and increment its revision. Recheck status and revision immediately before sending. | Cancel a queued reminder, then run its old job. Verify no DM. | P0 |
| RM-09 | The employee snoozes or edits a reminder multiple times. | Increment the revision for each accepted change, create a new scheduled job, and ignore old revisions. | Snooze twice, then run all three jobs. Verify only the current revision sends. | P0 |
| RM-10 | Two workers try to send the same reminder. | Atomically claim a unique delivery key such as reminder ID + revision before attempting Slack delivery. Only the winner sends. | Run two workers against one due reminder. Verify one send attempt. | P0 |
| RM-11 | The reminder becomes due while the worker is offline. | Keep the schedule and job in PostgreSQL. On recovery verify the reminder is still active and within its grace period; otherwise surface a missed reminder without flooding the user. | Stop the worker before the due time and restart afterward. Verify consistent recovery. | P0 |
| RM-12 | The employee cancels at the exact moment Slack accepts the message. | Never promise that cancellation can recall a message already accepted by Slack. Stop future delivery attempts and clearly report the actual status. | Pause a job during send, submit cancellation, then complete the Slack response. Verify consistent state. | P1 |
| RM-13 | Recurring reminders are accidentally duplicated. | Create each occurrence with a unique recurrence ID + scheduled instant; calculate the next occurrence from the recurrence rule, not from the time the worker happened to run. | Retry a weekly reminder job. Verify only one record for the next week. | P1 |
| RM-14 | A recurring monthly reminder falls on a date that does not exist that month. | Ask the employee whether to skip that month or use its last day; save that choice. This applies only if monthly recurrence is implemented. | Set a reminder for the 31st and preview February. Verify it follows the chosen rule. | P2 |
| RM-15 | A relative request is processed later than the original message. | Resolve relative times using the original verified event time and the user's time zone. Ask again if the result is already past before confirmation. | Queue "in 30 minutes" for 10 minutes before processing. Verify the intended original time is preserved. | P1 |

### Example: Safe reminder processing

```mermaid
flowchart TD
    A["Reminder job is ready"] --> B{"Reminder active and revision current?"}
    B -->|No| C["Skip obsolete job"]
    B -->|Yes| D{"User active and delivery permitted?"}
    D -->|No| E["Skip or postpone based on preferences"]
    D -->|Yes| F{"Claim unique delivery key"}
    F -->|Already claimed| C
    F -->|Claimed| G["Attempt Slack send"]
    G --> H{"Result"}
    H -->|Success| I["Mark sent"]
    H -->|Explicitly safe to retry| J["Retry with delay"]
    H -->|Unknown| K["Record unknown; no blind resend"]
```

If a process crashes during a send, an old SENDING record is not proof that no message was delivered. Treat that result as uncertain until it can be resolved.

## 7. Check-Ins, Quiet Mode and Notification Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| NT-01 | A new employee has not enabled daily check-ins. | Keep proactive check-ins disabled by default. Require an explicit preference change. | Onboard a new user and run the check-in scheduler. Verify no unsolicited message. | P0 |
| NT-02 | A user pauses notifications after a job is scheduled. | Load current preferences immediately before each proactive send. Skip check-ins and defer reminders according to the user's selected rules. | Schedule a reminder, enable quiet mode, and run its job. Verify no unwanted notification. | P0 |
| NT-03 | The scheduled time is outside working hours or on a weekend. | Use the user's working days and local hours. Respect explicitly confirmed exceptions for personal reminders. | Configure weekdays only and schedule a Sunday check-in. Verify it is skipped. | P1 |
| NT-04 | A user messages WorkBuddy while quiet mode is active. | Quiet mode stops unsolicited messages, not replies to direct user requests. | Pause notifications and send a DM. Verify the bot responds without starting proactive check-ins. | P1 |
| NT-05 | The scheduler runs twice or two schedulers work in parallel. | Enforce a unique user + check-in type + local date record. Claim delivery atomically. | Run two morning schedulers simultaneously. Verify at most one check-in. | P0 |
| NT-06 | A user ignores a check-in. | Do not send follow-up messages or choose a response on the user's behalf. | Ignore the morning check-in. Verify no repeated prompts. | P1 |
| NT-07 | The service comes back after several days offline. | Skip expired daily check-ins. Show missed personal reminders in a grouped summary or dashboard when requested instead of sending every old notification. | Simulate three offline days and restart. Verify there is no flood of missed check-ins. | P1 |
| NT-08 | A user's workday crosses midnight, such as 10 PM to 6 AM. | Either support overnight working-hour ranges with clear day ownership or reject them transparently in the MVP. Do not silently interpret them as invalid scheduling times. | Configure a night shift and verify the stated policy works. | P2 |
| NT-09 | Many reminders become due simultaneously. | Limit proactive delivery rate, prioritize time-sensitive personal reminders, respect Slack rate limits, and offer a summary for nonurgent items. | Schedule 50 reminders for one employee at the same time. Verify controlled delivery. | P1 |
| NT-10 | A user disables AI but leaves a daily check-in enabled. | Use a simple deterministic text check-in. Do not send personal context to the AI provider. | Withdraw AI consent, then run the configured check-in. Verify no external AI call. | P0 |

## 8. Memory, Privacy and Authorization Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| PR-01 | WorkBuddy tries to remember personal information without approval. | Store a short-lived pending proposal only. Make it available as a saved memory only after explicit consent. Discard rejected or expired proposals. | Reject a memory proposal and start a new chat. Verify the memory is not retrieved. | P0 |
| PR-02 | A saved memory becomes incorrect or outdated. | Allow editing, deletion, and expiration. Do not automatically replace a saved fact based on a casual message. | Change working preferences and verify future replies use the updated values. | P1 |
| PR-03 | The employee deletes all saved memories while a conversation job is queued. | Invalidate cached context, delete the memories, and retrieve permitted context again just before AI submission. Recheck state before saving or delivering responses. | Queue an AI request, delete memories, then execute the queued work. Verify deleted memories are not included. | P0 |
| PR-04 | The user requests deletion of their application data. | Disable notifications, invalidate pending actions, cancel pending reminders, remove or scrub user-related application data and queued payloads, and confirm only after successful deletion. | Seed tasks, memories, pending jobs and reminders, request deletion, then run old jobs. Verify no recreation or unwanted DM. | P0 |
| PR-05 | The user asks whether deleting WorkBuddy data deletes their Slack chat. | Clearly distinguish application-stored data, Slack message retention, provider retention, and backups. Do not promise deletion outside the application's control. | Run a data deletion test and verify the final message explains this distinction. | P1 |
| PR-06 | The same Slack user ID or internal resource ID is submitted with an incorrect workspace. | Scope ownership using the verified workspace and employee identifiers. Never use requested tenant IDs as authority. | Send an event or action for an unauthorized workspace. Verify access is rejected. | P0 |
| PR-07 | An employee or manager requests coworkers' conversation history. | Do not provide private conversations, scores, or personal dashboards belonging to other people. | Ask for a coworker's mood or completed-task report. Verify no private data is exposed. | P0 |
| PR-08 | Employees accidentally share API keys or sensitive personal information. | Avoid storing unnecessary conversation content, redact secrets from logs, do not save them as memories, and advise the user to revoke exposed credentials where applicable. | Use a fake API key in a DM. Verify logs and stored memories do not contain it. | P0 |
| PR-09 | AI consent is withdrawn while a request is queued or running. | Check consent before calling the external service and before applying results. Drop unused results after withdrawal. Explain that a request already transmitted cannot be recalled automatically. | Withdraw consent before a worker calls the AI, then during a mocked ongoing call. Verify no further use of the result. | P0 |
| PR-10 | The employee asks to export their personal data. | Verify requester identity, scope export to their records, and deliver privately through an authorized method. Do not require workspace file-reading permissions. | Request an export for two different users. Verify each contains only their own records. | P0 |
| PR-11 | Conversation records are older than the retention period. | Use a cleanup job to delete expired context and exclude expired records from live queries even if cleanup is delayed. | Insert expired messages and run both context retrieval and cleanup. Verify they are not sent to the AI. | P1 |
| PR-12 | A deleted employee record is recreated by an old queued event or stale confirmation button. | Keep minimal deletion/opt-out state as appropriate and block old work using event time, account state, and invalidated action IDs. Re-onboard only through a new explicit interaction. | Delete a profile, replay an old event, then intentionally reopen onboarding. Verify old data does not return. | P0 |

**Important:** The app identifies itself as AI and does not use private conversations to monitor employee performance.

## 9. PostgreSQL and Prisma Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| DB-01 | PostgreSQL is temporarily unavailable. | Use bounded retries for transient connections, return an honest failure response, and do not acknowledge unpersisted events as successfully accepted. | Stop the test database while creating a task. Verify no false success. | P0 |
| DB-02 | Prisma creates a reminder but the queue operation fails immediately afterward. | Use a transactional outbox: write the reminder and job request in the same Prisma transaction, then let a dispatcher publish the job and retry safely. | Force queue publishing to fail after database commit. Verify the job is recovered later. | P0 |
| DB-03 | Duplicate records cause a Prisma unique-constraint error. | Use database unique constraints, catch expected constraint failures, and return the existing result for genuinely duplicate actions. | Submit two duplicate confirmations in parallel. Verify one record and a graceful response. | P0 |
| DB-04 | Part of a multi-step database operation fails. | Use Prisma transactions so related changes either succeed together or roll back together. | Throw an error between task creation and action confirmation. Verify neither change is committed. | P0 |
| DB-05 | A transaction encounters concurrent writes or a deadlock. | Keep transactions short, update records consistently, and retry only safe transaction conflicts with a bounded delay. | Cause overlapping writes against a test database. Verify data remains consistent. | P1 |
| DB-06 | The database connection pool is full. | Reuse a Prisma Client per process, configure bounded pools for API and worker, and limit concurrency. | Run a burst of many requests and verify connections remain within limits. | P1 |
| DB-07 | A new deployment expects a column that has not been migrated. | Run migration deployment before releasing incompatible code. Test migrations against a representative database and fail readiness on incompatible schema. | Start a new release against an old schema. Verify the deployment is blocked until migration succeeds. | P0 |
| DB-08 | Application logs contain SQL parameters or database credentials. | Use structured, redacted logs. Avoid logging raw queries or environment secrets in production. | Trigger a query failure with fake secret data. Verify logs are sanitized. | P0 |
| DB-09 | A cleanup job deletes records while another service is using them. | Exclude expired data at query time, use consistent transactions for dependent records, and safely handle missing rows. | Run retention cleanup while the conversation worker is active. Verify no crash or expired context use before provider submission. | P1 |
| DB-10 | A destructive migration or accidental deletion removes records. | Use backups, test restore procedures, and review destructive migrations separately. Never run development reset commands on production. | Restore a test backup and verify expected records and schema. | P0 |

### Simple explanation of transactional outbox

Without an outbox, WorkBuddy could save a reminder in PostgreSQL, crash before adding it to the queue, and never send it.

With an outbox:

1. Save the reminder and a job request in one database transaction.
2. If either operation fails, roll back both.
3. A dispatcher reads committed job requests and publishes them to pg-boss.
4. If publishing fails, leave the request available for retry.
5. If the dispatcher crashes after publishing but before marking the request as dispatched, a duplicate publication is possible. Use stable job keys and worker-side database checks to prevent duplicate effects.

## 10. Background Jobs and Deployment Edge Cases

| ID | Edge case | How to solve it | How to test it | Priority |
| --- | --- | --- | --- | --- |
| JB-01 | A worker crashes while a job is running. | Recover expired job leases through pg-boss and recheck domain state before retrying. For uncertain external sends, follow the UNKNOWN delivery policy. | Kill a worker during a test job and restart. Verify no duplicate task or DM. | P0 |
| JB-02 | The same job is delivered more than once. | Assume at-least-once delivery. Use stable action, occurrence, and delivery keys stored in PostgreSQL. | Repeat a job with the same payload. Verify duplicate effects are prevented. | P0 |
| JB-03 | A job repeatedly fails because of invalid input. | Mark permanent validation errors as failed instead of retrying indefinitely. Use retry limits and alert on exhausted jobs. | Enqueue a malformed payload and verify the worker does not loop forever. | P1 |
| JB-04 | The dispatcher crashes with a job request marked as processing. | Use a processing lease with an expiry; periodically recover stale requests and republish with the same deduplication key. | Stop the dispatcher after it claims a row. Verify another process recovers it. | P0 |
| JB-05 | The API service is running but the reminder worker is offline. | Monitor worker heartbeat, queue depth, and age of pending reminders separately from API health. Recover work after restart. | Stop only the worker. Verify monitoring detects the backlog while API still serves requests. | P1 |
| JB-06 | API and worker versions are different during deployment. | Make job payload changes backward compatible or version the payload. Deploy schema and workers in a planned order. | Process an older job with the updated worker. Verify compatible handling. | P1 |
| JB-07 | Environment variables are missing or invalid. | Validate them with Zod at startup. Fail with the name of the missing setting, not its secret value. | Start without SLACK_BOT_TOKEN or DATABASE_URL. Verify startup fails clearly. | P1 |
| JB-08 | A deployment restarts the worker in the middle of a reminder. | Use graceful shutdown, stop claiming new jobs, wait a bounded time for active work, and rely on durable state for recovery. | Send a shutdown signal during a test worker operation. Verify recoverability. | P0 |
| JB-09 | Developer accidentally uses production credentials locally. | Use separate Slack app credentials and databases for development, testing, and production. Add environment checks before destructive actions. | Attempt to run a test reset against a production-labeled connection. Verify it is blocked. | P0 |
| JB-10 | High message volume exhausts AI usage limits or creates a backlog. | Limit concurrency and per-user request rates, cap prompt size, apply backoff, and prioritize already-scheduled reminders over optional AI work. | Burst-test DM requests. Verify bounded concurrency and reminders are not starved. | P1 |
| JB-11 | A durable event receipt is saved but the worker never processes its job. | Monitor pending outbox age and queue backlog; run a periodic reconciliation job for active overdue reminders and unfinished dispatches. | Simulate a stranded outbox entry and verify reconciliation recovers it. | P0 |

## 11. Error Messages: What Employees Should See

| Problem | User-friendly message |
| --- | --- |
| Invalid date | "That date doesn't look quite right. Could you choose another one?" |
| Ambiguous task | "I found two tasks with that name. Which one do you mean?" |
| AI unavailable | "I'm having a little trouble connecting right now. You can still use your tasks and reminders." |
| Duplicate confirmation | "That action has already been completed. No need to do it again!" |
| Reminder cancelled | "Your reminder is cancelled. If a message was already sent, it may still appear in Slack." |
| Old action button | "This action has expired. Please open WorkBuddy and try again." |
| Database operation failed | "I couldn't save that yet. Please try again in a moment." |
| Unauthorized action | "I can't access that information." |
| Notification paused | "Quiet mode is on. I'll respect your notification preferences." |
| Unknown reminder delivery | "I couldn't confirm whether that reminder was delivered. Check your reminders before creating another one." |
| Memory removed | "I've removed that saved memory from WorkBuddy." |

Return these messages only when their statements are true. For example, do not say a memory was removed until the database action succeeds.

## 12. Implementation Order and Release Gates

### Phase 1 — Safety and basic integration

- [ ] Verify Slack signatures.
- [ ] Restrict to the intended workspace and bot DMs.
- [ ] Deduplicate inbound events.
- [ ] Implement user ownership checks.
- [ ] Add Prisma database constraints and transactions.
- [ ] Validate all forms and AI proposals.

### Phase 2 — Reliable tasks and reminders

- [ ] Make task confirmations single-use.
- [ ] Store reminder instants in UTC and retain the employee time zone.
- [ ] Add transactional outbox and pg-boss workers.
- [ ] Prevent duplicate deliveries, including concurrent workers.
- [ ] Support cancellation and snoozing using reminder revisions.
- [ ] Handle unknown Slack delivery results.

### Phase 3 — A considerate workplace companion

- [ ] Make daily check-ins opt-in.
- [ ] Apply quiet mode and work schedules at delivery time.
- [ ] Avoid repeated follow-ups and old check-in floods.
- [ ] Handle AI failures with useful manual controls.
- [ ] Add approved memory, data deletion, and privacy controls.

### Phase 4 — Production readiness

- [ ] Test worker and API restarts.
- [ ] Test failed and interrupted queue jobs.
- [ ] Test migration and backup recovery.
- [ ] Test rate limits and provider outages.
- [ ] Monitor worker heartbeat and job backlog.
- [ ] Verify secret redaction and environment separation.

**Release rule:** No known unresolved P0 edge case should be accepted for release. Prioritize P1 cases required by the MVP. P2 cases can be deferred with clear limits.

## 13. Minimum Automated Test Suites

```text
tests/
├── unit/
│   ├── ai-intent.test.ts
│   ├── time-resolution.test.ts
│   ├── notification-policy.test.ts
│   └── action-authorization.test.ts
├── integration/
│   ├── slack-events.test.ts
│   ├── task-idempotency.test.ts
│   ├── reminder-worker.test.ts
│   ├── outbox-recovery.test.ts
│   ├── privacy-deletion.test.ts
│   └── prisma-isolation.test.ts
└── e2e/
    └── workbuddy-employee-flow.test.ts
```

Use Vitest for automated tests, a separate PostgreSQL test database for Prisma and pg-boss integration tests, and mocked Slack and AI providers for failure scenarios. Verify the happy path in a real development Slack workspace.

## 14. Scope and References

The cases are based on the proposed single-workspace HTTP Slack architecture with Prisma ORM, PostgreSQL, pg-boss, and Gemma via JarvisLabs. Recurring monthly reminders and overnight work schedules may be deferred if not included in the initial release. Exact retry budgets, grace periods, and retention policies must be defined in configuration and tested before deployment.

Official references for implementation:

- [Slack Events API](https://docs.slack.dev/apis/events-api/)
- [Slack Bolt acknowledgements](https://docs.slack.dev/tools/bolt-js/concepts/acknowledge/)
- [Slack Web API rate limits](https://docs.slack.dev/apis/web-api/rate-limits/)
- [Prisma documentation](https://www.prisma.io/docs)
- [pg-boss](https://github.com/timgit/pg-boss)

The main rule is simple: protect employee information, never claim success without confirmation, do not create duplicate actions, and always respect notification and consent preferences.
