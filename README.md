# AutoRevenue AI 2.0

Approval-first revenue operations workspace. This branch is an isolated test build; it does not change main.

## SEO Super Agent documentation

- [SEO Super Agent User Manual](docs/SEO_SUPER_AGENT_USER_MANUAL.md)
- [Technical SEO Agent Standard](docs/SEO_AGENT_STANDARD.md)
- [SEO Integrations Setup](docs/SEO_INTEGRATIONS_SETUP.md)
- [SEO Service Product Architecture](docs/SEO_SERVICE_PRODUCT_ARCHITECTURE.md)

The user manual describes current test-build workflows and explicitly identifies capabilities that still require verification before customer launch.

## Deploy to a separate Render test service

- Build command: npm install
- Start command: npm start
- Runtime: Node.js 20+

## Required Render environment variables

- ADMIN_PASSWORD: private dashboard sign-in password.
- OPENAI_API_KEY: API key for the OpenAI project.
- OPENAI_MODEL: exact model ID enabled for that API project. Do not guess this value.
- DATABASE_URL: required PostgreSQL connection string for durable hosted workspace data.
- PGSSLMODE: optional; set to disable only for a database that explicitly does not use TLS.

The app reports missing configuration in its health endpoint without exposing secrets. On Render, startup is refused if DATABASE_URL is absent, because the local JSON fallback is not durable across deploys/restarts.

## Current capabilities

- Private sign-in with expiring in-memory sessions.
- Protected workspace state and AI generation endpoints.
- Rate-limited sign-in and AI generation.
- Opportunity, content, campaign, approval, and revenue workspaces.
- PostgreSQL persistence when DATABASE_URL is configured.
- AI generation is advisory: it does not publish, buy, message, or execute external actions.

## PostgreSQL persistence verification

At startup, the app writes and reads a harmless singleton marker in a dedicated diagnostic table. On a later startup, it checks whether the prior startup marker is still present before updating it. This verifies PostgreSQL persistence across application restarts without changing customer or revenue records.

## Approval model

External integrations and actual posting/affiliate transactions are not enabled in this build. Campaigns and approvals are tracked in the workspace until those integrations are separately configured and explicitly authorized.

## AI usage safety limit

- All AI-generation and agent-planning endpoints share a PostgreSQL-backed daily request ceiling.
- Default: 20 AI requests per rolling 24-hour rate-limit window; configure `AI_MAX_REQUESTS_PER_DAY` with a positive integer (maximum 1,000).
- AI endpoints fail closed with HTTP 503 when PostgreSQL is unavailable, because an in-memory counter cannot safely enforce a durable shared limit.
- This is a request-count ceiling, not a guaranteed dollar-denominated cost ceiling. Token-level and dollar-budget enforcement remains a later control.
- Run `npm test` to execute the built-in Node.js test suite.

## 2.1 hardening changes

- Stripe webhook event IDs are durably claimed in PostgreSQL before processing; duplicate deliveries are acknowledged without repeating order/revenue side effects. Failed processing is marked retryable, and completed events are retained for audit.
- Browser workspace saves preserve server-owned records (orders, subscriptions, products, AI usage, automation history, agent tasks, customer tokens/sessions, SEO reports, and Google OAuth state) rather than accepting client overwrites.
- The UI now describes the implemented approval-first permissions accurately. Research, analysis, planning, and internal drafts are supported; publishing, outreach, customer contact, data sharing, and spending remain gated.
- The test branch is synchronized with the production removal of the equipment buyer lead/supplier finder. Historical database records are not deleted.

## Verification notes

Run `npm test` before release. A successful deploy and PostgreSQL startup probe verify service startup and persistence connectivity; they do not replace checkout, webhook, mobile-browser, or end-to-end acceptance tests. The daily AI request limit is not a guaranteed dollar spend cap. Configure model input/output rates to estimate costs, and keep the request ceiling conservative.
