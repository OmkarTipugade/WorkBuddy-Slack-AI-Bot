# Phase 0 — Scope, Defaults, and Preparation

## 1. MVP Scope & Required Slack Permissions

**Included in MVP:**
- Slack installation and private DMs (`message.im`)
- Onboarding and personalized App Home (`app_home_opened`)
- Personal task management (create, edit, complete, cancel)
- Personal reminders (create, list, edit, snooze, reschedule, cancel)
- Opt-in morning and evening check-ins
- Context-aware AI replies and private communication drafts (Gemma via JarvisLabs)
- Consent-based memories and private achievement celebrations
- Quiet mode, work schedule, and privacy controls (export/delete)
- Durable background jobs (`pg-boss` + transactional outbox), tests, and deployment

**Out of scope for initial HTTP-based MVP:**
- React, Tailwind, Redis, separate microservices, web admin UI
- Shortcuts, actual emoji reactions, Socket Mode, multi-workspace OAuth distribution
- Channel history, employee email, workspace-wide search, file access, user token scopes
- Recurring reminders and overnight work schedules (post-MVP)

**Required Bot Scopes (only 2):**

| Scope | Purpose |
| --- | --- |
| `chat:write` | Send messages as WorkBuddy |
| `im:history` | Receive messages sent to WorkBuddy in its own DMs |

## 2. Slack Surface Mapping

| UI Feature | Slack Surface |
| --- | --- |
| Welcome & dashboard overview | App Home tab (`app_home_opened`) |
| Onboarding & preferences / settings | Modal opened from App Home (no separate Settings tab) |
| Create / edit task | Modal opened from App Home or DM |
| Task list & quick complete/cancel | App Home blocks + action buttons |
| Create / edit reminder | Modal opened from App Home |
| Reminder delivery & snooze/done/cancel | Private DM with Block Kit buttons |
| Conversational AI & confirmations | Private DM with confirm/cancel buttons |
| Morning / evening check-ins | Private DM (opt-in only) |
| Approved memory & achievements | App Home sections + modal for edit/delete |
| Privacy export & deletion controls | Modal opened from App Home |

## 3. Local Defaults

| Setting | Default Value |
| --- | --- |
| Time zone | Selected during onboarding (IANA format, e.g. `Asia/Kolkata`); server runs in `UTC` |
| Morning check-in | Disabled (requires explicit opt-in) |
| Evening check-in | Disabled (requires explicit opt-in) |
| External AI processing | Disabled until explicit consent |
| Saved memory | Disabled until explicit approval per memory |
| Quiet mode | Off by default; blocks unsolicited notifications when on (never blocks direct replies) |
| Conversation context retention | 7 days (optional, cleaned up by scheduled job) |
| Work schedule | Mon–Fri, configured start/end times during onboarding |

## 4. Compatible Package & Runtime Audit

| Component | Current in Workspace | Notes / Action Needed |
| --- | --- | --- |
| Node.js (host) | `v24.20.0` | `docker-compose.yml` uses `node:22-bookworm` — align Node version in Phase 1 |
| PostgreSQL | `postgres:16` | Defined in `docker-compose.yml` |
| TypeScript | `^6.0.3` | Installed |
| `@slack/bolt` | `^5.2.1` | Installed |
| `pg` | `^8.23.1` | Installed |
| `pg-boss` | `^12.43.0` | Installed |
| `zod` | `^4.6.7` | Installed |
| `vitest` | `^5.1.2` | Installed |
| `@prisma/client` & `@prisma/adapter-pg` | `^7.10.1` | Installed |
| `prisma` (CLI) | `^8.0.0-rc.45` | **Version mismatch:** pin `prisma` to `^7.10.1` to match `@prisma/client` and `@prisma/adapter-pg` before Phase 1 migrations |

## 5. Initial Block Kit Sketches

### App Home (Welcome / Initial State)

```json
{
  "type": "home",
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "Welcome to WorkBuddy" }
    },
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "Your private AI work friend on Slack. Complete onboarding to set your time zone, work schedule, and privacy preferences."
      },
      "accessory": {
        "type": "button",
        "text": { "type": "plain_text", "text": "Start Onboarding" },
        "style": "primary",
        "action_id": "open_onboarding_modal"
      }
    },
    { "type": "divider" },
    {
      "type": "section",
      "fields": [
        { "type": "mrkdwn", "text": "*Pending tasks*\n0" },
        { "type": "mrkdwn", "text": "*Completed tasks*\n0" },
        { "type": "mrkdwn", "text": "*Upcoming reminders*\n0" },
        { "type": "mrkdwn", "text": "*Quiet mode*\nOff" }
      ]
    },
    {
      "type": "actions",
      "elements": [
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "Settings & Privacy" },
          "action_id": "open_settings_modal"
        }
      ]
    }
  ]
}
```

### Onboarding Modal

```json
{
  "type": "modal",
  "callback_id": "onboarding_submit",
  "title": { "type": "plain_text", "text": "WorkBuddy Setup" },
  "submit": { "type": "plain_text", "text": "Save" },
  "close": { "type": "plain_text", "text": "Cancel" },
  "blocks": [
    {
      "type": "input",
      "block_id": "preferred_name_block",
      "label": { "type": "plain_text", "text": "Preferred name" },
      "element": { "type": "plain_text_input", "action_id": "preferred_name" }
    },
    {
      "type": "input",
      "block_id": "timezone_block",
      "label": { "type": "plain_text", "text": "IANA Time zone" },
      "element": {
        "type": "plain_text_input",
        "action_id": "timezone",
        "placeholder": { "type": "plain_text", "text": "e.g. Asia/Kolkata" }
      }
    },
    {
      "type": "input",
      "block_id": "ai_consent_block",
      "optional": true,
      "label": { "type": "plain_text", "text": "AI Processing & Privacy" },
      "element": {
        "type": "checkboxes",
        "action_id": "consent_options",
        "options": [
          {
            "text": { "type": "plain_text", "text": "Allow external AI processing (Gemma via JarvisLabs)" },
            "value": "ai_consent"
          },
          {
            "text": { "type": "plain_text", "text": "Allow optional saved memories (requires per-item approval)" },
            "value": "memory_consent"
          }
        ]
      }
    },
    {
      "type": "context",
      "elements": [
        { "type": "mrkdwn", "text": "Proactive morning/evening check-ins are disabled by default. You can enable them anytime in Settings." }
      ]
    }
  ]
}
```

## 6. Remaining Manual / External Checklist

These items require your accounts or platform choices before moving to Phase 2/5/8:

- [ ] Create GitHub repository named `workbuddy` and push initial commit (`git remote add origin ...`).
- [ ] Create/select a dedicated Slack development workspace and confirm app installation in the Slack App Dashboard.
- [ ] Confirm JarvisLabs API access, actual endpoint URL, and supported Gemma model name.
- [ ] Decide hosting platform for API container, worker container, and managed PostgreSQL database.
- [ ] Fix `prisma` CLI version mismatch (`^8.0.0-rc.45` → `^7.10.1`) before Phase 1 migrations.
