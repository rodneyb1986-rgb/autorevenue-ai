# AutoRevenue AI Test / Production Reconciliation

Date: 2026-12-07

## Scope and safety boundary

- Production Render service: `autorevenue-ai`, branch `main`, service ID `srv-dbuhog4ipgvc738vd7dg`.
- Test Render service: `autorevenue-ai-2-0-test`, branch `autorevenue-ai-2.0-test`, service ID `srv-dc2u0iivcj2c73adoblg`.
- Reconciliation workspace branch: `reconcile/test-production-2026-12-07`, created from the current `main` branch.
- Do not change production service configuration, production environment variables, production database, or production branch during reconciliation.

## Verified branch state

GitHub compare reports the branches have diverged. With `main` as the base and `autorevenue-ai-2.0-test` as the head, the test branch is 370 commits ahead and 59 commits behind. The merge base is `22a6a9ac0a8b03dcfc01f6f3b6e7a058e9dd1ea9`. Existing PR #17 (main into test) and PR #22 (test into main) report merge conflicts. Neither PR has been merged.

## Verified current Render state

- Production service is configured to deploy from `main`; its latest listed deployment is **live** at commit `491417c6251138e2a1a679f2607ca05a8e453348` (Dec 7, 2026), the Hayspear meta-description length change.
- Test service is configured to deploy from `autorevenue-ai-2.0-test`; its latest listed deployment is **live** at commit `a7b933bde1b4848a45e3869c3d56d08888389034` (Dec 7, 2026), the Hayspear Search Console repair-plan documentation commit.
- Production Render service has a 1 GB persistent disk mounted at `/mount`; the test service has no persistent disk configured. Both server branches require `DATABASE_URL` on Render and refuse startup without it. The Render service-detail response did not expose environment-variable values, so the actual database binding and Stripe key mode were not independently verified here.
- The latest deployment statuses establish that both services have a live deployment; they do not by themselves prove all application workflows are healthy.

## Verified high-risk differences

### Stripe mode

Production `server.js` validates that `STRIPE_MODE` matches the configured Stripe secret-key prefix and supports both test and live modes. Test `server.js` explicitly rejects all non-test Stripe modes, and its `lib/stripe-mode.js` unit tests reject live keys. Preserve production's mode-aware behavior in production; preserve test-only enforcement in the isolated test service. Do not copy test Stripe guards into production. The configured key values and webhook secrets were not read or exposed during this review.

### Hayspear integration

Production includes `lib/hayspear-admin.js` and authenticated admin routes that call the separate Hayspear SEO Manager at the fixed production HTTPS host. The test branch instead contains an expanded customer-facing SEO/Hayspear workflow in `server.js` and `public/customer-portal.js`, including catalog proposal, publish, and rollback UI. These are different integration surfaces and must not be overwritten or conflated. The test branch has a dedicated `lib/hayspear-seo-guard.js` and tests requiring a dedicated test manager plus explicit sandbox publish gates. Keep customer-facing Hayspear publishing gated until endpoint authorization, approval tokens, rollback behavior, and service-side write permissions are verified.

### SEO publication

Production includes `lib/seo-auto-publisher.js` and guarded publishing configuration restricted to the production repository, main branch, and production Render service. Test contains separate SEO staging/repository-execution modules and customer approval flows. Reconcile these as distinct deployment-specific workflows; never allow test configuration to satisfy production publishing checks.

### Persistence and customer data

Both branches use PostgreSQL-backed application state and define durable Stripe event, rate-limit, AI-budget, backup, and persistence-probe tables. The test branch additionally creates relational customer/SEO tables for customer identities, Google OAuth tokens, SEO projects, Hayspear proposals/events, reports, audit jobs, and monitoring. The production branch does not create those additional customer/SEO tables in its current startup schema. The test branch also adds state collections such as `agentConversations`, `agentLearning`, `seoKeywordResearchReports`, `clientIntakeInvites`, and `clientIntakes`. These are schema and data-model differences, not a safe whole-file merge. Review actual route usage, migrations, ownership constraints, backup/restore, and tenant isolation before any deployment. Do not replace production's database configuration with test settings.

### UI and public site

Production has additional public marketing/SEO pages, sitemap changes, canonical/noindex fixes, and removal of the equipment buyer finder. Preserve these production-side changes unless an explicit product decision says otherwise. The test UI and customer portal contain additional customer SEO project/report functionality; verify routes and assets as a coherent set rather than cherry-picking individual files.

## Required reconciliation gates

1. Resolve the branch history in an integration branch only; do not force-push either working branch.
2. Merge production-only security, billing, indexing, and Hayspear manager changes with deliberate file-level resolution.
3. Preserve the test-only Stripe credential restriction on the test Render service while retaining production mode-aware Stripe handling.
4. Review PostgreSQL schema/migration compatibility, durable state ownership, and tenant isolation.
5. Verify every customer and admin API route has the intended authentication and ownership checks.
6. Run `npm test`, syntax checks, and a clean build on the reconciled branch.
7. Deploy only to the isolated test Render service and perform checkout/webhook, login, SEO audit, Search Console, customer portal, and Hayspear read-only/approval-flow acceptance tests.
8. Prepare a separate production release only after test acceptance and explicit approval. Do not merge or deploy to `main` as part of this reconciliation pass.

## Current status

The reconciliation branch was created from production `main` and contains the audit documentation. This review updated the reconciliation record with current deployment and source findings. No application code was merged or changed; neither working branch nor either Render service configuration was modified. No production deployment was triggered. The branches are not yet reconciled.
