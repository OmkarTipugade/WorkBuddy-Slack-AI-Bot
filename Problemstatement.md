# A Work Friend on Slack

## 1. Original Assignment

> Decide what a "work friend" on Slack should be, then build one. Make the most of what a Slack bot can do while asking for as few permissions as possible.
>
> Things to think about: What makes a colleague feel like a friend rather than a tool? Which Slack surfaces suit this best: DMs, App Home, shortcuts, modals, reactions, or scheduled messages? How does it stay useful without becoming noise? List every permission scope you request and why you need it.

## 2. Project Name

**WorkBuddy — Your AI Workplace Companion**

## 3. Problem Statement

Employees often use Slack to communicate with colleagues, discuss projects, manage daily work, and share updates. However, managing multiple tasks, remembering deadlines, asking for help, and staying organized throughout the day can be difficult.

Most workplace bots focus on completing commands and sending notifications. They may not provide personalized support, understand conversational requests, or respect an individual's preferred working style. Too many automated notifications can also cause distractions. An application that requests unnecessary access to workplace conversations may create privacy concerns.

There is a need for a friendly, reliable, and privacy-conscious Slack companion that helps employees manage their work through natural conversations without monitoring them or interrupting them unnecessarily.

## 4. Proposed Solution

WorkBuddy is a Slack-native AI assistant designed to behave like a supportive workplace companion rather than a traditional command-based tool. It allows employees to talk naturally, organize tasks, schedule reminders, celebrate achievements, and receive optional personalized check-ins.

The app operates primarily through private direct messages and Slack App Home. Employees control what information is remembered, when notifications arrive, and whether proactive features are enabled. WorkBuddy openly identifies itself as an AI assistant rather than a human colleague.

## 5. Project Objectives

- Make workplace assistance feel friendly, natural, and personalized.
- Help employees organize daily activities and remember important commitments.
- Reduce unnecessary interruptions through configurable notifications and quiet hours.
- Provide useful functionality entirely within Slack.
- Request only the Slack permissions necessary for the selected features.
- Protect employee privacy and prevent workplace surveillance.

## 6. Target Users

- Developers and other employees working in Slack-based teams.
- Remote and hybrid workers.
- New employees who need help organizing their daily work.
- Anyone who prefers conversational task management to a separate productivity tool.

## 7. Core Functional Requirements

| Feature | Description |
| --- | --- |
| AI conversation | Respond to natural-language requests, brainstorm ideas, and offer practical work support. |
| Employee onboarding | Collect preferred name, time zone, working hours, and notification preferences. |
| Personal dashboard | Display tasks, reminders, and settings in Slack App Home. |
| Task management | Create, prioritize, update, and complete personal tasks. |
| Smart reminders | Schedule, snooze, reschedule, and cancel reminders. |
| Daily check-ins | Offer optional morning planning and evening reflection. |
| Achievement celebration | Acknowledge completed tasks and voluntarily shared achievements. |
| Approved memory | Remember information only when the employee agrees to save it; provide edit and delete controls. |
| Communication support | Privately draft work messages, feedback, and status updates. |
| Quiet mode | Pause proactive messages and respect working hours and working days. |
| Privacy controls | Manage stored personal information, conversation retention, and notification consent. |

## 8. Slack Surfaces

| Surface | Use |
| --- | --- |
| Direct messages | Main conversational interface. |
| App Home | Personal dashboard and preference controls. |
| Modals | Forms for tasks, reminders, onboarding, and settings. |
| Interactive buttons | Confirm actions, complete tasks, snooze reminders, and pause notifications. |
| Scheduled messages | Deliver requested reminders and opted-in check-ins. |
| Shortcuts | Optional future feature for quickly accessing WorkBuddy or converting a selected message into a task. |
| Reactions | Optional future feature for genuine Slack emoji reactions. |

Public channels are not required for the core experience. A separate web frontend is not required for the MVP.

## 9. Minimum Slack Permissions

The initial HTTP-based MVP requests only these bot token scopes:

| Scope | Justification |
| --- | --- |
| `chat:write` | Send bot replies, reminders, check-ins, and interactive messages. |
| `im:history` | Receive messages in direct-message conversations involving WorkBuddy. |

