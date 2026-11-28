# AutoRevenue AI SEO integrations — test branch setup

## Google Search Console

The test service reads Search Console data using a Google service account with read-only Search Console scope.

1. In Google Cloud Console, create or select a project and enable the **Google Search Console API**.
2. Create a service account and generate a JSON key.
3. In Google Search Console, add the service account's `client_email` as a user of the exact domain or URL-prefix property. The service account must be granted access to the property; merely enabling the API is not enough.
4. In the Render **autorevenue-ai-2-0-test** service only, add:
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: the complete service-account JSON key as one environment-variable value.
   - `GOOGLE_SEARCH_CONSOLE_SITE_URL`: optional default property, e.g. `sc-domain:autorevenueai.com` or `https://autorevenueai.com/`.
5. Redeploy the test service, sign in, open **SEO Agent**, and run a Search Console report.

The app requests read-only query and page reports. It does not submit sitemaps, inspect or modify property settings, or make changes to Google Search.

Keep the service-account private key only in Render environment variables. Never commit the JSON key or paste it into the dashboard.

## PageSpeed Insights

The SEO Agent runs mobile Lighthouse tests through Google's PageSpeed Insights API. The optional `GOOGLE_PAGESPEED_API_KEY` environment variable can be added to the test service to use a project quota and enable a Chrome UX Report (CrUX) field-data request for LCP, INP and CLS. Enable the PageSpeed Insights API and Chrome UX Report API for the same Google Cloud project.

Scores and metrics are single-run Lighthouse lab results. They are not field Core Web Vitals. Search Console/CrUX field data is separate and must be available before reporting field LCP, INP or CLS.

## Competitor comparison

The comparison accepts one target site and up to three competitor URLs. Each is crawled with the existing limited crawler (up to 12 same-host pages). It compares on-page metadata and technical findings only. It does not estimate rankings, traffic, backlinks, revenue, market share or competitor performance.

## AI fixes and approval

A user can convert findings from a saved technical audit into work items. Those work items require approval and can be sent through the existing AI planning workflow. The workflow creates implementation plans only; it does not log into, edit, or publish to an external website.

All integrations and changes in this release are limited to the AutoRevenue AI 2.0 test branch and test Render service.
