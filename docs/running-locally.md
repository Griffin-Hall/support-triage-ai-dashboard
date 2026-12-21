# Triage · Running locally and full reference

Triage helps support agents turn incoming messages into reviewed replies. An agent can flag a ticket for a second opinion, compare a draft with an edited reply and see where automated classifications were corrected.

## Recruiter demo

Start with the [interactive demo](http://127.0.0.1:5173/studio/) (local). Select **Stock shortage**, run the workflow and expand the execution trace. Approve the hold, receive eight monitor arms, retry and release the order. Each run starts with fresh sample inventory. Try an urgent escalation, a changed destination, a duplicate, a new order, a simulated outage or a briefing next.

- **Operations** keeps the most recent 50 attempts in page memory, with per-run decisions, timing, original output, token usage and a configurable additional review. Reload to clear it. The cost comparison uses hypothetical API rates.
- **Case study** compares the actual outputs of two prompts across six fictional requests. The ticket classifier comparison uses a separate dataset. The savings calculator models assumptions.
- **Watch live demo** plays a captioned recording of the private CLI mode on a different order. The six built-in AI examples replay genuine structured outputs. The outage uses the same local parser as the order desk. Visual playback pauses are separate from the recorded durations.

### Local interview mode

Install the frontend dependencies as shown below and sign in to the Codex CLI with ChatGPT. Use Node 24 or newer. Run `npm --prefix frontend run dev:private` from the project root and open the numeric loopback URL above. Choose **Live Codex**, edit a fictional request and select **Send to Codex**. This uses subscription quota and sends the message and sample catalog to the provider. Use **Replay this response offline** to run the checks again without inference. **Edit or retry** preserves your input. Regular development starts in replay mode with the CLI bridge disabled.

The bridge checks the exact loopback host, origin and client header, requires ChatGPT sign-in and limits concurrent requests to one. It calls the CLI via standard input in a temporary directory with ephemeral, read-only settings, shell and web search disabled, and a JSON schema. Login failures, timeouts and malformed responses fall back to the local parser. Keep this dev server on a trusted machine. Never tunnel it or expose it to visitors.

The optional **Approve in local order desk instead** action needs the separate local API and PostgreSQL setup below. It creates a received order from reviewed lines with a retry key. The desk checks its own current stock at entry. The standalone demo uses browser memory. Duplicate detection in the example checks a single seeded purchase reference, and the extra approval is a simulation by one operator. Replies, escalation and shipping stay inside the demo.

### Replay-only deployment

For interviews without a server, build the studio and run `node scripts/standalone.mjs /path/to/new-demo.html` from `frontend`. The standalone file embeds the font and captioned recording, uses integrity hashes for the script and stylesheet, and retains the connection restriction.

Run `npm --prefix frontend run build:studio` and serve **only** `frontend/studio/dist/` as static files. The production artifact contains a single script, stylesheet, font, HTML and a captioned video. Its content policy disables network connections from scripts. A build check rejects private endpoint references. The local Pages workflow is manual and uploads only that directory. No dashboard, database, CLI, credential or server-side function is required. The separate `npm --prefix frontend run build` includes the operator workspace and is for local use.

To refresh recordings after intentionally changing the prompt version or fictional examples, build the backend, then run `node backend/scripts/record-studio.cjs`. It reuses matching captures, sends only changed fixtures through Codex and updates the synthetic evaluation snapshot. Check the diffs and expected outcomes before rebuilding. Private runs never enter the public fixture set automatically.

## Interactive order desk

Start at [the showcase](http://localhost:5173/showcase) (local). Choose **Stock shortage**, run extraction and review the email. The sample asks for 14 monitor arms. A new workspace has six. Correct the draft if necessary, verify the order and approve it. Enter the order to trigger a stock hold. Restock the missing units, retry the check, then release it. The **Runs** tab retains the original draft, timing, model usage when reported, and the approval outcome.

**Provider outage** deliberately exercises local fallback without sending a network request to a model. **Import email** also accepts pasted messages. It does not read a live mailbox. The sample workspace uses local extraction. The optional OpenAI path requires non-sample mode and a server-managed credential. Only select it with synthetic or authorized content.

### Architecture

```mermaid
flowchart LR
  A[Order email] --> B[Local parser or optional LLM]
  B --> C[Review proposed items]
  C --> D[Approve order]
  D --> E[Transactional stock check]
  E -->|Shortage| F[Stock hold]
  F --> G[Support ticket or restock]
  G --> E
  E -->|Reserved| H[Release once]
  B --> I[Run history]
  H --> J[Inventory and activity]
```

### What the results mean

The category comparison uses 50 synthetic support messages. A multinomial naive Bayes model learns its vocabulary and word counts from 49 examples per fold. The remaining message is used once for testing. Fixed rules match 33 of 50 categories and the model matches 27. The rules were developed with access to these examples, so the comparison cannot establish which approach generalizes better. The model remains advisory. The cost calculator uses editable assumptions and excludes implementation costs.

## A two-minute support walkthrough

1. Open **Orders**, choose **Atlas & Co.** and create a ticket from the stock hold. The form includes the affected SKUs, quantities and destination. Review the sample message before creating the ticket.
2. Inspect the suggested category, priority and draft. Select **Flag for review**, enter a reason, and find the case in **Escalations**.
3. Edit the response and rerun local triage. Compare the new suggestion with the preserved edits. Correct the category if needed and choose **Save & close**. The response stays inside the app.
4. Return to the order. Receive the missing units, retry the stock check and release the reserved stock. Verify the balance under **Inventory** and the sequence in **Activity**.
5. In **Analytics**, run the local evaluation. Inspect category and priority differences on 50 labeled examples. These fixtures also appear in the sample inbox, so they measure regression on known cases. They cannot establish performance on unseen messages.

## Storage and boundaries

| Area | Behavior |
| --- | --- |
| Support API | Express, Prisma and PostgreSQL. Apply the migration before running the new frontend. |
| Sample mode | Defaults to enabled. An empty database gets 50 sample tickets. Startup leaves existing tickets intact. Intake, escalation, regenerated analysis and replies are isolated in server memory per sample session. Restarting the server or 12 hours of inactivity clears those changes. |
| Persistent mode | With sample mode disabled, ticket changes persist in PostgreSQL. Original classification fields retain the suggestion at close, alongside the final agent decision. Regeneration replaces the current suggestion. |
| Order training data | 30 initial orders, 12 fictional destinations and 12 products. PostgreSQL stores orders, stock, items, extractions and activity. Sample sessions use separate workspaces. Other sessions share one training dataset. Existing browser-only training snapshots are left untouched and are not imported. Entry reserves the complete order or puts it on hold. Release consumes stock once. No shipping, email or payment integrations run. |
| Triage | Intake runs local rules. With OpenAI configured and selected, an agent may explicitly regenerate using the provider. Gemini and Kimi currently use local rules for triage. Provider errors fall back to local rules. |
| Analytics | Draft acceptance measures how often a reviewed draft was saved unchanged. It is separate from classification accuracy. The sample daily trend is synthetic. |

Use isolated test data. The settings API is shared and has no user authentication. Keep this app local and avoid storing live credentials. Before public deployment, protect administration routes, isolate tenant data and use managed credentials.

## Local setup

Use Node 24 or newer and a dedicated PostgreSQL database. Configure the Prisma datasource locally using a PostgreSQL connection string for that database. Install each package from its lockfile.

```bash
cd backend
npm ci
npm run db:generate
npx prisma migrate deploy
npm run dev
```

In another terminal from the repository root, start the React interface.

```bash
cd frontend
npm ci
npm run dev
```

The default Vite development URL is http://localhost:5173. The development proxy forwards API requests to port 3001.

## Checks and sample database

From the repository root, build both services and run the order tests.

```bash
npm --prefix backend run build
npm --prefix frontend run build:pages
node --test frontend/tests/*.mjs
node frontend/scripts/export-training.mjs /tmp/triage-training.sqlite
```

The export requires a new filename and generates a separate SQLite snapshot of the initial training data. Query the `stock_balance` view to compare units on hand, reserved and available.

Backend integration tests write synthetic data. Use sample mode for order isolation tests. Build the backend first. The backend workflow test writes sample tickets. Point its loopback test URL at an isolated running API with a disposable database, then run `node --test backend/tests/*.mjs`. Without a test URL it skips the integration test.

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/tickets` | List tickets (paginated, filtered) |
| POST | `/tickets` | Create and locally classify a ticket |
| GET | `/tickets/:id` | Get single ticket |
| POST | `/tickets/:id/analyze` | Run AI triage |
| POST | `/tickets/:id/regenerate` | Regenerate triage and suggested draft |
| POST | `/tickets/:id/escalation` | Set or clear the review reason |
| POST | `/tickets/:id/reply` | Save reply and close |
| GET | `/stats/evaluation` | Compare rules against labeled examples |
| GET | `/orders` | Read the current training workspace |
| POST | `/orders` | Extract, approve, receive, enter, restock or release with a unique request ID |
| POST | `/stats/classify` | Compare rules and local model evidence |
| GET | `/stats` | Get dashboard stats |

## Operating limits

This is a local portfolio application. Each order command serializes changes within a single training workspace. Replaying the same request ID returns the current snapshot without repeating the stock change. Reusing it for a different payload returns a conflict. Each order release checks its state before writing. No transaction holds a lock during model inference.

The API currently reads the complete order list for a workspace, shows the latest 100 extraction runs and 300 stock or order events, and keeps training workspaces in PostgreSQL. For larger deployments, add order pagination, retention controls, authenticated workspaces, and separate operator permissions. Sample identifiers are isolation aids, not credentials. Do not publish the current API.

## License

MIT

## Extraction benchmark

Build the backend, sign in to the Codex CLI with ChatGPT, then run from the repository root:

```bash
npm --prefix backend run build
node backend/scripts/extraction-benchmark.cjs            # calls Codex for new or changed cases
node backend/scripts/extraction-benchmark.cjs --offline  # rescore from cached answers only
```

Cases live in `backend/src/extractionCases.ts`. Cached Codex answers go to `backend/benchmark/extraction-results.json` and the report to [extraction-benchmark.md](extraction-benchmark.md).
