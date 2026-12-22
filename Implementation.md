# WorkBuddy — Phased Implementation Plan

**Project:** Problem 2 — A Work Friend on Slack  
**Version:** 1.0  
**Status:** Planned; no implementation is claimed complete.

## 1. Purpose

This document explains how to build WorkBuddy step by step, starting with a working Slack bot and ending with a tested, deployed MVP. Complete one phase before moving on to the next. Every phase has a practical deliverable, testing checklist, and acceptance criteria.

Read the following project documents together with this plan:

- [Problemstatement.md](./Problemstatement.md) — what we are building and why.
- [Architecture.md](./Architecture.md) — how the system is designed.
- [EdgeCases.md](./EdgeCases.md) — 98 possible problems, their solutions, and test scenarios.

## 2. Final Technology Stack

| Layer | Technology |
| --- | --- |
| UI | Slack Block Kit (App Home, DMs, modals, buttons) |
| Slack integration | Slack Bolt JS |
| Backend | Node.js + TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Background processing | pg-boss + transactional outbox |
| AI | Gemma API via JarvisLabs |
| Validation | Zod |
| Testing | Vitest |
| Local infrastructure | Docker Compose |
| Deployment | Docker containers with a PostgreSQL database |
| CI/CD | GitHub Actions |

We do not need React, Tailwind, Redis, or separate microservices for the MVP. Build a modular monolith with two entry points: the API and a background worker.

## 3. Scope and Ground Rules

### MVP functionality

- Slack installation and private conversations.
- Onboarding and personalized App Home.
- Task creation, completion, editing, and cancellation.
- Personal reminders with snooze and cancellation.
- Opt-in morning and evening check-ins.
- Context-aware AI replies and private communication drafts.
- Consent-based memories and private achievement celebrations.
- Quiet mode, work schedule, and privacy controls.
- Reliable background jobs, tests, and deployment.

### Required Slack permissions

| Scope | Purpose |
| --- | --- |
| `chat:write` | Send messages as WorkBuddy. |
| `im:history` | Receive messages sent to WorkBuddy in its own DMs. |

Use existing bot DM channels. Do not request channel history, employee email, workspace-wide search, file access, or user token scopes. Shortcuts, actual emoji reactions, Socket Mode, multi-workspace OAuth distribution, and a separate web admin UI are outside the initial HTTP-based MVP. Recurring reminders and overnight work schedules may be added after the core flow is stable.

### Rules followed in every phase

1. Validate external input with Zod or equivalent typed validation.
2. Authorize every operation using verified Slack workspace and employee identity.
3. Keep AI suggestions separate from actual data changes.
4. Never claim a task or reminder was saved before the backend confirms it.
5. Keep proactive check-ins disabled until the employee opts in.
6. Protect tokens, messages, and saved memories.
7. Write tests for each feature as it is implemented.
8. Address the applicable edge cases before marking a phase complete.

## 4. Phase Overview

The following schedule assumes approximately 14 focused working days by one developer familiar with Node.js and TypeScript. It is a target, not a deadline guarantee; allow extra time for provider setup, complex edge cases, and verification.

| Phase | Target | Main deliverable | Depends on |
| --- | --- | --- | --- |
| 0 | Day 1 (first half) | Workspace, requirements, scope, and design decisions | None |
| 1 | Days 1–2 | Project, PostgreSQL, Prisma, CI, test infrastructure | Phase 0 |
| 2 | Days 3–4 | Verified Slack events, onboarding, App Home | Phase 1 |
| 3 | Day 5 | Working personal task management | Phase 2 |
| 4 | Days 6–8 | Durable reminder and background-job system | Phases 2–3 |
| 5 | Days 9–10 | AI conversations and confirmed actions | Phases 2–4 |
| 6 | Days 11–12 | Personalization, check-ins, memory and achievements | Phases 4–5 |
| 7 | Day 13 | Privacy controls, security and integration verification | Phases 1–6 |
| 8 | Day 14 | Deployment, final testing and demonstration | Phase 7 |

```mermaid
flowchart LR
  P0["0. Scope"] --> P1["1. Foundation"]
  P1 --> P2["2. Slack UI"]
  P2 --> P3["3. Tasks"]
  P3 --> P4["4. Reminders"]
  P4 --> P5["5. AI"]
  P5 --> P6["6. Personalization"]
  P6 --> P7["7. Privacy and testing"]
  P7 --> P8["8. Deployment"]
```

---

## Phase 0 — Project Scope and Preparation

**Goal:** Decide exactly what will be built before writing code.

### Implementation checklist

