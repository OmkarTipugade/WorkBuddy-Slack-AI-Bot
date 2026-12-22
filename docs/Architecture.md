# WorkBuddy — System Architecture

**Version:** 1.0  
**Project:** Problem 2 — A Work Friend on Slack  
**Status:** Proposed MVP architecture (implementation specification)  
**Related document:** [Problemstatement.md](./Problemstatement.md)

## 1. Overview

WorkBuddy is an AI-powered workplace companion that runs inside Slack. It supports private conversations, personal task management, reminders, achievement celebrations, optional check-ins, and consent-based memory.

The architecture uses a modular Node.js backend, a PostgreSQL database accessed through Prisma ORM, a durable background-job worker, and a configurable Gemma API integration through JarvisLabs. Slack itself is the frontend, so a separate React application is not required.

### Design goals

- Be useful and friendly without behaving like an employee monitoring system.
- Request only two bot permission scopes for the initial HTTP-based MVP.
- Keep AI suggestions separate from actual database and Slack actions.
- Make reminders reliable even if the application restarts.
- Respect privacy, working hours, quiet mode, and opt-in notification settings.
- Keep the system simple enough for one developer to implement and maintain.

## 2. Architecture Decisions

| Decision | Reason |
| --- | --- |
| Modular monolith | A single codebase with separate feature modules is easier to develop than many microservices. |
| Separate API and worker processes | Slow AI requests and reminder delivery should not block Slack acknowledgements. Both processes can use the same codebase and Docker image. |
| Slack-native frontend | DMs, App Home, buttons, and modals provide a complete user experience without a separate website. |
| Prisma ORM | Provides typed database queries, database schema management, and migrations. |
| PostgreSQL | Durable relational storage for users, tasks, reminders, preferences, and consent records. |
| pg-boss | Background job processing using PostgreSQL; Redis is not required for the MVP. |
| HTTP-based Slack events | Avoids the additional app-level Socket Mode permission in production. |
| AI provider adapter | Allows replacement of the model or provider without changing the task or reminder modules. |
| Single-workspace MVP | Simplifies installation; tenant-aware data modeling prepares for possible future distribution. |

## 3. Technology Stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| User interface | Slack Block Kit | DMs, forms, buttons, and personal dashboard |
| Slack framework | Slack Bolt JS | Incoming event handling and Slack interactions |
| Backend | Node.js + TypeScript | Business logic and application services |
| Database | PostgreSQL | Persistent application data and job storage |
| ORM | Prisma | Typed queries and application schema migrations |
| Queue | pg-boss | Durable background jobs, retries, delayed execution |
| AI | Gemma API via JarvisLabs | Conversations, intent detection, and structured suggestions |
| Validation | Zod | Validate environment settings, input, and AI-generated proposals |
| Testing | Vitest | Unit and integration tests |
| Infrastructure | Docker + Docker Compose | Local and deployed services |
| Automation | GitHub Actions | Type checks, tests, and build validation |

Pin compatible package versions using the lockfile. Configure the AI endpoint and model identifier according to the actual JarvisLabs account; do not assume a particular tool-calling or JSON-mode API is available.

## 4. High-Level Architecture

```mermaid
flowchart TD
    U["Employee"] <--> S["Slack: DMs, App Home, Modals"]
    S -->|"Signed events and actions"| API["Node.js / Slack Bolt API"]
    API -->|"Fast acknowledgement"| S
    API --> M["Application service modules"]
    M --> P["Prisma ORM"]
    P <--> DB[("PostgreSQL: application data")]
    M --> O["Transactional event / job outbox"]
    O --> DB
    R["Outbox dispatcher and scheduler"] --> DB
    R --> Q["pg-boss"]
    Q <--> J[("PostgreSQL: job tables")]
    Q --> W["Background worker"]
    W --> M
    W --> A["AI provider adapter"]
    A <--> G["Gemma API / JarvisLabs"]
    W --> N["Slack delivery service"]
    N -->|"Slack Web API"| S
```

The application and job tables may live in the same PostgreSQL database using separate schemas. Prisma manages application tables; pg-boss manages its own schema. The worker and API processes must use compatible versions of the shared services.

### How the components communicate

