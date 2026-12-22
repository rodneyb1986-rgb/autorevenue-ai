# AutoRevenue AI 2.0

Approval-first revenue operations workspace. This branch is an isolated test build; it does not change `main`.

## Agent documentation

- [Agent capability matrix](docs/AGENT_CAPABILITY_MATRIX.md)
- [Agent operating model](docs/AGENT_OPERATING_MODEL.md)
- [SEO Super Agent User Manual](docs/SEO_SUPER_AGENT_USER_MANUAL.md)
- [Technical SEO Agent Standard](docs/SEO_AGENT_STANDARD.md)
- [SEO Integrations Setup](docs/SEO_INTEGRATIONS_SETUP.md)
- [SEO Service Product Architecture](docs/SEO_SERVICE_PRODUCT_ARCHITECTURE.md)

## Test deployment

- Test branch: `autorevenue-ai-2.0-test`
- Test service: `autorevenue-ai-2-0-test`
- Build command: `npm install`
- Start command: `npm start`
- Runtime: Node.js 20+
- Production branch `main` and production Render service are separate.

## Required Render environment variables

- `ADMIN_PASSWORD`: private dashboard sign-in password.
- `OPENAI_API_KEY`: API key for the OpenAI project.
- `OPENAI_MODEL`: exact model ID enabled for that API project. Do not guess this value.
- `DATABASE_URL`: required PostgreSQL connection string for durable hosted workspace data.
- `PGSSLMODE`: optional; set to disable only for a database that explicitly does not use TLS.

The app reports missing configuration in its health endpoint without exposing secrets. On Render, startup is refused if `DATABASE_URL` is absent, because the local JSON fallback is not durable across deploys/restarts.

## Current test-build capabilities

- Private admin sign-in uses expiring process-local sessions; customer portal sessions and login tokens are persisted in PostgreSQL.
- Opportunity analysis and seven-day experiment planning create internal drafts, not verified market research.
- Content Studio generates and saves internal content drafts.
- Agent Studio provides specialist draft workflows for SEO, Content, Social Media, Lead Generation, Revenue Intelligence, and Email Marketing.
- SEO Super Agent provides technical audits, Search Console integration, keyword research, PageSpeed, competitor analysis, on-page review, content drafting, local SEO evidence review, growth planning, and monitoring.
- Campaigns, approval queue, revenue ledger, product checkout, customer intake, and golf partnership tracking are available in the workspace.
- Stripe checkout and webhook handling are restricted to test-mode credentials on this isolated service.
- Google Search Console is read-only. Hayspear product catalog access is read-only unless the dedicated test-sandbox publishing gates are explicitly configured.
- Agent Studio outputs are saved as drafts. Social publishing, bulk lead sourcing, general email marketing sends, paid advertising, purchases, and other external actions are not implied by an agent run. A separate one-off Washburn proposal sender is hard-coded to `info@hayspear.com` and requires explicit `confirm: true`; it is not a general email campaign integration.

## Agent permission model

- A global master automation switch pauses agent cycles.
- Each department has a server-enforced level: Off, Monitor, Assistant, Operator, or Autonomous.
- SEO functions have individual levels capped by the parent SEO Super Agent level.
- Current specialist workflows create reviewable internal work. A department level does not grant a new external integration or bypass explicit action approval.
- The Email Marketing department defaults to Off. Enable it deliberately in Workspace Settings before using its draft workflow.
- A PostgreSQL-backed durable queue is polled every 15 seconds while the service is awake. It claims jobs with fenced worker leases, persists results, and retries failures with exponential backoff.
- Scheduled internal specialist work: Revenue Intelligence daily; SEO Super Agent Monday/Thursday/Saturday; Content Creator Tuesday/Friday; Social Media Wednesday/Saturday; Lead Generation Thursday (UTC). Runs are created only when the master switch and each department's saved permission level allow them. Email Marketing is intentionally not on an automatic schedule.
- Agent Studio includes an Agent Autopilot panel with queue counts, department cadence, recent jobs, attempts, and failure details. `/api/automation/worker-status` provides the authenticated status feed.
- The free test service can sleep. The queue is durable, but the worker cannot run while Render has suspended the free web service; this is not guaranteed 24/7 execution.

## Persistence and backups

At startup, the app writes and reads a harmless singleton marker in a dedicated diagnostic table. On a later startup, it checks whether the prior startup marker is still present before updating it. This verifies PostgreSQL persistence across application restarts without changing customer or revenue records. Workspace backups are retained in PostgreSQL by the server-side save routine.

## AI usage controls

- AI endpoints share a PostgreSQL-backed daily request ceiling. Default: 20 requests per rolling 24-hour window; configure `AI_MAX_REQUESTS_PER_DAY` with a positive integer (maximum 1,000).
- The budget wrapper enforces input-size and output-token ceilings. A dollar-denominated daily cap is enforced when `AI_DAILY_BUDGET_USD`, `OPENAI_INPUT_USD_PER_1M`, and `OPENAI_OUTPUT_USD_PER_1M` are configured.
- AI endpoints fail closed with HTTP 503 when PostgreSQL is unavailable, because an in-memory counter cannot safely enforce a durable shared limit.
- Request-count limits are not a substitute for configuring the dollar budget and model pricing.
- Run `npm test` to execute the built-in Node.js test suite.

## 2.1 hardening carried into the test branch

- Stripe webhook event IDs are durably claimed in PostgreSQL before processing; duplicate deliveries are acknowledged without repeating order/revenue side effects. Failed processing is marked retryable, and completed events are retained for audit.
- Browser workspace saves preserve server-owned records, including agent runs, automation history, tasks, payment records, customer tokens/sessions, SEO reports, and Google OAuth state.
- Customer sessions and Google OAuth state use durable tenant-scoped PostgreSQL storage.
- Test-only Stripe safeguards prevent live credentials and live-mode webhook events from being accepted by the test service.
- Historical equipment buyer-finder data is not deleted.

## Release verification

A successful deploy and PostgreSQL startup probe verify service startup and persistence connectivity; they do not replace mobile-browser, checkout, webhook, customer-tenant, integration, or end-to-end acceptance tests. Production changes require a separate reviewed release and explicit approval.
