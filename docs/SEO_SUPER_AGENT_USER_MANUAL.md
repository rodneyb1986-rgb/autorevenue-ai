# AutoRevenue AI — SEO Super Agent User Manual

**Applies to:** AutoRevenue AI 2.0 test build  
**Test URL:** https://autorevenue-ai-2-0-test.onrender.com  
**Test branch:** `autorevenue-ai-2.0-test`  
**Audience:** Admins and SEO service operators

> This manual describes the capabilities documented in the current test branch. Features marked **Not yet complete / not connected** must not be represented to customers as active. The test build is approval-first: research, audits, analysis, planning and internal drafts do not authorize edits or publication on a customer's website.

## 1. What the SEO Super Agent does

The SEO Super Agent is intended to work as a technical SEO analyst and action planner. It should inspect a website, explain what it could and could not inspect, identify technical and content opportunities, prioritize work, prepare implementation-ready drafts/plans, and measure changes using connected data.

It is not a ranking guarantee and must not invent search volume, rankings, traffic, backlinks, conversions, competitor performance, or revenue.

## 2. Safe operating rules

1. Work on the test service until the owner explicitly approves a production release.
2. Confirm the website URL is complete, for example `https://hayspear.com`, not just `hayspear`.
3. Audit before recommending changes.
4. Treat audit observations, connected-provider metrics, hypotheses, and recommendations as different evidence classes.
5. Review every recommendation and draft before using it.
6. Do not publish, change DNS, alter a live website, send customer messages, buy services, or spend money without explicit approval for that exact action.
7. Never paste API keys, OAuth secrets, passwords, or database credentials into GitHub, reports, or chat.

## 3. First-time setup

### A. Sign in

1. Open the test URL above.
2. Sign in using the authorized test admin account.
3. Open **SEO Agent**.
4. Confirm the page loads and that the agent reports its connection/configuration status.

If sign-in or the page fails, record the exact error and time. Do not repeatedly submit credentials.

### B. Add a website

1. Open the SEO Agent project/site area.
2. Enter the full canonical website URL, including `https://`.
3. Use the domain's preferred hostname consistently (www or non-www).
4. Save the project.
5. Confirm the saved URL before starting an audit.

For a Hayspear test project, use `https://hayspear.com`. A bare value such as `hayspear` is not a valid public website URL and previously caused DNS errors.

### C. Connect Google Search Console (optional, recommended)

Search Console supplies real Google search query and page data. It is read-only in this integration.

1. In Google Cloud Console, enable **Google Search Console API**.
2. Configure the Google Auth Platform consent screen. If the app is in Testing, add the Google account that owns the Search Console property as a test user.
3. Create a **Web application** OAuth client.
4. Add this exact redirect URI:  
   `https://autorevenue-ai-2-0-test.onrender.com/api/seo/google/callback`
5. In the Render **test service only**, set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`.
6. Keep `APP_SESSION_SECRET` configured (at least 32 characters). Never put secrets in source control.
7. Redeploy the test service.
8. Sign in, open **SEO Agent**, select **Connect Google Search Console**, and authorize the Google account that has access to the property.
9. Enter the property exactly as it appears in Search Console, such as `sc-domain:example.com` or `https://www.example.com/`.
10. Fetch a report and verify the property and date range shown.

The app requests the read-only `webmasters.readonly` scope. It does not change Search Console settings or submit sitemaps. If `APP_SESSION_SECRET` is rotated, reconnect Search Console.

### D. Optional PageSpeed Insights connection

1. Enable the PageSpeed Insights API and (if requesting field data) the Chrome UX Report API in Google Cloud.
2. Add `GOOGLE_PAGESPEED_API_KEY` to the test Render service.
3. Redeploy and run the mobile PageSpeed report.

A Lighthouse score is a lab result from a test run. It is not the same as field Core Web Vitals. Report field LCP, INP, or CLS only when CrUX/Search Console field data is actually returned.

## 4. Run a technical SEO audit

1. Select the correct project and confirm its full URL.
2. Start the audit.
3. Wait for the audit request to finish; do not assume that a loading screen means the crawl is still progressing.
4. Open the saved report.
5. Review the crawl coverage before interpreting findings.

The crawler is bounded: default maximum 100 same-host HTML pages, with a hard ceiling of 250 when configured. It starts from the homepage and discovers URLs from same-host links and XML sitemaps. It observes robots.txt rules, follows only same-host redirects, limits response size and request time, and does not guarantee a complete site crawl.

Always review these coverage fields when present:
- Pages crawled and configured page limit
- Whether robots.txt was found
- Sitemap URLs discovered and sitemap pages crawled
- Internal links discovered and unique targets
- Uncrawled internal targets and orphan-page findings
- Fetch errors and per-URL errors