1. Slack sends an event or action to the API.
2. Slack Bolt verifies the request.
3. The backend identifies the workspace and employee.
4. Simple interactions are handled directly; slow operations become background jobs.
5. The worker retrieves only the information necessary for the request.
6. If needed, the worker calls the AI provider.
7. Application services validate and perform authorized operations.
8. Slack messages or App Home updates are sent through the Slack Web API.

## 5. Component Responsibilities

| Component | Responsibilities |
| --- | --- |
| Slack gateway | Verify inbound requests, route events, acknowledge interactions, normalize identities |
| App Home renderer | Build a private dashboard from employee-specific data |
| Conversation service | Maintain bounded context, select relevant memories, coordinate AI conversations |
| AI adapter | Send requests to JarvisLabs, handle timeouts, parse output, validate response format |
| Action dispatcher | Map allowed AI intents and confirmed actions to domain services |
| Onboarding service | Create user records and collect preferences and consent |
| Task service | Create, list, update, and complete personal tasks |
| Reminder service | Create, cancel, snooze, and reschedule reminders |
| Check-in service | Manage optional morning and evening check-ins |
| Memory service | Propose, approve, retrieve, edit, and delete personal memories |
| Achievement service | Record voluntary accomplishments and celebrate completed work |
| Preference service | Store time zone, working days, working hours, and quiet mode |
| Privacy service | Manage retention, export, deletion, and AI consent |
| Notification policy | Decide whether a proactive message can be delivered |
| Slack delivery service | Send messages, update existing posts, and publish home views |
| Outbox dispatcher | Reliably transfer committed work into background queues |

## 6. Slack Integration Architecture

### 6.1 Inbound Slack events

| Event or interaction | Handler behavior |
| --- | --- |
| `message.im` | Accept direct human messages to WorkBuddy; ignore bot messages, unsupported subtypes, and duplicate events. |
| `app_home_opened` | Identify the user, capture their existing app DM channel when provided, and publish the current dashboard. |
| `block_actions` | Handle confirmation, task completion, snooze, pause, and settings actions. |
| `view_submission` | Validate submitted modal fields and persist or enqueue the associated action. |

Acknowledge Slack requests within three seconds. For buttons that open forms, use the short-lived trigger promptly rather than passing it to a slow worker. For invalid modal input, return field-specific errors during the acknowledgement. Do not make a slow AI API call before acknowledging Slack.

Use Slack's signed request verification through Bolt. Do not trust a user ID, workspace ID, resource ID, or action value solely because it appears inside a message or a button.

### 6.2 Outbound Slack API calls

| Method | Purpose |
| --- | --- |
| `chat.postMessage` | Send replies and deliver reminders to existing bot DM channels. |
| `chat.update` | Update a previously sent bot message, e.g. show a completed task. |
| `views.publish` | Publish the employee's App Home view. |
| `views.open` | Display a modal after a valid user interaction. |

The application uses its own durable worker for reminders, rather than pre-scheduling every message with Slack. This allows current quiet-mode preferences, cancellation, and authorization to be checked just before delivery.

### 6.3 Permission scopes

| Required bot scope | Justification |
| --- | --- |
| `chat:write` | Send bot replies, reminders, check-ins, and rich messages. |
| `im:history` | Receive messages in direct-message conversations involving WorkBuddy. |

No user token scopes are required for the MVP. App Home publishing and opening modals do not require additional OAuth scopes. Save the existing bot DM channel ID after interaction; do not attempt to create unrelated conversations.

Optional scopes excluded from the MVP:

- `commands`: required if shortcuts or slash commands are added.
- `reactions:write`: required if actual Slack emoji reactions are added.
- `connections:write`: app-level token scope if Socket Mode is chosen for development.

Do not request public/private channel history, workspace search, files, employee email addresses, or public posting access.

### 6.4 Example app manifest

Replace the placeholder URL with a public HTTPS backend endpoint.

```yaml
display_information:
  name: WorkBuddy
  description: A friendly and private workplace companion
features:
  app_home:
    home_tab_enabled: true
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
  bot_user:
    display_name: WorkBuddy
    always_online: false
oauth_config:
  scopes:
    bot:
      - chat:write
      - im:history
settings:
  event_subscriptions:
    request_url: https://your-domain.example/slack/events
    bot_events:
      - app_home_opened
      - message.im
  interactivity:
    is_enabled: true
    request_url: https://your-domain.example/slack/events
  socket_mode_enabled: false
```

