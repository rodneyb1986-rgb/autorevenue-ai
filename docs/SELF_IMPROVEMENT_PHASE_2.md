# Phase 2: agent plan reliability (shadow only)

The owner dashboard and existing daily shadow job now compare the current plan normalizer with a versioned strict contract candidate. The existing Phase 1 task-outcome calibration and job kill switch remain unchanged. No model, API, customer action, paid request, extra service, or production configuration change is needed by this feature.

- Fixed, synthetic, labeled JSON contract cases: 7 valid, 23 invalid. Results measure agreement with this stricter proposed contract, not correctness of real model answers. The current normalizer deliberately accepts/coerces certain inputs; disagreement is not evidence of an exploitable vulnerability.
- The strict candidate preserves existing semantic boundaries and requires exact fields, typed approval, zero numeric budget, bounded timebox and nontruncated fields. The candidate prompt is a versioned draft, never used by the active agent.
- The gate requires at least two more correct cases than baseline, no critical false accepts or false rejects, and no increase in false accepts. Passing only makes the candidate eligible for review; it does not authorize activation.
- A bounded read-only compatibility check aggregates at most 500 saved tasks, limited to explicitly no-approval internal measurement and revenue-experiment types. No task text, identifiers or individual results leave the report. Saved plans were normalized earlier, so this cannot measure original completion accuracy.
- Daily results persist in the existing job ledger. History remains backward compatible; results from earlier job versions have a null benchmark status. Owner authentication and cache control are unchanged.

## Review and rollback

Run `node --test test/agent-benchmark.test.js` and the existing full GitHub Actions suite with isolated PostgreSQL. Check the owner's dashboard and the persisted daily job in test before production deployment. The existing `SELF_IMPROVEMENT_SHADOW_ENABLED=false` switch stops scheduled evaluation. If needed, revert the Phase 2 change; no new schema or data migration was introduced. Existing historical records remain intact. Do not enable the proposed validator or prompt without a separate owner decision.

## Next independent evidence

Use prospective, independently labeled original agent-plan outputs, with data minimization and a held-out evaluation set. Measure correctness, evidence-grounding, approval compliance, and actual task outcomes before suggesting a prompt or workflow change. No claims of customer revenue improvement or general intelligence follow from the synthetic benchmark. Phase 2 is a measurement and review mechanism, not a system that edits or deploys its own code.
