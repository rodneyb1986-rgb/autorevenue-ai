# AutoRevenue AI 3.0 — Product and Engineering Roadmap

Status: Active development plan  
Branch: `autorevenue-ai-3.0-test`  
Baseline: `autorevenue-ai-2.0-test` at branch creation  
Deployment: No 3.0 Render service is created or deployed by this plan.

## Product goal

Evolve AutoRevenue AI from a collection of marketing and SEO tools into a controlled, continuously operating project-execution platform. A customer should be able to define outcomes, give agents scoped authority, see work progressing, review evidence, and approve consequential actions from one workspace.

## Non-negotiable operating rules

1. **Approval-based autonomy is the default.** Agents may research, plan, monitor, draft, code, test, and prepare changes inside an explicitly approved project scope.
2. **Human approval is required** before publishing, sending outreach or marketing messages, spending money, starting paid services, changing customer-owned external systems, or deploying to production.
3. **No paid commitments** (plans, upgrades, services, APIs, infrastructure) without separate explicit approval.
4. **Production is protected.** 3.0 development and validation stay on isolated test infrastructure. No production database, secrets, service, or customer data mutations as part of development.
5. **Auditable execution.** Every task records its project, agent, inputs, status, timestamps, attempts, outputs, evidence, and approval state.
6. **Safe retries.** Side-effecting actions must use idempotency keys and must never be blindly repeated after an uncertain result.
7. **Tenant isolation.** Every project, task, artifact, approval, usage record, and event must be scoped to the authenticated customer/workspace.
8. **Cost controls.** Track model, input/output tokens, estimated cost, per-project usage, and configurable limits. Do not silently exceed customer limits.

## 3.0 system model

- **Workspace** — customer account, members, plan entitlements, global policy and usage limits.
- **Project** — outcome, description, owner, goals, scope, constraints, connected resources and status.
- **Task** — durable unit of work with priority, schedule, dependencies, retry policy and result.
- **Agent** — specialized worker identity/capability, such as project manager, research, SEO, content, social, lead generation, revenue intelligence, developer, or QA.
- **Run** — one execution attempt for a task, including model usage, logs, artifacts and errors.
- **Approval** — explicit authorization for a specific action, payload, target and expiration; approval cannot be generalized to unrelated actions.
- **Artifact** — draft, report, code change, test result, plan or evidence produced by a run.
- **Event** — append-only activity record for live customer visibility and audit.

## Phased delivery

### Phase 0 — Foundation and isolation
- Keep 2.0 as the stable reference; develop only on this branch.
- Establish 3.0 environment configuration and feature flags.
- Document database migration and rollback strategy before schema changes.
- Add CI checks for unit tests, linting, migration validation and dependency/security checks.
- No production deployment or production database connection.

### Phase 1 — Durable execution engine
- PostgreSQL-backed task queue with atomic claiming, leases, heartbeats, retries, dead-letter state and idempotency.
- Separate scheduler from task execution; worker must be restart-safe.
- Task state machine: queued → scheduled/running → waiting_approval/completed/failed/cancelled.
- Concurrency limits per workspace and task type.
- Stale lease recovery, bounded retries, exponential backoff and operator-visible failures.
- Worker health, queue depth, oldest queued task and last successful cycle metrics.
- Do not claim true 24/7 execution on a sleeping/free web service; validate an always-on worker option separately and obtain approval before any paid infrastructure.

### Phase 2 — Project and agent orchestration
- Project goals, milestones, task boards and dependencies.
- Project manager agent converts approved goals into reviewable task plans.
- Capability registry defines what each agent can and cannot do.
- Agents hand work off through tasks and artifacts, not hidden prompt-to-prompt state.
- Prevent duplicate work with idempotent task creation and project-level locks.
- Human-editable priorities, schedules, pause/resume and cancel controls.

### Phase 3 — Approval and policy center
- Approval inbox with exact action, destination, content/payload, cost estimate and evidence.
- Approvals are single-purpose, time-bounded and revocable.
- Expired or changed payloads require new approval.
- Email sending, publishing, external writes, production deployment and purchases remain approval-gated.
- Record who approved, what was approved, when, and the exact payload hash.

### Phase 4 — Customer command center
- Live activity timeline with task status and agent ownership.
- Project overview: goals, milestones, progress, blockers, next actions and recent outputs.
- Task board with filters, retry details, pause/resume and cancellation.
- Approval inbox and artifact review.
- Usage and estimated cost by day, month, project, agent and model.
- Clear service health and worker heartbeat; distinguish queued, running, sleeping/offline and failed states.
- Mobile-first responsive design and accessible controls.

### Phase 5 — Quality, resilience and controlled rollout
- Integration tests for tenant isolation, authorization, approvals, retries and duplicate suppression.
- Failure injection for worker crash, expired lease, DB outage, model timeout and rate limit.
- End-to-end tests using test accounts and non-production integrations.
- Load tests for queue throughput and workspace fairness.
- Security review of secrets, OAuth scopes, webhook signatures, prompt injection boundaries and audit records.
- Staged test rollout; production release only after explicit approval and a documented rollback plan.

## First implementation sequence

1. Audit the 2.0 test branch's current queue, scheduler, database and portal code; identify reusable code and gaps.
2. Build the 3.0 task state machine and schema in an isolated test database migration.
3. Add worker heartbeats, lease renewal, dead-letter handling, idempotency and queue metrics.
4. Add project/task/agent APIs with workspace-level authorization.
5. Add event stream/activity timeline and a minimal customer project dashboard.
6. Add approval records and approval inbox before enabling any consequential action.
7. Add per-project usage/cost reporting and customer controls.
8. Validate all gates and publish a 3.0 test release note.

## Definition of done for 3.0 beta

- A project goal can be converted into a visible plan and durable tasks.
- Multiple specialized agents can execute tasks and hand off artifacts with traceable ownership.
- Work survives application restarts and recovers safely after worker failure.
- The customer can see live progress, blockers, history, usage and estimated cost.
- Consequential actions cannot execute without a matching, unexpired approval.
- Tenant isolation and authorization tests pass.
- No paid service or production change occurs without explicit approval.
- A documented rollback and operational runbook exists.

## Current state at branch creation

This branch is a planning and development baseline created from the latest 2.0 test branch. The 2.0 PostgreSQL queue foundation is present in the baseline, but it is not yet a complete 3.0 execution platform. The 2.0 test deployment remains separate; no 3.0 Render service or paid resource has been provisioned.
