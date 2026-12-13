# SEO Article Workflow — Implementation Plan

## Objective

Extend the AutoRevenue AI SEO agent so it can identify a genuinely useful, evidence-backed content opportunity, prepare one complete article, and publish it only through an explicit owner approval action. This workflow is separate from the existing seven-page metadata updater.

## Guardrails

- Scope is limited to `autorevenueai.com`; never publish to Hayspear or another property.
- Do not change the existing metadata publisher's target list, cadence, or production configuration.
- No new article is published by a scheduled/background job. Background work may research and prepare a draft only.
- Publication requires a distinct authenticated owner action on the exact reviewed draft.
- A draft must pass duplicate checks against every current public HTML page and recent published article records before it can be approved.
- If topic intent or demand cannot be supported by connected Search Console evidence, mark it as unvalidated and do not auto-select it for publication.
- Never fabricate search volume, rankings, competitor claims, citations, statistics, customer examples, or product capabilities.
- Use only factual claims supported by sources captured with the draft; preserve source URLs and retrieval dates for review.
- Publishing must use an atomic GitHub commit to the approved repository and production branch, with optimistic concurrency checks against the branch SHA.
- Record draft, reviewer decision, commit SHA, published URL, and verification result in PostgreSQL.
- A failed publish or post-publish verification must be visible in the SEO logs and must not be reported as successful.

## Workflow

1. **Opportunity selection**
   - Start with Search Console query/page opportunities and the existing keyword opportunity scorer.
   - Compare each candidate against current sitemap URLs, page titles/H1s, canonical URLs, and existing page content.
   - Prefer improving an existing page when intent overlaps; create a new URL only for a distinct intent gap.
   - Require at least one observed query match or label the opportunity unvalidated.

2. **Research and draft**
   - Generate one article brief with target intent, audience, primary topic, supporting subtopics, and evidence gaps.
   - Research only verifiable sources. Save source URL, title, publisher, and retrieval timestamp.
   - Draft a useful article with a unique title, description, slug, one H1, logical H2/H3 structure, concise conclusion, and relevant internal links.
   - Include citations/references for factual claims; omit unsupported claims.

3. **Automated quality gates**
   - Validate title/description/slug lengths and safe slug characters.
   - Validate semantic HTML, exactly one H1, headings order, canonical, robots directives, and internal link targets.
   - Check for duplicate URL, duplicate title/H1, and substantial content similarity across all current site pages and recent published drafts/articles.
   - Reject malformed or unsupported structured data. Do not create fake ratings, testimonials, offers, or FAQ facts.
   - Require a minimum useful article length and meaningful topical coverage; length alone is not a quality score.
   - If any gate fails, keep the draft blocked and show the exact reason.

4. **Owner approval**
   - Add an SEO Article Drafts area to the admin SEO workspace.
   - Show the full article preview, target query evidence, source list, proposed slug, internal links, duplicate-check result, and quality-gate report.
   - Provide explicit Approve & Publish and Reject actions for the specific draft.
   - Approval must bind to the immutable draft ID and content hash. Any edit invalidates the prior approval.
   - No unattended publishing.

5. **Publication and verification**
   - Re-read the live branch ref and target paths before committing; abort on unexpected changes.
   - Commit the article HTML and sitemap entry together in one GitHub commit.
   - Do not modify unrelated files or pages.
   - After Render deploy succeeds, request the published URL and verify HTTP 200, canonical, indexability, title, H1, and sitemap inclusion.
   - Record the deploy/verification result and provide a rollback commit reference if verification fails.

## Data model

Create a dedicated PostgreSQL table for article drafts with:
- UUID draft ID and content hash
- topic, target query evidence, status, proposed slug, title, description
- complete article HTML/Markdown and source records
- duplicate-check and quality-gate reports
- created/updated timestamps
- approved-by identifier and approval timestamp
- published commit SHA, URL, deploy/verification status, and error details

Use constrained statuses such as `draft`, `blocked`, `ready_for_approval`, `approved`, `publishing`, `published`, `verification_failed`, and `rejected`.

## Acceptance criteria

- Scheduled SEO review can create a draft but cannot publish it.
- A draft with duplicate or unvalidated topic intent cannot reach `ready_for_approval`.
- Only an authenticated owner can approve the exact content hash.
- Repeated approval requests cannot create duplicate commits or duplicate URLs.
- Sitemap and article HTML publish atomically.
- A successful publish is not declared until the live URL and sitemap are verified.
- Unit tests cover duplicate detection, validation failures, approval/hash mismatch, stale branch SHA, duplicate publish attempts, and failed verification.
- Existing metadata-publisher tests and behavior remain unchanged.

## Release sequence

1. Implement and test on an isolated branch.
2. Deploy to the separate AutoRevenue AI test service and exercise the full draft-to-approval flow.
3. Review test evidence and merge only after acceptance criteria pass.
4. Deploy production code without changing unrelated environment settings.
5. Run one owner-reviewed article publication as the controlled production test.
