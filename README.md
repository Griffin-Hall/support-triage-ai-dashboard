# Triage · AI order intake with a human in the loop

**AI reads incoming customer emails and drafts the order. A person approves it. The system blocks costly mistakes.**

![Codex extracts an order from an email, the stock check places it on hold, and the operator approves](docs/demo.gif)

**[Try the live demo →](https://griffin-hall.github.io/support-triage-ai-dashboard/)** It runs in the browser with recorded Codex responses and needs no account.

## What it shows

- **The AI drafts and a person decides.** Codex turns a free-form email into a typed order: account, SKUs, quantities, an address-change flag and a reply draft. Nothing reaches inventory until a person approves it.
- **Guardrails catch what the AI gets wrong.** Answers must match a strict schema with known accounts and SKUs only. The order desk compares model drafts with a local parser and flags any disagreement. Stock checks are transactional, a double-submitted request only counts once, and an inquiry about an existing purchase order is matched to it instead of creating a second order.
- **It's measured.** On 40 hand-labeled emails, Codex got 37 fully right, compared with 16 for the rule-based parser. That includes every number-word, correction and prompt-injection case. The parser silently let an injected "999 Thunderbolt docks" through, while Codex ignored it. Codex's one unflagged mistake turned a "quote only, don't order" email into a 50-headset draft. A person still has to approve that draft, which is why the review step exists. [Full benchmark →](docs/extraction-benchmark.md)
- **It keeps working during an AI outage.** If the provider fails or times out, intake falls back to the local parser and says so.

## Try these scenarios

| Scenario | What happens |
|---|---|
| **Stock shortage** | 14 monitor arms requested, 6 in stock. The order goes on hold; restock, retry and release it. |
| **Address change** | The customer moved. The order waits for a confirmed destination before shipping. |
| **Duplicate order** | "Did PO-4110 come through?" matches the existing order instead of creating a second one. |
| **Urgent escalation** | A checkout outage is routed to support as urgent, with a callback offered instead of a retry. |
| **Provider outage** | Codex is unavailable; the local parser takes over and the run is labeled as a fallback. |

## How it works

```mermaid
flowchart LR
  A[Customer email] --> B[AI extraction<br/>strict JSON schema]
  A --> L[Local parser]
  B --> C{Cross-check}
  L --> C
  C --> D[Human review]
  D --> E[Transactional stock check]
  E -->|Short| F[Hold → restock → retry]
  F --> E
  E -->|Reserved| G[Release once]
  B -. outage .-> L
```

**Stack:** React + TypeScript + Vite · Express + Prisma + PostgreSQL · Codex CLI (ChatGPT sign-in) with a JSON output schema · Node test runner.

## Repository tour

| Path | What's there |
|---|---|
| `backend/src/codexStudio.ts` | Locked-down Codex call: loopback only, read-only sandbox, no shell or web, schema-validated output |
| `backend/src/routes/orders.ts` | Order desk API: idempotent requests, per-workspace locking, no lock held during inference |
| `backend/src/orderDomain.ts` | Stock reservation, holds and release rules |
| `backend/src/extractionCases.ts`, `backend/scripts/extraction-benchmark.cjs` | Labeled benchmark cases and scorer |
| `frontend/src/studio/` | The public replay demo |

The earlier support-ticket triage dashboard (queues, escalations, stats) is still in the repo. See [running locally](docs/running-locally.md).

## Run it

```bash
npm --prefix frontend ci
npm --prefix frontend run dev          # replay demo at http://localhost:5173/studio/
```

To run with live Codex, the order desk and PostgreSQL, or to re-run the benchmark, see [docs/running-locally.md](docs/running-locally.md).

## Limitations

- All customers, products and emails are fictional. It doesn't read a real mailbox, send email or ship anything.
- The benchmark is 40 cases written by the author to probe known failure modes. It's not a random sample, and small differences are noise.
- The public demo replays recorded Codex responses. Live mode runs only on a trusted local machine.
- Duplicate detection in the demo checks one seeded purchase order.
- The API has no authentication and isn't meant to be deployed publicly as-is.

## License

MIT