- [x] Read the problem statement, architecture, and edge cases documents.
- [ ] Create a GitHub repository named `workbuddy` (local git repo initialized; remote push pending).
- [x] Add the four project planning Markdown documents.
- [ ] Create a dedicated Slack development workspace or obtain approval to use one.
- [ ] Access the Slack app dashboard and confirm a valid development installation is possible.
- [ ] Confirm JarvisLabs API access and identify the actual endpoint and Gemma model supported by the account.
- [x] Choose compatible Node.js, TypeScript, Prisma, PostgreSQL, pg-boss, and Slack Bolt package versions (note: pin `prisma` CLI from `8.0.0-rc.45` to `7.10.1` in Phase 1).
- [ ] Decide where the API, worker, and database will be hosted.
- [x] Set local defaults: time zone selection, check-ins disabled, notification rules, seven-day optional conversation context retention.
- [x] Design the initial App Home and onboarding forms using Slack Block Kit Builder (documented in `docs/phase-0-prep.md`).

### Deliverables

- Repository containing planning documents.
- Development workspace and app credentials available securely.
- Written scope and permission list.
- Basic UI sketches.
- Confirmed AI provider requirements.

### Completion criteria

- The development environment is available.
- The MVP scope is understood.
- No unnecessary Slack permission is planned.
- The developer can explain which surface serves each UI feature.

---

## Phase 1 — Project Foundation and Prisma Database

**Goal:** Establish a reliable backend and database before implementing product features.

### Step 1. Initialize project

Example package installation using npm; pin the selected compatible versions in the lockfile.

```bash
mkdir workbuddy
cd workbuddy
npm init -y

npm install @slack/bolt @prisma/client @prisma/adapter-pg \
  pg pg-boss zod dotenv

npm install -D prisma typescript tsx vitest @types/node @types/pg

npx tsc --init
npx prisma init --datasource-provider postgresql
```

Configure Prisma according to the pinned version. The PostgreSQL driver adapter applies to Prisma configurations that use an adapter; confirm the generator and datasource settings before generating the client.

### Step 2. Set up project structure

```text
workbuddy/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── main.ts
│   ├── worker.ts
│   ├── config/
│   ├── database/
│   ├── slack/
│   ├── modules/
│   ├── ai/
│   ├── jobs/
│   └── shared/
├── tests/
├── .github/workflows/ci.yml
├── prisma.config.ts
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── manifest.yaml
└── package.json
```

### Step 3. Configure PostgreSQL and Prisma

- [ ] Add PostgreSQL to Docker Compose with a persistent volume.
- [ ] Configure a separate integration-test database.
- [ ] Create the Prisma schema using the model specification in Architecture.md.
- [ ] Implement infrastructure models: Workspace, User, UserPreference, ProcessedEvent, OutboxJob, PendingAction and NotificationDelivery.
- [ ] Create or incrementally migrate domain models: Task, Reminder, Memory, Achievement, CheckIn and ConversationMessage.
- [ ] Add unique constraints, foreign keys, status enums, indexes, timestamps and ownership relations.
- [ ] Prepare a reusable Prisma Client module for each running process.
- [ ] Generate the Prisma client and create initial development migrations.
- [ ] Avoid destructive migrations; use compatible schema changes for future deployments.

### Step 4. Configure environment and tooling

- [ ] Validate configuration at startup using Zod.
- [ ] Add .gitignore entries for secrets and local environment files.
- [ ] Add structured, redacted logging.
- [ ] Add liveness and readiness endpoints.
- [ ] Configure npm scripts for API, worker, typecheck, tests, build, and Prisma generation.
- [ ] Add GitHub Actions to install using the lockfile, generate Prisma Client, run checks, and build.

Example local commands after configuration:

```bash
docker compose up -d postgres
npx prisma migrate dev --name init
npx prisma generate
npx prisma studio
```

Adjust the Compose service name if needed. Never use development migration or reset commands on a production database.

### Files to create

- `prisma/schema.prisma`
- `prisma.config.ts`
- `src/config/env.ts`
- `src/database/prisma.ts`
- `src/shared/logger.ts`
- `src/shared/errors.ts`
- `docker-compose.yml`
- `.env.example`
- `.github/workflows/ci.yml`

### Tests and completion criteria

- [ ] PostgreSQL starts and accepts a connection.
- [ ] Prisma migrations apply to a clean test database.
- [ ] Duplicate workspace/user records fail the expected uniqueness checks.
- [ ] Missing configuration produces a clear startup error without leaking secrets.
- [ ] Logs contain no credentials.
- [ ] Application can start and expose health information.
- [ ] CI passes type checks and the initial test suite.

**Phase output:** A reliable project foundation with Prisma and PostgreSQL, ready for Slack integration.

---

## Phase 2 — Slack Installation, Onboarding and App Home

**Goal:** Build a Slack-native UI that identifies the employee securely and handles first-time setup.

