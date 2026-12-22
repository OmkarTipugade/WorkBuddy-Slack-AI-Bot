# WorkBuddy

A friendly, privacy-first AI work friend built directly inside Slack.

## Stack

- **UI:** Slack Block Kit (App Home, DMs, modals, action buttons)
- **Slack Integration:** Slack Bolt JS (`@slack/bolt`)
- **Backend:** Node.js + TypeScript (modular monolith: API + background worker)
- **Database:** PostgreSQL 16 + Prisma 8 (`src/prisma/contract.prisma`)
- **Jobs:** `pg-boss` + PostgreSQL transactional outbox
- **AI:** Gemma via JarvisLabs (`AI_BASE_URL` OpenAI-compatible endpoint)
- **Validation & Testing:** Zod + Vitest

## Permissions (Least Privilege)

Only two bot scopes are required:

| Scope | Purpose |
| --- | --- |
| `chat:write` | Send messages as WorkBuddy |
| `im:history` | Receive messages sent to WorkBuddy in its own DMs |

See [`manifest.example.yaml`](./manifest.example.yaml) (use `manifest.yaml`) for the clean HTTP-mode Slack manifest (`socket_mode_enabled: false`).

## Local Setup

1. **Copy environment variables:**
   ```bash
   cp .env.example .env
   ```
   Fill in `DATABASE_URL`, `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, and optionally `SLACK_ALLOWED_TEAM_ID`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`.

2. **Start PostgreSQL and initialize schema:**
   ```bash
   docker compose up -d postgres
   npm run contract:emit
   npx prisma db init
   ```

3. **Run API and worker (in separate terminals):**
   ```bash
   npm run dev
   npm run dev:worker
   ```

4. **Expose port 3000 over HTTPS** (e.g., `ngrok http 3000`) and set both Event Subscriptions and Interactivity Request URLs in Slack to:
   ```text
   https://<your-tunnel-domain>/slack/events
   ```

5. **Open WorkBuddy in Slack:**
   - **Home tab:** onboarding, task management, upcoming reminders, approved memories, private wins, and privacy export/deletion.
   - **Messages tab:** conversational AI (after enabling AI consent in **Settings & Privacy**).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Slack API server with watch reload |
| `npm run dev:worker` | Start background worker (outbox dispatcher, AI conversation, reminders, check-ins, reconciliation, cleanup) |
| `npm run contract:emit` | Emit Prisma 8 `contract.json` and `contract.d.ts` |
| `npm run typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `npm test` | Run Vitest suite |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled API server (`node dist/src/main.js`) |
| `npm run start:worker` | Run compiled worker (`node dist/src/worker.js`) |

## Production Deployment

Build the production Docker image:

```bash
docker build -t workbuddy:latest .
```

Run **two containers** from the same image against a managed PostgreSQL 15+ database:

- **API container:** default command (`node dist/src/main.js`), exposes port `3000` with `/healthz` and `/readyz`.
- **Worker container:** override command to `node dist/src/worker.js`.

Apply schema updates before starting new versions, keep secrets in your hosting platform's secret manager, and never commit `.env`.

## Known Limitations

- Initial MVP is single-workspace HTTP mode (no multi-workspace OAuth distribution or Socket Mode).
- Recurring reminders and overnight work schedules are deferred post-MVP.
- External AI processing requires explicit opt-in consent per employee; manual task and reminder controls remain usable when AI is disabled or unavailable.
- Data export delivers a private summary via DM to avoid requesting extra Slack file scopes; already-delivered Slack messages and external AI logs remain subject to Slack and JarvisLabs retention policies.

## Demo Script (~4–5 minutes)

1. Show least-privilege Slack scopes (`chat:write`, `im:history`).
2. Open **App Home** and complete onboarding.
3. Send a natural-language task request in DMs and confirm via button.
4. Complete the task and show the private win recorded on App Home.
5. Schedule a short reminder and demonstrate **Done / Snooze 15m / Cancel**.
6. Approve and then delete a memory from App Home.
7. Open **Export / Delete Data** to show privacy controls and retention disclosure.
8. Show passing test suite (`npm test`) and Prisma 8 data contract.