App Home publishing and opening modals do not require additional OAuth scopes. Notifications use an existing bot DM conversation established by the employee.

### Optional Permissions — Not Requested for the Initial MVP

| Scope | When Needed |
| --- | --- |
| `commands` | Global shortcuts, message shortcuts, or slash commands. |
| `reactions:write` | Adding actual Slack emoji reactions. |
| `connections:write` | App-level token for Socket Mode if adopted for local development. |

WorkBuddy does not need access to public or private channel history, coworker DMs, employee email addresses, workspace files, or workspace-wide search. It does not request user token scopes.

## 10. Notification and Privacy Principles

- Disable proactive check-ins by default and require explicit opt-in.
- Respect user-selected time zones, working hours, and quiet mode.
- Never repeatedly follow up on ignored check-ins.
- Request confirmation before saving personal memories or creating ambiguous reminders.
- Avoid employee monitoring, productivity scoring, and manager access to private conversations.
- Inform users when relevant message content is processed by an external AI provider.
- Store only necessary data, isolate employee records by workspace and user, and protect credentials.
- Allow users to view, edit, and delete application-stored personal data.
- Clearly distinguish deleting WorkBuddy's stored data from deleting Slack's retained messages.

## 11. Recommended Technology Stack

| Technology | Purpose |
| --- | --- |
| Node.js | Run the backend. |
| TypeScript | Provide type-safe application development. |
| Slack Bolt JS | Integrate Slack events and interactive actions. |
| Slack Block Kit | Build the interface inside Slack. |
| PostgreSQL | Store application data. |
| Prisma ORM | Define database models, perform type-safe queries, and manage migrations. |
| pg-boss | Process background jobs and scheduled reminders. |
| Gemma API via JarvisLabs | Understand natural-language messages and generate responses. |
| Zod | Validate input and structured AI actions. |
| Docker | Simplify local development and deployment. |
| Vitest | Test application logic. |
| GitHub Actions | Automate tests and code checks. |

Prisma manages application records; pg-boss manages its own job tables. The AI proposes actions, while the backend validates permissions and executes authorized operations.

## 12. Non-Functional Requirements

- Acknowledge Slack interaction requests promptly, within Slack's three-second requirement.
- Process slow AI requests and reminders in background jobs.
- Prevent duplicate actions when Slack retries events.
- Handle API failures, rate limits, and unavailable AI services gracefully.
- Protect Slack tokens, AI API keys, and private user records.
- Maintain a modular codebase that can be extended later.

## 13. Minimum Viable Product (MVP)

- [ ] Slack app installation with two bot permission scopes.
- [ ] Private AI conversations.
- [ ] User onboarding and preference management.
- [ ] App Home dashboard.
- [ ] Task creation, updating, and completion.
- [ ] Scheduled reminders with snooze and cancellation.
- [ ] Opt-in morning check-ins.
- [ ] Approved memory management.
- [ ] Quiet mode and privacy controls.

## 14. Expected Outcome and Success Criteria

A working Slack application that demonstrates the difference between a tool that simply executes commands and an AI companion that helps employees through natural, considerate interactions.

The MVP is successful when an employee can install or access the app, configure preferences, converse naturally, manage tasks, receive requested reminders, and control saved information and notifications. The app must perform these functions with only the two required bot scopes, without reading unrelated workplace conversations or creating duplicate notifications.

The application should be evaluated on usefulness, task and reminder accuracy, reliability, user control, and minimal permission usage rather than employee productivity scores.

## 15. Official Slack References

- [Slack App Home](https://docs.slack.dev/surfaces/app-home/)
- [Slack Bolt for JavaScript](https://docs.slack.dev/tools/bolt-js/)
- [Slack Permission Scopes](https://docs.slack.dev/reference/scopes/)
- [Slack Shortcuts](https://docs.slack.dev/interactivity/implementing-shortcuts/)
- [Slack Events API](https://docs.slack.dev/apis/events-api/)

## 16. Scope Assumptions

The first release is intended for a single development workspace. Multi-workspace distribution, public channel features, advanced shortcuts, and separate administration dashboards are outside the initial MVP. These may be considered after the core experience is stable and the privacy and permission implications have been reviewed.