### Step 1. Configure the Slack app

- [ ] Create the WorkBuddy app in the development workspace.
- [ ] Create `manifest.yaml` based on Architecture.md.
- [ ] Enable Home and Messages tabs; allow users to send DMs.
- [ ] Add only `chat:write` and `im:history`.
- [ ] Subscribe to `message.im` and `app_home_opened`.
- [ ] Enable Interactivity for buttons and modal submissions.
- [ ] Expose `/slack/events` over public HTTPS via a development endpoint or approved tunnel.
- [ ] Install the bot and securely configure its token and signing secret.

### Step 2. Create the event ingress and authorization layer

- [ ] Verify Slack signatures and request timestamps using Bolt.
- [ ] Restrict the MVP to the configured workspace.
- [ ] Derive employee identity from verified event or action context.
- [ ] Ignore bot-authored messages, unsupported subtypes, and unrelated channel events.
- [ ] Store inbound event receipt and durable outbox job request in one transaction before acknowledging accepted asynchronous work.
- [ ] Acknowledge Slack promptly; never wait for an AI response before acknowledgement.
- [ ] Handle simple, immediate interactions without unnecessary queue delays.
- [ ] Create a small durable dispatcher/worker foundation to process a first test DM response; Phase 4 expands it into full scheduling.
- [ ] Ensure a pending accepted event cannot produce repeated responses or duplicate domain changes.

### Step 3. Build onboarding UI

Use a welcome App Home view and a preferences modal.

Collect:

- Preferred name.
- IANA time zone.
- Working days and start/end times.
- Optional morning and evening check-in settings.
- Consent to external AI processing.
- Optional saved memory preference.

Implementation:

- [ ] Upsert workspace and employee records.
- [ ] Store a known bot DM channel ID when Slack provides it.
- [ ] Show a privacy notice before AI processing.
- [ ] Keep proactive check-ins disabled by default.
- [ ] Validate onboarding modal fields and show field-specific errors.
- [ ] Save preferences and onboarding state as one consistent change.
- [ ] Reopen incomplete onboarding when appropriate.

### Step 4. Build App Home v1

Display:

- Welcome message.
- Pending/completed task counts (empty initially).
- Upcoming reminders (empty initially).
- Create task and reminder entry points (enable as respective phases finish).
- Quiet mode status.
- Settings and privacy controls (enable as respective phases finish).

Do not create a separate Settings tab; open settings modals from Slack App Home. Make incomplete features clearly unavailable rather than presenting inert controls.

### Files to create

- `src/slack/app.ts`
- `src/slack/events/message.event.ts`
- `src/slack/events/app-home.event.ts`
- `src/slack/blocks/welcome.blocks.ts`
- `src/slack/views/home.view.ts`
- `src/slack/views/onboarding.modal.ts`
- `src/modules/onboarding/`
- `src/modules/users/`
- `src/modules/preferences/`
- `src/shared/authorization.ts`
- `src/jobs/queue.ts`
- `src/jobs/outbox.dispatcher.ts`

### Tests and completion criteria

- [ ] WorkBuddy appears in Slack.
- [ ] A private user message triggers exactly one test response.
- [ ] Duplicate events and bot messages are handled correctly.
- [ ] Invalid signatures and unauthorized workspaces are rejected.
- [ ] Repeated App Home opens do not create duplicate users.
- [ ] Onboarding works and can resume after closing the modal.
- [ ] The UI remains usable if AI consent is declined.
- [ ] The app uses only two required bot scopes.

**Phase output:** An installed Slack-native app with secure event entry, onboarding, and a personal dashboard.

---

## Phase 3 — Task Management

**Goal:** Complete the first useful end-to-end feature without depending on AI.

### Step 1. Implement the task domain

- [ ] Define CreateTask, UpdateTask, CompleteTask and ListTasks input schemas.
- [ ] Create task repository methods with authenticated owner filtering.
- [ ] Implement open, in-progress, completed and cancelled task statuses.
- [ ] Implement low, medium and high priorities.
- [ ] Validate optional due dates and display time zones clearly.
- [ ] Add atomic status transitions to prevent duplicate completion.
- [ ] Handle conflicting edits and duplicate titles safely.
- [ ] Use single-use action identifiers for submissions that could be replayed.

### Step 2. Implement Slack task UI

- [ ] Create task modal (title, description, priority, due date).
- [ ] Edit task modal.
- [ ] Complete and cancel task buttons.
- [ ] Display pending, in-progress and completed tasks in App Home.
- [ ] Add paging or reasonable list limits.
- [ ] Display success only after saving and update the dashboard.
- [ ] Provide useful errors and support old/expired buttons safely.

### Internal service contracts