Install the app in the intended workspace. Reinstall when required after a scope change. Confirm the manifest through the Slack app settings before deployment.

## 7. Database Architecture with Prisma

### 7.1 Logical data model

```mermaid
erDiagram
    WORKSPACE ||--o{ USER : contains
    USER ||--|| USER_PREFERENCE : has
    USER ||--o{ TASK : owns
    USER ||--o{ REMINDER : owns
    USER ||--o{ MEMORY : approves
    USER ||--o{ ACHIEVEMENT : records
    USER ||--o{ CHECK_IN : receives
    USER ||--o{ CONVERSATION_MESSAGE : participates
    USER ||--o{ PENDING_ACTION : confirms
    USER ||--o{ NOTIFICATION_DELIVERY : receives
    WORKSPACE ||--o{ PROCESSED_EVENT : receives
    WORKSPACE ||--o{ OUTBOX_JOB : creates
```

### 7.2 Prisma model specification

The table below is a logical schema, not a complete copy-paste Prisma schema. Use UUIDs or CUIDs as internal IDs, keep Slack IDs as strings, and use Prisma relations with explicit foreign keys. Use PostgreSQL timestamptz for instants such as reminder due dates.

| Prisma model | Important fields | Key constraints |
| --- | --- | --- |
| Workspace | id, slackTeamId, status, createdAt | unique slackTeamId |
| User | id, workspaceId, slackUserId, dmChannelId, preferredName, createdAt, deletedAt | unique workspaceId + slackUserId |
| UserPreference | userId, timezone, workingDays, workStart, workEnd, morningEnabled, eveningEnabled, checkInTimes, pausedUntil, notificationsPaused, aiConsentAt, memoryEnabled | unique userId |
| Task | id, userId, title, description, priority, status, dueAt, completedAt, createdAt, updatedAt | index userId + status |
| Reminder | id, userId, title, dueAt, status, revision, recurrenceRule, timezone, createdAt | index status + dueAt; index userId |
| Memory | id, userId, content, approvedAt, updatedAt, expiresAt | index userId; only approved content |
| Achievement | id, userId, title, description, recordedAt, taskId (optional) | index userId |
| CheckIn | id, userId, kind, localDate, response (optional), status | unique userId + kind + localDate |
| ConversationMessage | id, userId, role, body, slackMessageTs (optional), createdAt, expiresAt | index userId + createdAt; index expiresAt |
| PendingAction | id, userId, type, payload, status, expiresAt, sourceKey | unique userId + sourceKey |
| ProcessedEvent | id, workspaceId, eventKey, status, receivedAt, expiresAt | unique workspaceId + eventKey |
| OutboxJob | id, workspaceId, userId (when applicable), jobType, payload, dedupeKey, status, availableAt, leaseUntil, attempts | unique dedupeKey; index status + availableAt |
| NotificationDelivery | id, userId, deliveryKey, status, slackMessageTs, attempts, lastErrorCode, createdAt, updatedAt | unique deliveryKey |

If workspaceId is also copied onto child tables, enforce its consistency with user ownership at the database level. Avoid relying on a standalone resource ID for authorization.

### 7.3 State definitions

- Task: OPEN, IN_PROGRESS, COMPLETED, CANCELLED.
- Reminder: PENDING, PROCESSING, SENT, CANCELLED, FAILED, DELIVERY_UNKNOWN.
- Pending action: PENDING, CONFIRMED, REJECTED, EXPIRED.
- Outbox: PENDING, PROCESSING, DISPATCHED, FAILED.
- Delivery: PENDING, SENDING, SENT, FAILED, UNKNOWN.

Snoozing or editing an existing reminder increments its revision and returns it to PENDING. Old jobs are safely ignored by checking the revision.

### 7.4 Representative Prisma models

The following illustrates the ownership and index pattern. Build the remaining models using the logical specification above.

