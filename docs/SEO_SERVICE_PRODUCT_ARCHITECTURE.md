# SEO Service Product Architecture

## Product definition
The SEO Agent is a paid, customer-facing service sold by AutoRevenue AI. The internal AutoRevenue admin SEO tools are for platform operations and must not be treated as customer workspaces.

## Non-negotiable tenancy and security
- Every customer account belongs to a tenant identified by an internal immutable UUID.
- Every SEO project, connected integration, crawl, report, recommendation, content brief, approval, usage event, and billing entitlement is scoped to that tenant.
- Customer-facing APIs derive tenant identity only from the authenticated customer session. Never accept tenant IDs from request bodies as authorization.
- Admin-only endpoints remain protected by the admin session and are not exposed to customer sessions.
- Use PostgreSQL tenant tables and indexed foreign keys; do not store customer SEO records in the singleton admin JSON state.
- Customer A must never be able to read, update, export, or infer Customer B's records. Add cross-tenant authorization tests for every resource route.

## Customer journey
1. Discover SEO service and transparent plan limits.
2. Purchase a subscription through Stripe Checkout.
3. Stripe webhook confirms the subscription; only then grant entitlement.
4. Customer signs in through the existing one-time magic-link flow.
5. Customer creates a project by submitting a public website URL.
6. Customer connects their own Google Search Console account with OAuth; store refresh tokens encrypted and scoped to the tenant/project.
7. Run a technical audit and evidence-backed growth plan.
8. Review recommendations, approve selected tasks, and monitor execution status.
9. Receive scheduled reports and renewal/billing controls.

## Initial plans (commercial proposal; owner approval required before launch)
- Starter: one website, scheduled technical checks, monthly report, limited tracked projects/usage.
- Growth: one or more websites, weekly checks, Search Console insights, competitor comparisons, content briefs.
- Agency: multiple client websites, consolidated reporting, role-based seats, higher usage limits.
Plan prices, limits, retention, and included AI/crawl usage must be finalized against actual infrastructure costs before checkout is enabled.

## Delivery phases
### Phase 1 — Secure product foundation
- Create tenants, memberships, SEO projects, tenant-scoped Google integrations, subscription entitlements, and usage ledgers in PostgreSQL.
- Link verified customer identities to tenants through paid Stripe subscription metadata/customer identity.
- Add customer-only API middleware and ownership checks.
- Keep admin SEO routes separate.
- Add isolation and entitlement tests.

### Phase 2 — Customer SEO workspace
- Project onboarding and domain verification.
- Customer-run technical audits, Search Console, PageSpeed, and competitor comparisons.
- Evidence-based keyword opportunities and page mapping.
- Customer-specific history, reports, and recommendation queue.

### Phase 3 — Recurring service delivery
- Scheduled audits and reporting.
- Usage metering, plan limits, overage prevention, and billing status enforcement.
- Approval queue for site changes; no automatic publication without explicit authorization.
- Customer notifications and service health.

### Phase 4 — Scale and agency features
- Multiple projects and team members.
- White-label/exportable reporting.
- Template-level insights and cross-project agency views, with strict tenant boundaries.

## Current implementation findings
- The current SEO audit, reports, integrations, and agent task endpoints are protected by the single admin `requireAuth` middleware.
- SEO records currently live in the global singleton application state arrays (`seoAudits`, `seoSearchConsoleReports`, `seoPageSpeedReports`, `seoCompetitorReports`, and `seoStrategyReports`).
- The customer portal currently exposes paid orders and subscriptions, but does not provide customer-owned SEO projects or tenant-scoped SEO APIs.
- Therefore, the current SEO Agent is an internal admin tool, not yet a multi-tenant customer SEO service. Do not expose existing global SEO routes to customer sessions.

## Acceptance criteria
- A customer can subscribe, sign in, create a project, connect their own data, run an audit, and view reports without admin credentials.
- Every read/write path is tenant-scoped server-side.
- Automated tests prove cross-tenant reads and writes are denied.
- Subscription cancellation/past-due states update access according to a documented grace policy.
- Usage caps prevent unbounded crawl and AI costs.
- No website edits, publishing, outreach, or paid add-ons occur without explicit customer approval.