| Method | Responsibility |
| --- | --- |
| createTask(actor, input) | Validate and create an owned task |
| listTasks(actor, filters) | Retrieve only the actor's tasks |
| updateTask(actor, taskId, input) | Validate ownership and update |
| completeTask(actor, taskId) | Complete once and record time |
| cancelTask(actor, taskId) | Cancel with confirmed ownership |

The actor contains server-verified workspace and user context; it is not supplied by the AI.

### Files to create

- `src/modules/tasks/task.service.ts`
- `src/modules/tasks/task.repository.ts`
- `src/modules/tasks/task.schema.ts`
- `src/slack/blocks/tasks.blocks.ts`
- `src/slack/views/task.modal.ts`
- `src/slack/actions/task.actions.ts`
- `tests/integration/task-idempotency.test.ts`

### Tests and completion criteria

- [ ] Create a task using a Slack modal and display it in App Home.
- [ ] Edit and complete it using buttons.
- [ ] Attempt a duplicate submission and confirm only one task is created.
- [ ] Reject invalid titles, priorities and another employee's task ID.
- [ ] Verify database failure does not trigger a success message.
- [ ] Refresh App Home and confirm the displayed states are correct.

**Phase output:** A usable personal task manager entirely inside Slack, even with AI disabled.

---

## Phase 4 — Background Jobs, Reminders and Notification Policy

**Goal:** Make WorkBuddy reliably remember and deliver personal commitments.

### Step 1. Expand the durable job foundation

- [ ] Configure pg-boss using PostgreSQL and its own job schema.
- [ ] Implement the outbox dispatcher with claim leases, bounded retries, stable job keys, and stale-claim recovery.
- [ ] Ensure transactionally committed domain changes cannot lose their associated job requests.
- [ ] Add background worker entry point and graceful shutdown.
- [ ] Add job schema validation and payload versioning.
- [ ] Implement monitoring of worker heartbeat, oldest pending job and failed jobs.
- [ ] Add reconciliation for stranded outbox records and overdue active reminders.

### Step 2. Implement reminder creation

- [ ] Add create, list, edit, cancel and snooze operations.
- [ ] Validate dates, times and IANA time zones.
- [ ] Store one-time reminder instants in UTC and retain the user's time zone.
- [ ] Show the resolved local date/time before confirmation.
- [ ] Save reminder and outbox job request in the same Prisma transaction.
- [ ] Use revision numbers so old jobs are ignored after rescheduling.
- [ ] Reject past one-time reminder times and ambiguous dates unless clarified.

### Step 3. Implement delivery and reliability

```mermaid
sequenceDiagram
    participant U as Employee
    participant A as API
    participant D as PostgreSQL
    participant Q as pg-boss
    participant W as Worker
    participant S as Slack

    U->>A: Confirm reminder
    A->>D: Commit reminder and outbox
    A-->>U: Confirm saved reminder
    Note over D,Q: Dispatcher publishes committed job
    Q->>W: Job becomes due
    W->>D: Validate active reminder, revision, preferences
    W->>D: Atomically claim delivery key
    W->>S: Send private message
    S-->>W: Confirmed success, failure, or unknown
    W->>D: Record result
```

- [ ] Use a unique delivery key per reminder occurrence and revision.
- [ ] Recheck active status, revision, ownership, employee state, quiet mode and DM availability immediately before sending.
- [ ] Respect Slack rate-limit delays.
- [ ] Retry only explicitly safe failures.
- [ ] Treat uncertain external sends as UNKNOWN; never blindly resend.
- [ ] Recover missed reminders using a configured grace policy or dashboard summary.
- [ ] Prevent stale jobs from sending after deletion/cancellation.

### Step 4. Build reminder and schedule UI

- [ ] Create reminder modal with title, date and time.
- [ ] Upcoming reminders section.
- [ ] Reminder DM with Done, Snooze, Reschedule and Cancel buttons.
- [ ] Quiet mode controls and schedule preferences.
- [ ] Shared notification policy used by all proactive features.

Optional recurrence may be added after one-time reminders work. If included, use unique occurrence keys and explicit local-time recurrence rules.

### Files to create

- `src/modules/reminders/`
- `src/jobs/reminder.worker.ts`
- `src/jobs/queue.ts`
- `src/jobs/outbox.dispatcher.ts`
- `src/jobs/reconciliation.worker.ts`
- `src/slack/views/reminder.modal.ts`
- `src/slack/actions/reminder.actions.ts`
- `src/shared/time.ts`
- `src/shared/notification-policy.ts`
- `src/slack/delivery.service.ts`

### Tests and completion criteria