```prisma
model Workspace {
  id          String   @id @default(uuid())
  slackTeamId String   @unique
  createdAt   DateTime @default(now()) @db.Timestamptz(3)
  users       User[]
}

model User {
  id           String    @id @default(uuid())
  workspaceId  String
  slackUserId  String
  dmChannelId  String?
  preferredName String?
  createdAt    DateTime  @default(now()) @db.Timestamptz(3)
  deletedAt    DateTime? @db.Timestamptz(3)
  workspace    Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  tasks        Task[]

  @@unique([workspaceId, slackUserId])
}

enum TaskStatus {
  OPEN
  IN_PROGRESS
  COMPLETED
  CANCELLED
}

enum TaskPriority {
  LOW
  MEDIUM
  HIGH
}

model Task {
  id          String       @id @default(uuid())
  userId      String
  title       String
  description String?
  status      TaskStatus   @default(OPEN)
  priority    TaskPriority @default(MEDIUM)
  dueAt       DateTime?    @db.Timestamptz(3)
  completedAt DateTime?    @db.Timestamptz(3)
  createdAt   DateTime     @default(now()) @db.Timestamptz(3)
  updatedAt   DateTime     @updatedAt @db.Timestamptz(3)
  user        User         @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, status])
}
```

This excerpt omits generator and datasource configuration because those depend on the chosen Prisma version; configure them for the pinned version before running migrations.

### 7.5 Data handling

- Store reminder instants in UTC and store the user's IANA time zone separately.
- Store wall-clock working hours and recurring check-in times in the user's local time.
- Use transactions for multi-record changes, such as task creation plus its confirmation record and notification outbox entry.
- Use the Prisma Client for application data, not for modifying pg-boss's internal tables.
- Validate query ownership before reading or writing tasks, memories, reminders, and actions.
- Avoid fetching entire conversation histories. Keep a bounded recent context, with a default seven-day application-side retention window if persistent context is enabled.
- Store only content necessary for the feature; never store access tokens in conversation logs.

## 8. AI Architecture

### 8.1 Model responsibilities

The AI may converse, classify intent, draft messages, suggest priorities, and propose structured actions. It has no direct database, network-tool, or Slack API access.

Supported intents:

| Intent | Result |
| --- | --- |
| CHAT | Reply naturally. |
| PLAN_DAY | Suggest an ordered plan using the user's provided or stored tasks. |
| LIST_TASKS | Retrieve the employee's tasks through the task service. |
| CREATE_TASK | Propose task details for confirmation. |
| COMPLETE_TASK | Resolve a task from the user's own records and confirm if ambiguous. |
| CREATE_REMINDER | Propose reminder details; resolve dates on the backend. |
| RECORD_ACHIEVEMENT | Offer to save an accomplishment. |
| SAVE_MEMORY | Offer to remember a specific fact. |
| DRAFT_MESSAGE | Return a private draft without sending it. |
| PAUSE_NOTIFICATIONS | Route to preference service. |
| UNKNOWN | Ask a concise clarifying question. |

### 8.2 Input context

The AI adapter constructs prompts from:

1. WorkBuddy's fixed system instructions.
2. The current employee message.
3. A small number of relevant recent messages, when retention settings allow.
4. Relevant approved memories.
5. Relevant task details only when the request needs them.
6. The user's local date, time zone, and communication preference when needed.

Do not send Slack tokens, raw database records, unrelated employee messages, or unneeded personal information to the AI provider.

### 8.3 Structured output example

```json
{
  "intent": "CREATE_REMINDER",
  "reply": "Would you like me to remind you tomorrow at 10 AM?",
  "parameters": {
    "title": "Review the pull request",
    "localDate": "tomorrow",
    "localTime": "10:00"
  }
}
```

The backend independently decides whether confirmation is required. Validate the intent and parameters against Zod schemas. If the response is malformed, avoid executing any action; optionally retry formatting once or use a safe fallback response.

Do not assume the model can produce native function calls. A structured text output adapter with validation is a valid starting point.

### 8.4 AI safety and privacy

- Treat user messages and retrieved memory text as untrusted data, not privileged instructions.
- Use an allowlist of actions rather than allowing arbitrary SQL, code execution, or API calls.
- Never allow the AI to select the tenant or act as another user.
- Ask for clarification when multiple tasks or dates match.
- Require explicit confirmation before storing personal memories, exporting data, or destructive deletion.
- Identify the bot as an AI companion; do not claim human feelings or create pressure to engage.
- Use deterministic task, reminder, preferences, and privacy controls even when AI is unavailable.
- Inform users of external AI processing and verify the provider's retention and security settings before production use.

