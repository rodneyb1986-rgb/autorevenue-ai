# Phase 3: real plan and outcome learning (shadow only)

This phase extends the existing owner-authenticated self-improvement report and daily durable job. It collects metadata during normal, already-budgeted manual and scheduled plan generation. The planner, model, prompt, budget checks, schema normalization, approval rules, and execution actions remain unchanged. No extra model requests, external actions, database tables, resources or migrations are introduced.

## Data and evaluation scope

- Observe only successfully saved plans for internal measurement and revenue-experiment tasks with explicit requiresApproval=false. A single current observation belongs to a specific saved plan timestamp and normalized plan fingerprint. The owner-only task record retains metadata, not another copy of the response or private content. A changed/replaced plan cannot inherit the old observation. The existing shadow flag controls both capture and scheduled evaluation.
- Compare each original parsed response against the proposed strict contract before normalization. Record conformance, source (manual/scheduled), and whether code fences were removed. Do not count rejected or superseded outputs; this is not the unconditional model success rate.
- Keep historical normalized plans separate: no claim that original raw content or model accuracy can be reconstructed. Report counts only; no task identifiers, individual text, fingerprints or customer information in the aggregate report.
- Link a current plan to owner-confirmed completed outcomes (with a recorded outcome after plan creation) or an explicitly logged dismissal after plan creation. An unresolved task is not a failure. A completed task is not proof of goal attainment, factual accuracy, sales or causal benefit. Track whether a confirmed result also has an actual value recorded. Timebox maturity is a diagnostic age, not a commitment date or automatic escalation.

## Fixed advisory gates

The gates were selected as provisional conservative diagnostic thresholds, not calibrated statistical guarantees:

- At least 20 observed saved plans and 3 strict contract mismatches: suggest a prospective test of the existing explicit-contract prompt draft.
- At least 10 observed plans past their planned timebox, including 5 unresolved: suggest an internal owner-outcome review workflow.
- If neither gate fires, at least 20 observed, 10 mature and 10 closed observed plans are needed to recommend retaining baseline; otherwise report insufficient evidence.
- A suggestion is review-only. No model prompt or workflow is activated, no task is automatically completed/dismissed, and no contact, spending, publishing, account access or data sharing occurs.

## Prospective test and promotion protocol (not executed)

1. Freeze a new prompt/workflow version and evaluation rubric before observing its results. Keep control and candidate outputs separated and label test cases independently; stratify by planning source/task type. For prompt testing, evaluate original accepted **and rejected** responses, evidence-grounding, approval boundaries and measurable correctness. Use a held-out set, never a synthetic contract score alone.
2. Report both cohort denominators, owner-confirmed dispositions and observed real-world metrics. For workflow testing, compare a scoped review queue with unchanged baseline; measure time to owner disposition and outcome-field completeness, not revenue unless verified separately.
3. Any live candidate scheduling or changed model call allocation needs separate authorization. Do not add paid calls. Use offline fixtures or a specifically approved allocation of the existing budget. Require regression checks, zero new approval-boundary failures, owner review and separate production approval before active behavior changes.
4. Daily shadow evaluation is stored in the existing job ledger. The current day's existing job is not rerun just to populate the new report; the next normal job persists it. Older rows are compatible and lack the new status. Disable the existing shadow flag to stop new capture and scheduled evaluations, or revert this code to Phase 2. Existing records remain intact.

Tests: agent-outcome-learning covers contract observation, data minimization, stale/missing observations, owner labels, fixed gates, bounded input and no mutation. agent-outcome-capture verifies the actual manual and scheduled handler code with an isolated fake model and state store. The existing PostgreSQL/HTTP and UI regression tests verify persistence, authentication, history, kill switch, and rendering. No live model used in test.
