# AutoRevenue AI 2.0 — Agent Operating Model

## Purpose

AutoRevenue AI is an approval-first revenue operations workspace. Its agents inspect permitted workspace evidence, identify useful work, create structured drafts and plans, and make the next owner decision clear. The system must distinguish implemented capabilities from integrations or automation that have not been configured.

## Current specialist workflows

The test build includes SEO Super Agent plus Content Creator, Social Media, Lead Generation, Revenue Intelligence, and Email Marketing specialist workflows in Agent Studio. The non-SEO specialists produce structured internal draft packages saved to run history. Content, social, and email deliverables are also saved as unpublished Content Studio drafts. The detailed current-state matrix is in [AGENT_CAPABILITY_MATRIX.md](./AGENT_CAPABILITY_MATRIX.md).

## Core agent loop

1. **Observe** — read permitted workspace data: opportunities, campaigns, content, orders, delivery status, approvals, SEO reports, and recorded revenue/expenses.
2. **Interpret** — identify bottlenecks, deadlines, incomplete records, failed workflows, and evidence-supported opportunities.
3. **Prioritize** — rank tasks by expected value, confidence, effort, urgency, risk, and dependencies.
4. **Plan** — create a measurable plan with owner, due date, prerequisites, success metric, cost estimate, confidence, and stop condition.
5. **Prepare** — create internal drafts, task records, research briefs, campaign plans, and follow-up drafts.
6. **Request approval** — queue actions affecting an external system, customer, public content, money, personal data, or reputation.
7. **Execute within permission** — only perform actions covered by explicit user-granted permissions and the approved task.
8. **Verify** — confirm the result at the authoritative destination, not merely that a request was sent.
9. **Learn** — compare actual outcomes with the plan, record results, and adjust priorities.

## Autonomy levels

- **Draft mode:** observe, analyze, and prepare drafts. No external actions.
- **Approval mode (default):** internal, reversible workspace operations are allowed; all external actions require separate approval.
- **Restricted automatic mode:** not a general permission to publish, message, spend, share personal data, change accounts, or make legal/financial commitments. The current workspace exposes department levels, but those levels do not create integrations or override separate approval requirements.

## Agent command center

The interface should answer: What did the agent inspect? What changed? What is the best next action and why? What is waiting for approval? What failed? What outcome should be verified? When did the agent last run and what data did it use?

Required panels include agent status and last run, today's priority, work queue, approval inbox, run history, and a business pulse that separates actual ledger income/expenses from campaign attribution and estimates.

## Task record

Each task should include a stable ID and idempotency key; timestamps; source records and evidence; task type and priority; rationale and confidence; estimated cost and effort (or explicitly unknown); prerequisites and blockers; proposed action and exact target; approval state and approver timestamp; execution state and external reference; verification state and evidence; result metric, actual outcome, and learning note.

## Permission and safety model

Always require explicit approval before sending email, SMS, or direct messages; publishing public content; creating or changing paid advertising; spending money or buying inventory; issuing refunds or changing payment/customer records; sharing personal data; accepting partnership terms or making claims on the owner's behalf; changing production services, secrets, DNS, or live payment configuration.

Approval must be scoped to one exact action, destination, payload, and cost ceiling. It cannot be reused for materially different content or recipients. Changed or expired actions return to pending approval.

The global master switch must block manual and scheduled agent cycles. Department levels must be enforced server-side. SEO child-function levels cannot exceed the parent SEO Super Agent level. Log every run and action. Use rate limits, retries with backoff, idempotency keys, maximum run budgets, and a working emergency pause. Never expose credentials to the model or browser.

## Evidence and financial integrity

- Actuals come from saved ledger entries and verified payment-provider events.
- Forecasts and AI estimates are separate and labelled as estimates.
- Never fabricate demand, audience size, affiliate terms, conversion rates, margins, backlinks, rankings, customer results, or earnings.
- A successful HTTP request is not proof that an email was delivered, a post was published, or a payment was received.
- Verify external actions at their authoritative destination.
- Keep test transactions separate from real revenue.

## Scheduled observation

The test service uses a PostgreSQL-backed durable queue polled every 15 seconds while the Render web service is awake. Jobs are claimed with fenced leases, use idempotency keys, persist outcomes, and retry failures with exponential backoff (up to five attempts by default). The daily workspace review and customer SEO-monitoring checks share this queue. Internal specialist schedules are staggered in UTC: Revenue daily; SEO Monday/Thursday/Saturday; Content Tuesday/Friday; Social Wednesday/Saturday; Lead Generation Thursday. Each job rechecks the master switch and department permission at execution time. Email Marketing is not automatically scheduled. The Agent Autopilot panel displays queue state and recent execution history. The free test service can sleep, so the durable queue does not make the worker continuously available; exact-time or 24/7 execution must not be claimed until an always-on worker is approved and deployed.

## Acceptance criteria

A phase is complete only when it demonstrates traceable inputs and evidence; structured task and decision records; server-enforced permissions; idempotent execution and failure handling; independent outcome verification; visible audit trail; working pause mechanism; mobile and desktop acceptance tests; and no production changes unless separately approved.