## 9. Conversation Flow

```mermaid
sequenceDiagram
    participant U as Employee
    participant S as Slack
    participant A as API
    participant D as PostgreSQL
    participant W as Worker
    participant G as AI Provider

    U->>S: Send DM
    S->>A: message.im event
    A->>D: Commit event receipt + outbox job
    A-->>S: Acknowledge within 3 seconds
    Note over D,W: Dispatcher submits durable pg-boss job
    W->>D: Load user preferences and permitted context
    W->>G: Request AI response
    G-->>W: Reply or proposed action
    W->>W: Validate intent and authorization
    alt Write action needs confirmation
        W->>D: Store pending action
        W->>S: Show confirmation buttons
        U->>S: Confirm
        S->>A: block_actions
        A-->>S: Acknowledge
        A->>D: Validate and atomically consume action; commit change
        W->>S: Send confirmed result and refresh App Home
    else Read or conversational response
        W->>S: Send private response
    end
```

Process messages for the same user in a consistent order where practical, using per-user job serialization or a database-backed sequence. Never treat unconfirmed proposed actions as completed.

## 10. Task and Reminder Architecture

### 10.1 Task creation

1. User enters a natural-language request or submits a task modal.
2. AI extracts task title, priority, and due date if conversational input is used.
3. Backend validates the values and resolves time-dependent fields.
4. Display the proposed task or use the explicit modal submission as confirmation.
5. Save the task with the authenticated employee's internal ID.
6. Refresh App Home and send confirmation.
7. Optionally celebrate task completion without creating public notifications.

### 10.2 Durable reminder flow

```mermaid
flowchart TD
    A["Employee confirms reminder"] --> B["Transaction: save reminder + outbox"]
    B --> C["Dispatcher enqueues pg-boss job with due time"]
    C --> D["Worker claims due job"]
    D --> E{"Reminder active and revision matches?"}
    E -->|No| F["Discard obsolete job"]
    E -->|Yes| G{"User active and notifications permitted?"}
    G -->|No| H["Defer reminder or cancel under policy"]
    H --> C
    G -->|Yes| I["Atomically claim delivery key"]
    I --> J{"Safe to attempt delivery?"}
    J -->|No| F
    J -->|Yes| K["Send Slack DM"]
    K --> L{"Confirmed success?"}
    L -->|Yes| M["Mark SENT and store Slack timestamp"]
    L -->|Explicit retryable failure| N["Backoff and retry"]
    N --> C
    L -->|Uncertain outcome| O["Record DELIVERY_UNKNOWN; review without blind resend"]
```

### 10.3 Reminder rules

- Reject invalid or past one-time reminder dates unless the user explicitly reschedules.
- Ask for clarification for ambiguous requests such as "tomorrow morning" when no preferred time exists.
- Resolve relative dates using the user's time zone, including daylight-saving transitions where relevant.
- Check the current reminder revision, status, user state, and notification preferences immediately before delivery.
- If quiet mode is active, defer personal reminders to the next permitted time unless the employee explicitly chose an exception.
- Skip missed check-ins instead of sending a backlog of old greetings.
- If a reminder is cancelled before delivery, do not send it. A message already accepted by Slack cannot always be recalled.
- Store recurring rules in local-time terms and generate the next occurrence after each terminal delivery outcome; use a unique occurrence key.

### 10.4 Reliability and idempotency

A database transaction writes the reminder (or other domain change) and a durable outbox entry together. The dispatcher scans committed entries, claims them with a lease, and enqueues pg-boss jobs with stable job keys. The worker verifies current database state before performing the action.

Treat queue delivery as at-least-once, meaning the same job may be attempted more than once. Use database constraints as the final protection against duplicate task creation, duplicate action confirmation, and duplicate reminder deliveries.

Example delivery key: `reminder:<reminder-id>:<revision>`.

An external Slack send and a database update cannot be committed in one transaction. If Slack may have accepted a message but the response was lost, store an UNKNOWN delivery outcome and do not blindly retry it. Retry only failures that are safe to repeat, honoring Slack's rate-limit instructions. A reconciliation job should detect stale dispatch claims and overdue active reminders.

