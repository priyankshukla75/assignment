# Product and implementation decisions

## Audit scoring

Each category is scored from 0 to 100 using explicit pass/fail thresholds. The overall score is the unweighted arithmetic mean of the four category scores, rounded to the nearest integer.

| Category | Check points |
| --- | --- |
| Technical | HTTPS on all audited pages (30); all status codes are 2xx/3xx (30); average response time <= 2 seconds (20, 10 if <= 4 seconds); average page size <= 500 KB (20, 10 if <= 1.5 MB). |
| Content | Every page has a title (30); every title is 10-60 characters (20); every page has a meta description (30); every description is <= 160 characters (20). |
| Accessibility | Exactly one H1 per page (40); every image has non-empty alt text (40); at least one audited page has multiple heading levels (20). |
| Crawlability | robots.txt is available (20); a valid sitemap.xml is found (25); the homepage exposes at least one internal link (25); schema.org JSON-LD is detected (30). |

These are deterministic heuristics, not a standards certification. Missing or failing checks create actionable issues; status, response-time, and page-size values are also recorded in the JSON report.

## Downgrade policy

On a subscription change, websites are ordered by creation time and ID. The oldest sites stay unpaused up to the new plan's website allowance; remaining sites are paused, never deleted. If the plan has a slower minimum schedule, disallowed schedules are changed to the slowest schedule the new plan allows. Upgrading recalculates the allowance and unpauses eligible sites.

## Background run lifecycle

Manual and scheduled runs persist a unique `(website_id, run_key)` before work starts. A worker claims queued rows transactionally with `SKIP LOCKED`; retries update the same run rather than inserting another result. Reports are persisted before AI analysis so a retry after an AI/network failure does not recrawl the site. Transient errors retry up to four total attempts with 30, 60, and 120 second delays. A five-minute worker lease is renewed while a run is processing.

## Mock integrations

- **Billing:** `BillingProvider` is the integration boundary. The included mock creates a signed, ten-minute checkout reference and exposes a fake pay action. Mock webhooks use an HMAC-SHA256 signature over the exact request body. The same `applyBillingEvent` function processes checkout and verified webhook events, and unique event IDs make replay safe. No payment gateway is connected.
- **Reset email:** no email vendor is connected. Development returns a reset-link preview so the flow can be exercised; production returns only the generic message and requires an email adapter to deliver the stored token link.
- **AI:** when OpenRouter credentials and a model are available, only the structured report JSON is sent for suggestions. Otherwise, a deterministic issue-to-action provider supplies suggestions and records itself as `mock`.

## Crawler safety and scope

Only read-only GET requests are made. URL validation checks DNS and the test request before saving; DNS is pinned for each request and private/reserved IPs, non-standard ports, credentials, and cross-domain redirects are rejected. The crawler honors robots.txt rules and crawl-delay, and is limited to one homepage plus five same-origin internal pages, one request at a time, with an 8-second request timeout and a 2 MB response cap.