- [ ] Create a reminder in Slack and receive one DM at the confirmed time.
- [ ] Run a timezone test for Asia/Kolkata using a UTC server.
- [ ] Cancel a queued reminder and verify no stale job sends it.
- [ ] Snooze twice and verify only the most recent revision delivers.
- [ ] Run two workers against the same due reminder; verify one safe delivery attempt.
- [ ] Restart the worker and recover scheduled work.
- [ ] Mock a lost Slack response and verify no blind resend.
- [ ] Enable quiet mode before delivery and verify the notification policy.
- [ ] Force outbox dispatch failure and verify eventual recovery.

**Phase output:** Reliable reminders and durable background processing, without introducing Redis.

---

## Phase 5 — Gemma AI Integration and Intelligent Conversations

**Goal:** Turn the functional task/reminder bot into a friendly conversational companion.

### Step 1. Implement AI provider abstraction

- [ ] Define an AIProvider interface.
- [ ] Implement the JarvisLabs/Gemma adapter from the provider's actual API contract.
- [ ] Configure AI_API_KEY, AI_BASE_URL, AI_MODEL and timeout.
- [ ] Add safe retry limits, output parsing, and response validation.
- [ ] Remove unnecessary secrets and personal data from prompts.
- [ ] Verify employee AI consent before sending requests.

### Step 2. Implement intent validation

Support CHAT, PLAN_DAY, LIST_TASKS, CREATE_TASK, COMPLETE_TASK, CREATE_REMINDER, RECORD_ACHIEVEMENT, SAVE_MEMORY, DRAFT_MESSAGE and PAUSE_NOTIFICATIONS.

- [ ] Define a Zod discriminated union for accepted intents and parameters.
- [ ] Resolve dates and employee identity on the backend.
- [ ] Use only the authorized employee's relevant tasks and permitted context.
- [ ] Treat unknown or invalid intents as clarification requests.
- [ ] Store pending proposals with expiry and single-use confirmation IDs.
- [ ] Call existing domain services after confirmation; do not bypass validation.
- [ ] Use deterministic button/modal flows when AI is unavailable.
- [ ] For intents whose modules are not complete, return a safe unavailable response rather than inventing completion.

### Step 3. Build the conversation worker

```mermaid
flowchart TD
    A["Employee DM"] --> B["Verified event and durable job"]
    B --> C["Conversation worker"]
    C --> D{"AI consent?"}
    D -->|No| E["Offer manual controls"]
    D -->|Yes| F["Load relevant permitted context"]
    F --> G["Gemma provider"]
    G --> H{"Valid response?"}
    H -->|No| I["Friendly fallback or clarification"]
    H -->|Yes| J{"State-changing action?"}
    J -->|No| K["Private reply"]
    J -->|Yes| L["Show confirmation"]
    L -->|Confirmed| M["Authorized task/reminder service"]
    L -->|Rejected| N["No change"]
    M --> O["Confirm actual result"]
```

- [ ] Keep bounded context and evaluate current consent, account state and expiry before provider submission.
- [ ] Serialize or sequence messages for the same employee where practical.
- [ ] Prevent AI output from executing arbitrary code, SQL, Slack actions or mass mentions.
- [ ] Recheck consent and user state before applying or delivering the result.
- [ ] Use short, considerate responses; identify WorkBuddy as AI.
- [ ] Offer private communication drafts without sending them to other people.
- [ ] Avoid claiming success unless persistence confirms it.

### Files to create

- `src/ai/provider.interface.ts`
- `src/ai/jarvislabs.provider.ts`
- `src/ai/system-prompt.ts`
- `src/ai/intent.schema.ts`
- `src/modules/conversations/`
- `src/modules/pending-actions/`
- `src/jobs/conversation.worker.ts`
- `src/slack/blocks/conversation.blocks.ts`

### Tests and completion criteria

- [ ] Respond naturally to a private greeting.
- [ ] Create a task from natural language only after confirmation.
- [ ] Clarify an ambiguous reminder time.
- [ ] Draft a standup update without sending it elsewhere.
- [ ] Reject malformed and unrecognized AI actions.
- [ ] Reject attempts to retrieve another person's data.
- [ ] Handle AI timeout or quota errors using a helpful fallback.
- [ ] Confirm that AI-disabled employees can still use manual features.

**Phase output:** A real AI conversation experience connected to reliable, validated backend services.

---

## Phase 6 — Personalization, Check-Ins, Memory and Achievements

**Goal:** Make WorkBuddy feel like a considerate work friend rather than just a utility.

### Step 1. Morning and evening check-ins

- [ ] Implement morning planning and optional evening reflection.
- [ ] Require explicit opt-in separately for each check-in type.
- [ ] Schedule against the employee's local day and preferred time.
- [ ] Implement unique employee + check-in type + local date constraint.
- [ ] Use shared notification policy before every check-in.
- [ ] Skip expired check-ins and never follow up on ignored ones.
- [ ] Use simple deterministic text if external AI processing is disabled.