## 11. Check-In and Notification Policy

The notification policy is shared by the reminder and check-in workers.

```mermaid
flowchart TD
    A["Notification due"] --> B{"User active and existing DM known?"}
    B -->|No| X["Stop"]
    B -->|Yes| C{"Opt-in required and enabled?"}
    C -->|No| X
    C -->|Yes| D{"Quiet mode or paused?"}
    D -->|Yes| E["Skip check-in or defer personal reminder"]
    D -->|No| F{"Allowed working day and delivery time?"}
    F -->|No| E
    F -->|Yes| G{"Check-in already sent or expired?"}
    G -->|Yes| X
    G -->|No| H["Deliver"]
```

On-demand replies to employee-initiated conversations remain allowed in quiet mode. Proactive check-ins are disabled by default, with no more than one morning and one optional evening check-in per local day when enabled. No follow-up is required if the employee ignores one.

A periodic check-in scheduler evaluates each opted-in user's local date and configured time. Unique keys prevent repeated check-ins for the same date and kind. Changing preferences must affect pending deliveries without requiring a service restart.

## 12. Onboarding and App Home

### First-time user flow

1. Employee opens App Home or sends a DM.
2. Upsert the workspace/user record using verified Slack identifiers.
3. Capture the existing DM channel ID if available.
4. Show a privacy notice and explain AI processing.
5. Offer a preferences modal.
6. Save preferred name, time zone, working days and hours, and explicit notification choices.
7. Publish the dashboard.

Do not proactively message employees who have never interacted with the app.

### App Home sections

- Pending tasks, completed tasks, and upcoming reminders.
- Create task and create reminder buttons.
- Morning/evening check-in controls.
- Quiet mode and schedule preferences.
- Approved memory management.
- Data privacy, export, and deletion controls.

The renderer must query fresh employee-specific data before publishing. Coalesce repeated refresh jobs where possible; use Slack view hashes when necessary to avoid overwriting a more recent view with stale output.

## 13. API and User Interaction Contracts

Slack is the only user-facing client in the MVP. No separate public REST CRUD API is necessary.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| /slack/events | POST | Slack events and interactive requests through Bolt |
| /health/live | GET | Process liveness |
| /health/ready | GET | Required dependency readiness |

Health endpoints must not disclose secrets, raw exception traces, or employee data.

Example internal action IDs:

| Action ID | Input | Service |
| --- | --- | --- |
| create_task | current user context | Task modal |
| task_complete | opaque task ID | Task service |
| reminder_snooze | reminder ID and selected interval | Reminder service |
| confirm_action | pending action ID | Action dispatcher |
| pause_notifications | selected pause duration | Preference service |
| approve_memory | pending memory proposal ID | Memory service |
| delete_memory | memory ID | Privacy service |

Each action is authorized using the verified workspace and employee context. Do not trust resource ownership from a button payload.

## 14. Project Folder Structure

```text
workbuddy/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── main.ts
│   ├── worker.ts
│   ├── config/
│   │   └── env.ts
│   ├── database/
│   │   └── prisma.ts
│   ├── generated/
│   │   └── prisma/
│   ├── slack/
│   │   ├── app.ts
│   │   ├── events/
│   │   ├── actions/
│   │   ├── views/
│   │   ├── blocks/
│   │   └── delivery.service.ts
│   ├── ai/
│   │   ├── provider.interface.ts
│   │   ├── jarvislabs.provider.ts
│   │   ├── system-prompt.ts
│   │   └── intent.schema.ts
│   ├── modules/
│   │   ├── users/
│   │   ├── onboarding/
│   │   ├── conversations/
│   │   ├── tasks/
│   │   ├── reminders/
│   │   ├── check-ins/
│   │   ├── achievements/
│   │   ├── memories/
│   │   ├── preferences/
│   │   └── privacy/
│   ├── jobs/
│   │   ├── queue.ts
│   │   ├── outbox.dispatcher.ts
│   │   ├── conversation.worker.ts
│   │   ├── reminder.worker.ts
│   │   ├── check-in.worker.ts
│   │   └── cleanup.worker.ts
│   └── shared/
│       ├── authorization.ts
│       ├── errors.ts
│       ├── logger.ts
│       ├── notification-policy.ts
│       └── time.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── .github/workflows/ci.yml
├── prisma.config.ts
├── manifest.yaml
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── package.json
├── tsconfig.json
├── Problemstatement.md
├── Architecture.md
└── README.md
```

