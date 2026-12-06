# Sales Prospector

Internal tool for the sales team. Enter a business's Instagram handle and up to 3 competitors to see:

- followers, average interactions, engagement rate and posting rate per account
- which formats (Reel, Carousel, Image, Video) beat each account's own average
- posts with above-normal engagement (more than 1.5× the account average, the same rule as Cerberus `CreatorAnalysis`)
- hashtags competitors use that the business doesn't
- **ads compared** from Meta's Ad Library: ads found, running now, launched in the last 30 days, median days running, platforms, and each account's longest-running ads
- accounts the business and competitors tag in captions, with followers, engagement and shared hashtags
- a **creator request list CSV** whose columns match Cerberus `CreateSoftUserDTO`, so the data team can upload it through the existing soft-user import

## Setup

Needs **Node 24** and **MongoDB** (a local `mongod` is fine).

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run seed                 # super admin + 2 demo members with sample data (demo skipped when NODE_ENV=production)
npm run dev                  # http://localhost:3000
```

| Variable | What |
| --- | --- |
| `IG_USER_ID` | ID of the Instagram **business** account that makes the calls (the one Cerberus uses for Business Discovery works) |
| `IG_ACCESS_TOKEN` | Long-lived token for that account with `instagram_basic` and `pages_read_engagement` |
| `MONGODB_URI` | e.g. `mongodb://127.0.0.1:27017/sales_rep_pitch` |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SUPER_ADMIN_NAME` | The super admin `npm run seed` creates. Demo members: `alice@demo.local` / `bob@demo.local`, password `demo-pass-123`. |
| `META_ADS_TOKEN` | User token for the [Ad Library API](https://www.facebook.com/ads/library/api/), set up as below. Without it the ads section shows setup steps and the rest of the report still works |

Uses the Instagram Graph API **Business Discovery** endpoint (v24.0), so it can only read **business and creator** accounts. Personal or private accounts show as "not found".

Ads come from the Ad Library API (`/ads_archive`). Meta only returns ads that aren't political if they were shown in the **EU**, so a business that advertises only outside the EU shows "none found". The API looks up Facebook Pages, not IG handles, so each account's Page is found by matching its name to the IG handle or display name. No spend or sales data is available; "days running" stands in for which ads the advertiser kept paying for.

### Ad Library API access (one time)

1. The Facebook user who will own the token confirms their identity and location at [facebook.com/ID](https://www.facebook.com/ID). Meta can take a day or two.
2. With that user, open [facebook.com/ads/library/api](https://www.facebook.com/ads/library/api/), select **Access the API** and accept the terms.
3. At [developers.facebook.com](https://developers.facebook.com/apps), create an app, or use one where that user is an admin.
4. In [Graph API Explorer](https://developers.facebook.com/tools/explorer/), pick that app, select **Generate Access Token** as that user, and put it in `META_ADS_TOKEN`.
5. The Explorer token expires in about an hour. Swap it for a long-lived one (about 60 days) with the [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/) → **Extend Access Token**.

## Access

- **super_admin**: sees and manages everything: every member's businesses (deleted ones included), members (create, disable, change role, reset password), the global activity log and the dashboard. There must always be at least one active super admin.
- **member**: a sales rep. Sees and edits only their own businesses; another member's record answers 404.

All rules are enforced on the server (`lib/rbac.ts` `scope`/`getOwned`, `requireAuth`/`requireRole`). Every create, edit, delete and status change writes one entry to the append-only `activity_logs` through `recordActivity`. Business data is soft-deleted (`deletedAt`). Sessions last 7 days; the cookie is `Secure` in production, so serve it over HTTPS.

## Data (MongoDB)

| Collection | Holds |
| --- | --- |
| `users`, `sessions` | Accounts and hashed session tokens (TTL index on expiry) |
| `businesses` | Handle, name, website, niche, competitors, pipeline `status`, plus `meetingCount` and `nextFollowUpDate` kept in step with the meetings |
| `analysis_outcomes` | Every saved result, versioned: `brand_profile`, `what_works`, `competitor` (per handle), `creator_suggestions`, `report`. A re-run or edit adds a version; the latest shows by default |
| `business_status_history` | Every status change with note and who made it |
| `meeting_notes` | Minutes, attendees, decisions, action items, next follow-up, edit history |
| `creator_requests`, `outreach`, `proposals` | Shortlist with status, outreach records, proposals (a draft proposal is the draft campaign) |
| `activity_logs` | Audit trail: who did what, before/after, IP, user agent |

The pipeline statuses are one list in `lib/pipeline.ts`. `npm run migrate` assigns records without an owner to the super admin.

## Commands

`npm run dev` · `npm run build` · `npm start` · `npm test` (analysis, RBAC and business API tests; needs MongoDB, uses throwaway `sales_rep_pitch_test_*` databases) · `npm run lint` · `npm run seed` · `npm run migrate`

## Layout

- `lib/analyze.ts`: pure analysis (handles, tags, engagement, formats, creator ranking, CSV)
- `lib/instagram.ts`: Business Discovery call, cached per handle for hours (`"use cache"`)
- `lib/report.ts`: puts the analysis together
- `lib/ads.ts`: Ad Library call (find Page by name, then its ads), cached for hours
- `lib/models.ts`, `lib/mongo.ts`: Mongoose models and connection
- `lib/rbac.ts`: actor, `scope`, `getOwned` (404), role checks, `recordActivity`
- `lib/services.ts`: every read and write, used by both the API and the pages
- `lib/api.ts` + `app/api/[...path]/route.ts`: REST API; `lib/session.ts`: session for pages
- `lib/pipeline.ts`: status list, action-item parsing
- `app/businesses/`: list and detail (Overview, Outcomes, Creators, Meetings, Status history, Activity)
- `app/admin/`: dashboard, members, member detail, activity
- `app/actions.ts`: Server Actions (an allow-list over the services)
- `app/api/creators/route.ts`: CSV download
- `scripts/seed.ts`, `scripts/migrate.ts`

## Not done yet

- Checking whether a tagged account is already on Veel
- LLM tagging of post themes (talking points are written by Claude: set ANTHROPIC_API_KEY, then "Write talking points" on a business)
- Website crawl; TikTok and YouTube
- Login rate limiting, self-service password reset, invite emails (the super admin sets a temporary password)
- Brand profile products / look and feel / readiness are entered by hand (Selena's extractor not wired in)
- Meeting minutes are stored as markdown but shown as plain text