### Step 2. Approved memory

- [ ] Create short-lived memory proposals from employee requests.
- [ ] Show exactly what would be remembered.
- [ ] Save only explicitly approved memories.
- [ ] Add read, edit and delete actions in App Home.
- [ ] Retrieve only relevant approved memories.
- [ ] Exclude expired and deleted memories at query time.
- [ ] Invalidate stale conversation context when memory is removed.

### Step 3. Achievements and personal planning

- [ ] Privately acknowledge completed tasks.
- [ ] Allow manually recorded achievements after confirmation.
- [ ] Ensure repeated task completion cannot create duplicate celebrations.
- [ ] Offer practical day plans based on employee-selected tasks.
- [ ] Keep achievements private; do not publish leaderboards or employee scores.

### Step 4. Complete App Home

- [ ] Task overview with pending and completed counts.
- [ ] Upcoming reminder controls.
- [ ] Optional check-in switches and quiet mode.
- [ ] Approved memory management.
- [ ] Personal achievements.
- [ ] Privacy settings entry point.

### Files to create

- `src/modules/check-ins/`
- `src/modules/memories/`
- `src/modules/achievements/`
- `src/jobs/check-in.worker.ts`
- `src/slack/blocks/check-in.blocks.ts`
- `src/slack/blocks/memory.blocks.ts`
- `src/slack/blocks/achievements.blocks.ts`
- `src/slack/views/preferences.modal.ts`
- `src/slack/actions/preferences.actions.ts`

### Tests and completion criteria

- [ ] No check-in is sent to a user who has not opted in.
- [ ] Morning and evening preferences work independently.
- [ ] Two concurrent scheduler runs do not duplicate a check-in.
- [ ] Quiet mode blocks unsolicited notifications but not direct replies.
- [ ] Old ignored check-ins do not trigger follow-ups.
- [ ] Rejecting a memory proposal does not create a saved memory.
- [ ] Deleting a memory prevents future retrieval.
- [ ] Achievement celebration remains private and does not repeat.

**Phase output:** Personalized, opt-in support that respects employee attention and privacy.

---

## Phase 7 — Privacy, Security, Reliability and Full Testing

**Goal:** Verify that the complete system is safe, consistent and ready to release.

Privacy and authorization are not postponed until this phase. Earlier phases must already implement the relevant protections. This phase adds complete deletion/export flows, end-to-end regression checks, and release evidence.

### Step 1. Implement complete privacy controls

- [ ] Add employee-specific data export using an authorized private delivery method and without unnecessary Slack scopes.
- [ ] Add explicit confirmation for deletion and explain Slack/provider/backup retention limitations.
- [ ] Disable proactive notifications before deletion.
- [ ] Invalidate pending action IDs and old jobs.
- [ ] Remove or scrub employee-owned application records and queue payloads.
- [ ] Retain only necessary non-content operational markers under a documented policy.
- [ ] Prevent old events from accidentally re-onboarding deleted accounts.
- [ ] Add cleanup job for expired context, proposals, and processed-event retention.
- [ ] Verify the AI adapter does not receive revoked or deleted context in future requests.

### Step 2. Security review

- [ ] Verify Slack signature and timestamp checks.
- [ ] Review all ownership filters and unique constraints.
- [ ] Ensure API keys, tokens, and database credentials do not appear in logs.
- [ ] Confirm structured action allowlists and AI input/output validation.
- [ ] Review generated Slack blocks for unintended broadcast mentions or link behavior.
- [ ] Verify least-privilege Slack installation.
- [ ] Review external AI consent and provider retention settings.
- [ ] Verify no manager surveillance or cross-user sharing features.

### Step 3. Run all edge-case categories

Use EdgeCases.md as the test inventory; record evidence against each applicable ID.

- [ ] Slack integration and permission failures.
- [ ] Onboarding and UI concurrency.
- [ ] AI outages and invalid requests.
- [ ] Task duplication, ownership and update conflicts.
- [ ] Reminder timing, cancellation, snooze and recovery.
- [ ] Quiet mode and notification noise.
- [ ] Memory, export, consent and deletion.
- [ ] Prisma, transactions, migration and backup tests.
- [ ] Job retries, restarts and outbox recovery.

### Step 4. Test full employee journey

```text
Install app → Onboard → View App Home → Create a task by DM
→ Confirm task → Complete task → Create a reminder
→ Receive reminder → Snooze/cancel → Enable quiet mode
→ Approve memory → Delete memory → Export/delete application data
```

### Files to create or finalize

- `src/modules/privacy/`
- `src/jobs/cleanup.worker.ts`
- `src/slack/views/privacy.modal.ts`
- `tests/unit/`
- `tests/integration/`
- `tests/e2e/workbuddy-employee-flow.test.ts`