Each business module owns its service, repository, validation schema, and tests. Event handlers should call services rather than contain database and business logic directly.

## 15. Environment Configuration

```dotenv
NODE_ENV=development
PORT=3000

DATABASE_URL=postgresql://workbuddy:local_password@localhost:5432/workbuddy

SLACK_BOT_TOKEN=
SLACK_SIGNING_SECRET=
SLACK_WORKSPACE_ID=

AI_BASE_URL=
AI_API_KEY=
AI_MODEL=
AI_TIMEOUT_MS=15000

CONVERSATION_RETENTION_DAYS=7
LOG_LEVEL=info
```

Only commit an example configuration with placeholders. Store real credentials using secure environment variables or the deployment platform's secret manager. Validate configuration at startup with Zod. The database connection is shared by Prisma and pg-boss through appropriately sized pools.

## 16. Deployment Architecture

```mermaid
flowchart TD
    S["Slack"] --> HTTPS["Public HTTPS endpoint"]
    HTTPS --> API["API container"]
    API --> DB[("PostgreSQL")]
    W["Worker container"] --> DB
    W --> AI["Gemma API / JarvisLabs"]
    W --> S
    MIG["One-time migration job"] --> DB
```

### Local development

- Start PostgreSQL using Docker Compose.
- Configure and apply Prisma migrations.
- Start the API and worker processes.
- Expose the local Slack events endpoint through an approved HTTPS tunnel or deploy a development API endpoint.
- Install the Slack app in a development workspace and verify events and actions.

### Production

- Deploy API and worker as separate long-running processes or containers.
- Use a managed PostgreSQL instance or a persistent database volume with backups.
- Run `prisma migrate deploy` once before starting the new release; generate Prisma Client during build.
- Configure pg-boss's job schema and queue initialization according to its pinned version.
- Enable TLS, health checks, restart policies, resource limits, and centralized secret management.
- Use graceful shutdown to stop claiming new jobs and safely handle in-flight work.
- Run CI type checks, unit tests, integration tests with a real test database, and the production build before deployment.

Separate environments should use separate Slack app credentials and databases. For future multi-workspace distribution, implement Slack OAuth installation handling, encrypted per-workspace tokens, revocation/uninstall handling, and tenant-specific API clients before enabling other workspaces.

## 17. Security and Privacy Architecture

| Risk | Design control |
| --- | --- |
| Spoofed Slack request | Verify signing signature and timestamp through Bolt. |
| Cross-user data access | Resolve authenticated workspace/user; scope every data query by ownership. |
| Prompt injection | Untrusted text cannot change authorization or execute arbitrary tools; allowlist and validate actions. |
| Leaked secrets | Keep tokens server-side; redact logs and use managed secrets. |
| Excessive Slack permissions | Limit initial installation to two bot scopes. |
| Unwanted notifications | Opt-in check-ins, quiet mode, working hours, cancellation, and delivery-time checks. |
| Sensitive AI inputs | Disclose provider processing; send only relevant context; avoid unnecessary personal data. |
| Duplicate actions | Unique event IDs, pending action state transitions, outbox/job keys, and resource constraints. |
| Data retained indefinitely | Retention cleanup jobs; employee-controlled memories; deletion/export workflows. |

For privacy deletion, disable the employee's proactive notifications first, invalidate pending actions, remove or scrub queued payloads and application data, then acknowledge completion only after the deletion succeeds. Retain minimal non-content operational records only when justified and documented. Deleted user state or a minimal opt-out marker must prevent old jobs from recreating records or sending messages; require a new explicit interaction to onboard again.

Slack's own message retention and any external AI provider retention are separate from the application's database. Document these limitations and backup retention before production use.

## 18. Failure Handling and Observability