### If only one page is crawled

Check in this order:
1. Confirm the saved URL is a full URL such as `https://example.com`.
2. Open the site's `/robots.txt` and verify that important paths are not disallowed for the audit crawler.
3. Confirm that the XML sitemap is reachable and lists canonical, same-host page URLs.
4. Check whether homepage navigation links are present in the returned HTML. JavaScript-only links may not be discovered by this limited HTML crawler.
5. Read the report's fetch errors and crawl-coverage fields.
6. Check the test service's `SEO_MAX_PAGES` setting. A value of `1` limits the crawl to one page; otherwise the default is 100 and the maximum is 250.

Do not call a one-page sample a full-site audit. Fix the URL/discovery/robots issue and rerun the audit.

## 5. Understand audit findings

The audit can inspect available HTML and response information for:
- HTTP status and error pages
- Page titles and title length
- Meta descriptions and description length
- H1 headings
- Approximate visible text depth
- Canonical tags
- Robots/noindex directives
- Image alt attributes
- Viewport metadata
- JSON-LD presence, parse validity, and selected required-property checks
- Same-host internal links
- Duplicate titles and descriptions
- Broken internal links among crawled pages
- Sitemap-listed orphan pages and crawl-graph coverage

Severity meanings:
- **Critical:** broad crawl/indexation blocker or serious site failure; reserve for genuinely blocking issues.
- **High:** important issue with likely material impact.
- **Medium:** meaningful issue requiring review.
- **Low:** optimization or heuristic warning.

Some checks are heuristics. For example, short content is not automatically bad; utility, product, and transactional pages may appropriately be concise. JSON-LD checks are not a complete Schema.org validator.

## 6. Search Console reports

When connected, use Search Console to review query and page performance over the selected date range. Record:
- Exact property
- Date range
- Search type and filters, if shown
- Clicks, impressions, CTR, and average position only when returned by Google
- Queries and pages with meaningful opportunity signals

Do not confuse average position with a guaranteed ranking, and do not compare date ranges without checking seasonality and filters. If Search Console is not connected, label those insights **Not connected** rather than estimating them.

## 7. Keyword research and opportunity analysis

Use keyword research to identify topics and search intent, then map each opportunity to an appropriate existing or planned page.

For every proposed keyword/topic, record:
- Search intent (informational, commercial, transactional, navigational)
- Target audience and business relevance
- Proposed page or URL
- Evidence source and date
- Whether volume/difficulty is provider data, an estimate, or unavailable
- Recommended next step

Never invent search volume, keyword difficulty, rankings, or demand. If no provider is connected, describe the topic as a qualitative opportunity, not measured keyword data.

## 8. Competitor comparison

The documented comparison supports one target site and up to three competitor URLs. Each site is sampled with a limited crawl (up to 12 same-host pages) and compared for on-page metadata and technical findings.

It does **not** establish competitor rankings, traffic, backlinks, market share, conversion rate, or revenue. Use it to identify technical/content patterns to investigate, not to claim who is winning search.

## 9. Growth plans, recommendations, and approvals

1. Run an audit first.
2. Generate or open the Growth Plan for the selected project.
3. Read the evidence and rationale behind each recommendation.
4. Check priority, effort, confidence, dependencies, affected URLs, and expected measurement.
5. Approve only the specific internal work item you want prepared.
6. Use draft/implementation-plan functions to prepare proposed work.
7. Review the output before using it outside the app.

Approval of a plan or draft is not permission to publish it to a website. External edits and publication remain disabled unless a separate, explicitly authorized implementation workflow is built and approved.

## 10. Monitoring and reports

Use project monitoring settings only after confirming the intended cadence and usage limits. The current SEO plan documentation describes tier-based limits; actual entitlement and usage shown by the app are authoritative.

For each review cycle:
1. Open the latest audit/report.
2. Compare it with the prior report using the same scope where possible.
3. Identify fixed, new, and unresolved findings.
4. Record any website changes made outside AutoRevenue AI.
5. Re-run the audit and verify the result at the website.
6. Keep lab performance metrics separate from field metrics.

Do not describe scheduled monitoring as guaranteed until the deployed scheduler/worker has been verified to run reliably.

## 11. Customer portal and account

The customer portal is a separate customer-facing experience. Customer records must be isolated by tenant and authenticated customer session. Admin-only SEO routes must never be exposed to customer sessions.

