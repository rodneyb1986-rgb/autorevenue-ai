# AutoRevenue AI SEO integrations — test branch setup

## Google Search Console

The test service supports user-authorized Google OAuth, Render-managed Google Workload Identity Federation (OIDC), and a legacy service-account JSON key fallback. Google OAuth is the recommended path for Render Free workspaces because it does not require service-account keys or managed OIDC.

### Google account OAuth (recommended for Render Free)

1. In Google Cloud Console, enable the **Google Search Console API** for the project.
2. Configure the Google Auth Platform consent screen. Use External if this is a personal Google account; while the app is in Testing, add the Google account that owns the Search Console property as a test user.
3. Create an OAuth client ID with application type **Web application**.
4. Add this exact authorized redirect URI: `https://autorevenue-ai-2-0-test.onrender.com/api/seo/google/callback`.
5. In the Render **autorevenue-ai-2-0-test** service only, add `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` using the values from Google Cloud. Keep `APP_SESSION_SECRET` configured (at least 32 characters). Do not add secrets to GitHub or chat.
6. Redeploy the test service, sign in, open **SEO Agent**, and tap **Connect Google Search Console**. Sign in with the Google account that has access to the property and approve the read-only Search Console permission.
7. Enter the property exactly as it appears in Search Console (for example `sc-domain:autorevenueai.com`) and fetch a report.

The OAuth refresh token is encrypted with `APP_SESSION_SECRET` before it is saved in the app's persistent state. The integration requests only `webmasters.readonly`; it does not change Search Console settings or submit sitemaps. If you rotate `APP_SESSION_SECRET`, reconnect Google Search Console.

### Render-managed OIDC

1. In Google Cloud, enable the IAM API, Security Token Service API, and IAM Service Account Credentials API. Also enable the Google Search Console API.
2. Create a workload identity pool and OIDC provider using:
   - Issuer: `https://oidc.render.com/{WORKSPACE_ID}`
   - Audience: **Default audience**
   - Mapping: `google.subject = assertion.sub`
3. Restrict the provider to the intended Render service with an attribute condition, or grant access using the exact federated subject. Render subject format:
   `workspace:{WORKSPACE_ID}:environment:{ENVIRONMENT_ID}:service:{SERVICE_ID}`.
   Services not assigned to a named Render environment use `default` for the environment ID.
4. Create/select the `autorevenue-seo-agent` service account. Grant the exact Render federated principal the **Workload Identity User** role on that service account.
5. Grant the service account read access to the Search Console property by adding its email as a user of the exact property. The property must be verified/available and the Google Search Console API enabled.
6. In the Render **autorevenue-ai-2-0-test** service only, add:
   - `GCP_WORKLOAD_IDENTITY_PROVIDER`: full provider resource name, e.g. `projects/{PROJECT_NUMBER}/locations/global/workloadIdentityPools/{POOL_ID}/providers/{PROVIDER_ID}`.
   - `GCP_SERVICE_ACCOUNT_EMAIL`: the email address of `autorevenue-seo-agent`.
   - `GOOGLE_SEARCH_CONSOLE_SITE_URL`: optional default property, e.g. `sc-domain:autorevenueai.com` or `https://autorevenueai.com/`.
7. Redeploy the test service. Render automatically supplies `GOOGLE_APPLICATION_CREDENTIALS`; do not set that variable manually and do not download or upload a credential config file.
8. Sign in, open **SEO Agent**, and run a Search Console report.

The application uses Application Default Credentials with the read-only Search Console scope when `GCP_WORKLOAD_IDENTITY_PROVIDER` is configured. It requests query and page reports only; it does not submit sitemaps, modify property settings, or make changes to Google Search.

### Legacy service-account JSON fallback

For environments not using Render OIDC, `GOOGLE_SERVICE_ACCOUNT_JSON` may contain a service-account JSON key. Add the service account's `client_email` as a user of the exact Search Console property. Keep the private key only in Render environment variables; never commit it or paste it into chat.

## PageSpeed Insights

The SEO Agent runs mobile Lighthouse tests through Google's PageSpeed Insights API. The optional `GOOGLE_PAGESPEED_API_KEY` environment variable can be added to the test service to use a project quota and enable a Chrome UX Report (CrUX) field-data request for LCP, INP and CLS. Enable the PageSpeed Insights API and Chrome UX Report API for the same Google Cloud project.

Scores and metrics are single-run Lighthouse lab results. They are not field Core Web Vitals. Search Console/CrUX field data is separate and must be available before reporting field LCP, INP or CLS.

## Competitor comparison

The comparison accepts one target site and up to three competitor URLs. Each is crawled with the existing limited crawler (up to 12 same-host pages). It compares on-page metadata and technical findings only. It does not estimate rankings, traffic, backlinks, revenue, market share or competitor performance.

## AI fixes and approval

A user can convert findings from a saved technical audit into work items. Those work items require approval and can be sent through the existing AI planning workflow. The workflow creates implementation plans only; it does not log into, edit, or publish to an external website.

All integrations and changes in this release are limited to the AutoRevenue AI 2.0 test branch and test Render service.