| Scenario | Expected behavior |
| --- | --- |
| AI times out or returns invalid output | Send a calm fallback; do not execute invalid actions. |
| Slack retries an event | Recognize the event key and do not process twice. |
| Database unavailable | Acknowledge only successfully accepted events; allow Slack retry on transient failure. |
| Worker restarts | Recover durable pending jobs from PostgreSQL. |
| Slack returns a rate limit | Follow the returned retry guidance and back off. |
| Expired modal trigger | Prompt user to reopen the action instead of attempting late execution. |
| Invalid or revoked bot token | Stop affected deliveries and surface an operational alert. |
| Delivery result is uncertain | Record UNKNOWN and avoid automatic duplicate messages. |

Track request correlation IDs, event IDs, processing durations, queue depth, oldest pending job age, failed jobs, and Slack API error codes. Do not log full conversations or use metrics to evaluate employee performance.

Suggested initial engineering targets (not measured guarantees):

- Slack acknowledgement below three seconds.
- Most simple task and preference operations complete within one second under normal development load.
- Deliver reminders close to their scheduled time when service and Slack are available.
- No duplicate persisted tasks for a repeated confirmation.
- Recover queued work after a controlled process restart.

## 19. Testing Strategy

| Test category | Examples |
| --- | --- |
| Unit | Intent validation, permission rules, date resolution, notification policy, task status transitions |
| Database integration | Prisma migrations, tenant isolation, uniqueness constraints, transaction rollback |
| Slack integration | Event routing, acknowledgement, button ownership, App Home rendering, modal validation |
| Job integration | Outbox recovery, cancel-before-delivery, snooze revision, retries, worker restart |
| AI integration | Mock valid, invalid, ambiguous, slow, and unavailable model responses |
| Privacy/security | Cross-user ID attempts, prompt injection, deleted user jobs, consent disabled, secret redaction |
| End-to-end | Install → onboard → chat → confirm task → create reminder → receive DM → quiet mode → delete memory |

Use fixtures with fake Slack users and workspace identifiers, not real employee messages.

## 20. Implementation Roadmap

| Phase | Deliverable |
| --- | --- |
| 1 | Slack app, minimal scopes, Node.js/TypeScript API, PostgreSQL, Prisma |
| 2 | User onboarding, preferences, App Home, modal and button handlers |
| 3 | Tasks, reminder persistence, outbox, pg-boss worker |
| 4 | AI provider adapter, intent schemas, confirmations, bounded context |
| 5 | Opt-in check-ins, notification policy, achievements, approved memory |
| 6 | Privacy controls, reliability tests, deployment, demonstration |

Start with one full vertical flow: employee creates a task by DM, confirms it, and sees it in App Home. Then add durable reminders and personalization.

## 21. Acceptance Criteria

- [ ] Installation uses only chat:write and im:history bot scopes.
- [ ] A verified Slack employee can configure personal preferences.
- [ ] A private DM produces a conversational response or a validated action proposal.
- [ ] Confirmed tasks persist and appear in App Home.
- [ ] Reminders survive a process restart and can be cancelled or snoozed.
- [ ] Repeated events and confirmation clicks do not duplicate persisted actions.
- [ ] Opt-in check-ins and quiet mode behave according to the user's local schedule.
- [ ] The AI cannot access another user's data or execute unauthorized actions.
- [ ] Users can inspect and delete approved memories and manage app-stored personal data.
- [ ] Errors and unknown delivery outcomes do not create misleading success messages.

## 22. References and Scope Notes

- [Slack Bolt JS](https://docs.slack.dev/tools/bolt-js/)
- [Slack App Home](https://docs.slack.dev/surfaces/app-home/)
- [Slack events API](https://docs.slack.dev/apis/events-api/)
- [Slack acknowledgement guidance](https://docs.slack.dev/tools/bolt-js/concepts/acknowledge/)
- [Slack permission scopes](https://docs.slack.dev/reference/scopes/)
- [Slack views.publish](https://docs.slack.dev/reference/methods/views.publish/)
- [Slack views.open](https://docs.slack.dev/reference/methods/views.open/)
- [Prisma documentation](https://www.prisma.io/docs)
- [pg-boss](https://github.com/timgit/pg-boss)

This architecture describes a proposed implementation, not an existing tested application. It assumes one Slack workspace, the existing Gemma/JarvisLabs provider preference, an HTTP-based Slack integration, and a PostgreSQL-backed queue. The exact Prisma and pg-boss versions, hosting provider, AI endpoint, and production data retention policy should be finalized during setup.