The existing test branch includes customer magic-link access, customer SEO project operations, audit/Growth Plan/report routes, monitoring controls, and account/billing routes. However, the product architecture notes that complete tenant-scoped integration storage, customer SEO workspace coverage, and recurring service delivery are still areas requiring verification/completion. Do not promise a fully self-service agency platform until tenant-isolation tests, billing-entitlement checks, integration ownership, and customer workflows pass acceptance testing.

## 12. Troubleshooting checklist

| Symptom | First checks |
|---|---|
| Project cannot be crawled | Full `https://` URL, DNS/public reachability, TLS, redirects |
| Only one page crawled | Page limit, robots.txt, sitemap, HTML links, fetch errors |
| Search Console unavailable | OAuth client/secret, exact redirect URI, test user, property access |
| PageSpeed unavailable | API enabled, API key/quota, request errors |
| No keyword metrics | Confirm keyword provider is configured; do not invent metrics |
| Report appears incomplete | Review crawl coverage and errors; rerun only after correcting cause |
| Customer sees wrong project | Verify signed-in account and tenant-scoped project ownership; do not use admin routes |

## 13. Release-readiness checklist

Before calling the SEO Super Agent complete or enabling customers:
- [ ] All SEO routes have correct admin/customer authorization boundaries.
- [ ] Cross-tenant read, write, delete, export, and inference tests pass.
- [ ] Project URL validation and crawler coverage tests pass.
- [ ] Crawling respects robots rules, same-host restrictions, timeouts, response-size caps, and page limits.
- [ ] Search Console OAuth, token encryption, property ownership, and disconnect/rotation behavior are tested.
- [ ] PageSpeed lab metrics and CrUX field metrics are clearly separated.
- [ ] Keyword provider provenance, quotas, and missing-data behavior are tested.
- [ ] AI output is schema-validated and cannot invent evidence.
- [ ] Usage and cost caps are enforced server-side.
- [ ] Monitoring schedule, retry behavior, and job history are verified.
- [ ] Drafts cannot publish or modify a customer's site without separate exact approval.
- [ ] Reports identify scope, evidence, coverage, limitations, and date range.
- [ ] Mobile customer-portal workflows pass end-to-end tests.
- [ ] Test deployment passes the full test suite and acceptance checks.
- [ ] Production release is separately approved by the owner.

## 14. What “complete” means

A complete SEO Super Agent must reliably deliver the full loop:

**Discover → Crawl → Diagnose → Research → Prioritize → Plan → Draft → Obtain approval → Implement through an authorized integration → Verify → Report → Monitor.**

The current approval-first test build supports meaningful parts of discovery, crawling, technical diagnosis, research/integration paths, planning, drafts, reports, and customer project workflows. The final release gate is not met until all integrations, customer tenancy, cost controls, monitoring reliability, UI workflows, and end-to-end acceptance tests are verified.
## 12. SEO Super Agent automation controls

The admin Workspace Settings page contains a master automation switch, a main SEO Super Agent level, and ten independent function levels: Website Audits, Keyword Research, Google Search Console, Competitor Intelligence, Technical SEO, On-Page SEO, SEO Content Creator, Local SEO & Backlinks, Growth Planner, and Monitoring & Reporting.

Permission rule: the effective level for each SEO function is the lower of the main SEO Super Agent level and that function's selected level. The master switch overrides all function settings. The server enforces these checks on the admin and customer SEO action routes; hiding a button is not the security boundary.

Level guide:
- **Off (0):** the function's protected actions are blocked.
- **Level 1 — Monitor:** read-only checks, reports and monitoring.
- **Level 2 — Assistant:** analysis, recommendations, plans and internal drafts.
- **Level 3 — Operator:** approved internal workflow steps and higher-risk preparation; external publishing still requires its separate authorization workflow.
- **Level 4 — Autonomous:** maximum configured internal authority, still capped by the parent SEO level and never a blanket grant to publish, message customers, spend money or change production.

The SEO Specialist Workbench provides an on-page review, an evidence-based content-draft generator, and a local SEO review. Content drafts are saved as unpublished drafts. Local SEO checks only the supplied business details and sampled website signals. Google Business Profile ownership, local rankings, backlink counts and referring-domain metrics remain unavailable until their provider integrations are connected; the agent must not invent them.

The existing scheduled monitoring worker checks the Monitoring & Reporting and Website Audits permissions before processing due audits. Monitoring remains limited by the customer's paid service tier and selected schedule. A permission setting does not override subscription limits.

To verify controls, sign in to the test admin workspace, open SEO Super Agent, then Workspace Settings. Change a function to Off and save; its protected server endpoint should return HTTP 403. Raise an individual function above the main SEO level; the status view must continue to show the lower effective level. Do not test publishing against production.
