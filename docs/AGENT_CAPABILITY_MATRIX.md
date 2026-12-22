# Agent Capability Matrix — AutoRevenue AI 2.0 Test

This matrix describes the current test-branch implementation, not future or promised capabilities.

| Agent / department | Current working capability | Data and integrations | Current boundary |
|---|---|---|---|
| SEO Super Agent | Technical audit, Search Console reporting, keyword research, PageSpeed, competitor review, on-page analysis, SEO content drafts, local SEO evidence review, growth planning, monitoring | Saved crawls, Google Search Console read-only OAuth, PageSpeed, optional keyword provider | Backlink counts, local rankings, and Google Business Profile data require a provider; customer publishing remains separately gated |
| Content Creator | Generates content assets and structured drafts in Agent Studio | Saved niche, prior content, campaigns, opportunities | Drafts only; factual claims require owner verification |
| Social Media Agent | Creates channel-aware posts, hooks, captions, and content calendar suggestions | Saved niche, campaigns, prior content | No connected social account, publishing, scheduling, or engagement analytics |
| Lead Generation | Opportunity analysis, ICP/inbound planning, qualification questions and consent-first capture plans | Saved niche, opportunities, client intake and workspace context | No bulk prospect scraping, contact discovery, or outbound messaging |
| Revenue Intelligence | Reviews saved manual ledger, paid-order counts, campaign snapshots and saved optimization reports | Workspace ledger, Stripe test-mode records, campaign metrics | Estimates and attributed revenue remain separate from verified ledger actuals; no spending or payment changes |
| Email Marketing | Drafts opt-in email sequences and follow-up copy | Saved niche, campaign and content context | No list import, campaign sending, or subscriber management; department defaults Off |

## Shared workflow

1. The owner selects a business goal and runs a specialist from Agent Studio.
2. The server checks the global pause switch and that department's minimum level.
3. The model receives a bounded summary of saved workspace evidence.
4. The result is validated as structured output and saved in agent run history.
5. Content, social, and email deliverables are also saved as unpublished Content Studio drafts.
6. The owner reviews the draft and separately approves any future external action.

## Scheduled internal work

The durable worker schedules internal draft/review jobs in UTC: Revenue Intelligence daily; SEO Super Agent Monday/Thursday/Saturday; Content Creator Tuesday/Friday; Social Media Wednesday/Saturday; and Lead Generation Thursday. Each scheduled run is re-authorized against the current master switch and department level before model execution. Email Marketing is deliberately excluded from the recurring schedule. The worker uses the PostgreSQL job queue, fenced leases, idempotency keys, exponential retry/backoff, and a visible Agent Autopilot status panel. Customer SEO monitoring remains subscription-gated.

## Global controls

- The master automation switch blocks manual and scheduled agent cycles.
- Department levels are enforced on the server, not only in the browser.
- SEO specialist permissions are capped by the main SEO Super Agent level.
- AI request limits and configured token/dollar budgets apply to agent calls.
- The durable worker polls every 15 seconds while the service is awake; the free test service can sleep, so queue persistence does not guarantee continuous execution or exact run times.

## Work still required for a top-tier commercial service

- Integrate social providers one at a time with OAuth scopes, read-only reporting first, explicit publish approvals, and post-publication verification.
- Add a compliant CRM or lead provider before offering verified prospect records; until then, focus on inbound conversion and consent.
- Integrate an email service with subscriber consent, suppression lists, unsubscribe handling, bounce/complaint webhooks, and approval-gated sends.
- Add attribution and analytics connectors before presenting campaign ROI as measured.
- Add end-to-end browser tests for each agent, settings persistence, permission denial, mobile layouts, and recovery after failed AI calls.
- Add durable scheduler infrastructure and alerting before promising exact-time recurring execution.
