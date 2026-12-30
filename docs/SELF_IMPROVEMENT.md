# AutoRevenue AI — bounded recursive improvement (phase 1)

## Purpose
Learn from actual completed internal tasks, evaluate a candidate against a fixed baseline
using a chronological holdout, and repeat as evidence changes. This is a shadow
learning loop, not permission to change production behavior or its own safety rules.

## Existing infrastructure
- Existing owner-authenticated admin session and PostgreSQL-backed durable worker.
- Existing workspace task outcomes (owner-confirmed completion or dismissal).
- No dependency, paid API, new resource, customer dataset, or external action.
- Customer SEO, Hayspear, approvals, billing, delivery, outreach and any task not
  explicitly marked as no-approval are outside this phase.

## Operation
- GET `/api/admin/self-improvement` computes an advisory snapshot with the current
  evidence. It cannot change any task, prompt, priority, credential, or policy.
- `SELF_IMPROVEMENT_SHADOW_ENABLED=true` opts into one daily durable
  `workspace.self_improvement` evaluation; results are stored in the existing job ledger.
  Leave it unset to disable scheduled evaluations. The endpoint always requires owner auth.
- The evidence fingerprint distinguishes changed from repeated evidence.
- Minimum 40 chronological training records + 20 holdout records, both classes and
  coverage of both task types are required. Training outcomes must precede holdout tasks.
- Baseline estimates the global owner-confirmed completion rate; the candidate uses
  smoothed category estimates. A lower Brier score means better retrospective probability
  calibration/accuracy, not more sales or causal improvement. A candidate needs at least
  0.02 absolute improvement and no material category regression before it is eligible
  for a prospective test. No automatic activation is implemented.
- Dismissal is not necessarily failure. Selection bias, historical changes, and repeated
  retrospective comparisons limit interpretation. Insufficient data is not success or failure.

## Release and evolution
1. Review this draft, run the full suite, verify admin access and stage with synthetic tasks.
2. Opt into daily shadow evaluation in test only. Verify exactly one job per UTC day,
   persisted results, auth, disable behavior, and no paid calls or external actions.
3. Review observed baseline metrics and data sufficiency. Do not manufacture evidence.
4. Design a separate prospective, randomized test before proposing any scheduling change.
5. In a later release, add versioned prompt/workflow candidates, independent held-out
   evaluation, a regression harness, explicit owner approval, rollback and live monitoring.
   Keep code generation isolated from credentials, billing, customer data, and deployment
   authorization. A candidate cannot modify the evaluator, approval gates or spending caps.

The user can stop evaluation by disabling the environment switch. Remove the route and
worker registration by reverting this release; no new database tables or migrations.