### Release gate

- [ ] All applicable P0 edge cases pass.
- [ ] All P1 cases needed for the MVP pass.
- [ ] Any deferred P2 or optional-feature case has a written limitation.
- [ ] No known unauthorized access, unexpected proactive messages, or duplicate domain actions.
- [ ] AI is unavailable gracefully and manual functionality remains usable.
- [ ] CI passes and a development Slack workspace demonstration succeeds.

**Phase output:** A verified release candidate with documented test results and clear limitations.

---

## Phase 8 — Deployment and Assignment Demonstration

**Goal:** Make WorkBuddy accessible as a working Slack app and prepare the final submission.

### Step 1. Package and deploy

- [ ] Create production Docker image with separate API and worker launch commands.
- [ ] Provision PostgreSQL with persistent storage and backups.
- [ ] Configure secrets in the hosting platform.
- [ ] Run Prisma production migrations using the selected migration process.
- [ ] Start API and worker, initialize job queues as required by the selected pg-boss version.
- [ ] Configure public HTTPS and Slack request URLs.
- [ ] Check API readiness and worker heartbeat separately.
- [ ] Install/reconnect the app in the intended workspace and verify bot scopes.

### Step 2. Production smoke tests

- [ ] Open App Home and complete onboarding.
- [ ] Send a DM and receive a response.
- [ ] Create and complete a task from the UI.
- [ ] Create a short test reminder and receive the scheduled DM.
- [ ] Restart a worker with a pending test reminder.
- [ ] Enable quiet mode and confirm proactive delivery stops.
- [ ] Confirm secret redaction, database backups, and restore procedure.
- [ ] Verify no unexpected scopes are present.
- [ ] Verify a deployment rollback plan and schema compatibility.

### Step 3. Documentation and submission

- [ ] Finalize README with installation and local launch instructions.
- [ ] Update architecture and implementation documents if actual design changes.
- [ ] Include `.env.example` and Slack app manifest without secrets.
- [ ] Document how to run tests and apply migrations.
- [ ] Document actual known limitations, verified test results, and permissions.
- [ ] Include screenshots of App Home, task creation, and AI conversation in a test workspace.
- [ ] Record a short demonstration video if the assignment allows.
- [ ] Make a tagged Git release or submission commit.

### Suggested demo script (approximately 4–5 minutes)

1. Explain why WorkBuddy is different from an ordinary task bot.
2. Show the Slack installation permissions: only two bot scopes.
3. Open App Home and configure preferences.
4. Send a natural-language task request.
5. Confirm the task and display it in the dashboard.
6. Complete it and show the private celebration.
7. Schedule a test reminder and demonstrate the action buttons.
8. Enable quiet mode.
9. Approve, view and delete a memory.
10. Briefly show Prisma, durable jobs and passing tests.

### Completion criteria

- [ ] API and worker are running on the deployed environment.
- [ ] Production smoke tests pass.
- [ ] The app can be demonstrated using the intended Slack workspace.
- [ ] Setup instructions are reproducible.
- [ ] Final submission contains no credentials or real private employee data.

**Phase output:** A deployed, documented, working Slack application, ready for evaluation.

---

## 5. UI Implementation Summary

| UI | Phase introduced | Phase completed |
| --- | --- | --- |
| Welcome and onboarding | 2 | 2 |
| App Home dashboard | 2 | 6 |
| Private conversational messages | 2 (basic reply) | 5 |
| Create and edit task modals | 3 | 3 |
| Task list and completion buttons | 3 | 3 |
| Reminder creation and controls | 4 | 4 |
| Schedule preferences and quiet mode | 2 | 4 |
| AI confirmation buttons | 5 | 5 |
| Morning/evening check-ins | 6 | 6 |
| Achievements and memory management | 6 | 6 |
| Privacy export and deletion controls | 7 | 7 |

Use Slack Block Kit rather than hardcoded HTML or a separate website. Test UI elements in Slack itself; the Block Kit Builder is for design and preview, not the final application runtime.

## 6. Edge Case Traceability Matrix

Use these IDs to connect implementation tasks with EdgeCases.md. Ranges include both endpoints. A phase owns initial implementation and verification; Phase 7 re-tests all applicable cases.

