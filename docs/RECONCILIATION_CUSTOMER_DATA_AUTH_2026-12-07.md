# AutoRevenue AI Reconciliation — Customer Data and Authentication Work

Date: 2026-12-07

## Work completed on isolated integration branch

Branch: `reconcile/test-production-integration-2026-12-07`
Base: `autorevenue-ai-2.0-test`
Latest branch commit: `36bf8331533c3c392a98943ad2ddd8d1e49f290f` (documentation update); latest code commit tested: `68d5c5115fc5290f2bf39ca4a46dff53b4b4eddc`
Draft pull request: [#26 — Reconcile customer auth persistence and tenant-scoped writes](https://github.com/rodneyb1986-rgb/autorevenue-ai/pull/26)

The branch is 9 commits ahead of the test branch and 0 commits behind it. The pull request is draft-only and has not been merged.

## Implemented changes

1. Added `db/migrations/20261207_customer_auth.sql`:
   - PostgreSQL table for hashed customer magic-link tokens, expiry, and one-time-use timestamp.
   - PostgreSQL table for hashed customer sessions and expiry.
   - PostgreSQL table for one-time Google OAuth state, tied to a customer record with a foreign key and cascade behavior.
   - Expiry indexes for cleanup and lookup.

2. Added a versioned, transactional migration runner:
   - Records applied schema migration versions.
   - Uses a PostgreSQL advisory transaction lock so concurrent service instances do not race the migration.
   - Runs the DDL only when the migration version has not been applied.

3. Added a compatibility migration for existing customer access:
   - Copies legacy token/session hashes from the existing JSONB state into the new relational tables.
   - Clears the old arrays only after the inserts complete in the same transaction.
   - Preserves valid legacy sign-in links and sessions rather than forcing customers to sign in again.

4. Changed customer authentication:
   - Magic-link tokens are stored as SHA-256 hashes in PostgreSQL.
   - Redemption uses a conditional single-use update and creates the customer session in the same transaction.
   - Session validation reads from PostgreSQL, not a process-local copy of the JSONB state.

5. Changed Google OAuth state handling:
   - OAuth state is stored as a hash in PostgreSQL and bound to the customer ID.
   - Callback consumes the state once from PostgreSQL, so it is not dependent on a particular process's memory.

6. Tightened Hayspear proposal finalization:
   - Publish and rollback state updates now include customer ID, project ID, product ID, and expected previous status in the SQL predicate.
   - This prevents an update from being finalized against a proposal outside the authenticated tenant's scope.

7. Added focused regression tests for the migration, legacy data transfer, persistent sessions, single-use magic links, OAuth state consumption, and tenant-scoped Hayspear finalization.

## Automated verification

GitHub Actions run [#549](https://github.com/rodneyb1986-rgb/autorevenue-ai/actions/runs/47925098981) completed successfully on the latest branch commit `36bf8331533c3c392a98943ad2ddd8d1e49f290f`. The run included the server syntax check and all unit tests: **104 passed, 0 failed**.

Successful steps:
- Dependency installation
- `node --check server.js`
- `node --check public/app.js`
- `npm test`

## Render environment inventory — names only

Both production and test services have `DATABASE_URL`, `APP_SESSION_SECRET`, `STRIPE_MODE`, `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET` configured by name. Secret values were not read.

Production-only key names include `SEO_AUTO_PUBLISH_METADATA` and production SEO publishing configuration. Test-only key names include `SEO_PILOT_EMAILS`, `SEO_PILOT_ENABLED`, and `SEO_PILOT_TIER`. The test service also has Hayspear manager credential key names, but the explicit sandbox publishing gate variables are not present in its service-level environment key list. No Hayspear publishing was attempted.

Environment-variable values, database connection strings, Stripe keys, webhook secrets, OAuth secrets, and admin credentials were not read or changed.

## Render database isolation check

Render lists two separately named AutoRevenue databases:
- Test: `autorevenue_ai_test_db`, Ohio.
- Production: `autorevenue_ai_production_db`, Oregon.

The test Render service and test database are both in Ohio; the production service and production database are both in Oregon. This is consistent with the intended separation, but it does not prove which database each service's `DATABASE_URL` points to. Render's safe environment inventory exposes the variable name, not its value. The read-only query attempt against the test database was blocked by its IP allowlist; no allowlist change was made. Therefore database binding remains an explicit pre-merge verification gate.

## Not yet done — intentionally gated

- The migration has not been deployed or applied to either Render database.
- The draft PR has not been merged into the test branch.
- No Render deployment was triggered by this reconciliation work.
- No production branch, service configuration, database, Stripe account, or live billing data was changed.
- No customer data, Google account, or BigCommerce product was accessed or modified.

## Next acceptance gates

1. Review the draft PR and its CI results.
2. Confirm the test service's `DATABASE_URL` points to its own isolated database, not production. The variable name is present, but its value and database identity were not exposed by the safe environment inventory.
3. Confirm the test service's Stripe secret is a test-mode key and its webhook secret belongs to the test endpoint. The key names exist; secret values were not inspected.
4. Merge to the test branch only after the database and Stripe isolation checks are confirmed.
5. Verify test deployment and database migration, then exercise customer sign-in, Google OAuth, customer ownership boundaries, SEO audit, and Hayspear sandbox gates.
6. Only after the test environment passes acceptance should production reconciliation be planned separately. Production release requires separate explicit approval.
