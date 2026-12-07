# AutoRevenue AI Test / Production Reconciliation

Date: 2026-12-07

## Scope and safety boundary

- Production Render service: `autorevenue-ai`, branch `main`, service ID `srv-dbuhog4ipgvc738vd7dg`.
- Test Render service: `autorevenue-ai-2-0-test`, branch `autorevenue-ai-2.0-test`, service ID `srv-dc2u0iivcj2c73adoblg`.
- Reconciliation workspace branch: `reconcile/test-production-2026-12-07`, created from the current `main` branch.
- Do not change production service configuration, production environment variables, production database, or production branch during reconciliation.

## Verified branch state

GitHub compare reports the branches have diverged. The test branch contains 370 commits not in production; production contains 59 commits not in test. The merge base is `22a6a9ac0a8b03dcfc01f6f3b6e7a058e9dd1ea9`. Existing PR #17 (main into test) and PR #22 (test into main) both report merge conflicts. Neither PR has been merged.

## Verified high-risk differences

### Stripe mode

Production `server.js` validates that `STRIPE_MODE` matches the configured Stripe secret-key prefix and supports the configured mode. Test `server.js` explicitly rejects all non-test Stripe modes. Preserve production's mode-aware behavior in production; preserve test-only enforcement in the isolated test service. Do not copy test Stripe guards into production.

### Hayspear integration

Production includes `lib/hayspear-admin.js` and authenticated admin routes that call the separate Hayspear SEO Manager at the fixed production HTTPS host. The test branch instead contains an expanded customer-facing SEO/Hayspear workflow in `server.js` and `public/customer-portal.js`, including catalog proposal, publish, and rollback UI. These are different integration surfaces and must not be overwritten or conflated. Keep customer-facing Hayspear publishing gated until endpoint authorization, approval tokens, rollback behavior, and service-side write permissions are verified.

### SEO publication

Production includes `lib/seo-auto-publisher.js` and guarded publishing configuration restricted to the production repository, main branch, and production Render service. Test contains separate SEO staging/repository-execution modules and customer approval flows. Reconcile these as distinct deployment-specific workflows; never allow test configuration to satisfy production publishing checks.

### Persistence and customer data

Both branches contain durable Stripe event handling and AI budget logic, but server state schemas and customer portal/SEO records differ. Reconcile schema changes and migration requirements before deploying. Do not replace production's persistent disk or database configuration with test settings.

### UI and public site

Production has additional public marketing/SEO pages, sitemap changes, canonical/noindex fixes, and removal of the equipment buyer finder. Preserve these production-side changes unless an explicit product decision says otherwise. The test UI and customer portal contain additional customer SEO project/report functionality; verify routes and assets as a coherent set rather than cherry-picking individual files.

## Required reconciliation gates

1. Resolve the branch history in this integration branch only; do not force-push either protected working branch.
2. Merge production-only security, billing, indexing, and Hayspear manager changes with deliberate file-level resolution.
3. Preserve the test-only Stripe credential restriction on the test Render service while retaining production mode-aware Stripe handling.
4. Review PostgreSQL schema/migration compatibility, durable state ownership, and tenant isolation.
5. Verify every customer and admin API route has the intended authentication and ownership checks.
6. Run `npm test`, syntax checks, and a clean build on the reconciled branch.
7. Deploy only to the isolated test Render service and perform checkout/webhook, login, SEO audit, Search Console, customer portal, and Hayspear read-only/approval-flow acceptance tests.
8. Prepare a separate production release only after test acceptance and explicit approval. Do not merge or deploy to `main` as part of this reconciliation pass.

## Current status

The reconciliation branch has been created from production `main`. No merge has been performed, no production files or service settings have been changed, and no production deployment has been triggered. The branch audit above records verified differences and release gates; it is not a claim that the branches are reconciled.