| Phase | Edge cases owned | Notes |
| --- | --- | --- |
| 1 | DB-03, DB-06, DB-07, DB-08, DB-10, JB-07, JB-09 | Database constraints, migration workflow, secure config, environment isolation. |
| 2 | SL-01–SL-05, SL-08–SL-09, ON-01–ON-05, ON-08, DB-01, PR-06 | Secure ingress, deduplication, fast acknowledgements, onboarding and tenant isolation. Exercise SL-02 again with AI in Phase 5. |
| 3 | TK-01–TK-08, ON-06–ON-07, DB-04–DB-05 | Ownership and task consistency; recheck linked reminder behavior after Phase 4. |
| 4 | SL-06–SL-07, SL-10–SL-11, RM-01–RM-15, NT-02–NT-04, NT-07–NT-09, DB-02, JB-01–JB-06, JB-08, JB-11 | Durable jobs, delivery uncertainty, time zone and notification rules. RM-13–RM-14 apply when recurring reminders are supported; NT-08 may use an explicit no-overnight MVP policy. |
| 5 | AI-01–AI-13, PR-08–PR-09, JB-10 | AI response validation, user consent, prompt safety, resource limits. |
| 6 | NT-01, NT-05–NT-06, NT-10, PR-01–PR-03, PR-07 | Opt-in check-ins, private achievements and memory consent. |
| 7 | PR-04–PR-05, PR-10–PR-12, DB-09 | Complete privacy, export, deletion and cleanup workflows; regress all earlier cases. |
| 8 | Re-test DB-07, DB-10, JB-05–JB-09, SL-06, SL-10 | Real deployment verification and demonstration; no new feature work unless required to resolve defects. |

For every covered ID, mark one of: NOT STARTED, IN PROGRESS, PASSED, FAILED, or DEFERRED. A deferred item needs a written reason and must not be a critical case applicable to the released MVP.

Example tracking entry:

| ID | Test scenario | Status | Evidence |
| --- | --- | --- | --- |
| RM-10 | Two workers try to deliver one reminder | NOT STARTED | Add test file and run output |
| AI-02 | AI produces invalid JSON | NOT STARTED | Mocked provider test |
| PR-04 | Employee deletes application data | NOT STARTED | Deletion and replay integration test |

## 7. Suggested Git Workflow

Use one working branch per phase or cohesive feature, with a stable main branch.

```text
main
feat/phase-1-foundation
feat/phase-2-slack-onboarding
feat/phase-3-tasks
feat/phase-4-reminders
feat/phase-5-ai
feat/phase-6-personalization
feat/phase-7-privacy-testing
feat/phase-8-deployment
```

Example commit messages:

- chore: initialize TypeScript and Prisma project
- feat: implement Slack onboarding and App Home
- feat: add personal task management
- feat: schedule reminders through durable jobs
- feat: integrate Gemma with validated action proposals
- feat: support opt-in check-ins and approved memories
- fix: prevent duplicate reminder deliveries
- test: verify privacy and ownership boundaries

Before merging a branch, run type checks, tests, and any new migration verification. Never commit .env files or tokens.

## 8. Master Progress Checklist

- [ ] Phase 0 — Decide scope and prepare development workspace
- [ ] Phase 1 — Project setup, Prisma, database and CI
- [ ] Phase 2 — Slack bot, onboarding and App Home
- [ ] Phase 3 — Task management
- [ ] Phase 4 — Reminders and durable jobs
- [ ] Phase 5 — AI conversations
- [ ] Phase 6 — Personalization and check-ins
- [ ] Phase 7 — Privacy, security and full testing
- [ ] Phase 8 — Deployment and assignment submission

A phase is considered done only when its deliverable is demonstrable and its relevant tests pass. Checkboxes are intentionally empty because implementation has not yet been performed.

## 9. What to Defer if Time Is Limited

Prefer a complete, safe vertical slice over a broad but unreliable feature set.

| Keep in MVP | Defer if needed |
| --- | --- |
| DMs, App Home, basic modals | Separate React dashboard |
| Two bot scopes | Shortcuts and additional permission scopes |
| Create/complete tasks | Advanced task analytics |
| One-time reminders, cancel and snooze | Complex monthly recurrence |
| Natural-language assistance | Multi-model orchestration |
| Opt-in morning check-in | Extra proactive coaching flows |
| Basic approved memory and deletion | Advanced memory personalization |
| User preferences and privacy | Multi-workspace OAuth distribution |

If a feature is deferred, hide its entry points or mark it unavailable, update the documentation, and keep the existing user journey complete. Never defer applicable critical privacy, authorization, or duplicate-delivery protections simply to meet a deadline.

## 10. Final Expected Result

WorkBuddy should be a functional Slack-native AI companion. Employees can open the app, configure preferences, converse, create personal tasks and reminders, celebrate accomplishments, and control what is remembered. It should deliver useful support without noisy notifications or unnecessary workplace access.

This plan deliberately builds deterministic Slack features before AI, so the core app is still functional when the AI provider is unavailable. The 14-day target, single-workspace deployment, and optional-feature deferrals are planning assumptions, not proven estimates or completed work.
