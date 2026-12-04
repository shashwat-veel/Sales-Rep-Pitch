# Sales Prospector

Internal tool for the sales team. Enter a business's Instagram handle and up to 3 competitors to see:

- followers, average interactions, engagement rate and posting rate per account
- which formats (Reel, Carousel, Image, Video) beat each account's own average
- posts with above-normal engagement (more than 1.5× the account average, the same rule as Cerberus `CreatorAnalysis`)
- hashtags competitors use that the business doesn't
- accounts the business and competitors tag in captions, with followers, engagement and shared hashtags
- a **creator request list CSV** whose columns match Cerberus `CreateSoftUserDTO`, so the data team can upload it through the existing soft-user import

## Setup

```bash
cp .env.example .env.local   # fill in both values
npm install
npm run dev                  # http://localhost:3000
```

| Variable | What |
| --- | --- |
| `IG_USER_ID` | ID of the Instagram **business** account that makes the calls (the one Cerberus uses for Business Discovery works) |
| `IG_ACCESS_TOKEN` | Long-lived token for that account with `instagram_basic` and `pages_read_engagement` |

Uses the Instagram Graph API **Business Discovery** endpoint (v24.0), so it can only read **business and creator** accounts. Personal or private accounts show as "not found".

## Commands

`npm run dev` · `npm run build` · `npm start` · `npm test` (analysis logic) · `npm run lint`

## Layout

- `lib/analyze.ts`: pure analysis (handles, tags, engagement, formats, creator ranking, CSV)
- `lib/instagram.ts`: Business Discovery call, cached per handle for hours (`"use cache"`)
- `lib/report.ts`: puts the analysis together for the page and the CSV
- `app/page.tsx`: the report UI (Server Components, streamed with Suspense)
- `app/api/creators/route.ts`: CSV download

## Not done yet

- Checking whether a tagged account is already on Veel
- LLM tagging of post themes and the written pitch summary
- Website crawl; TikTok and YouTube
- Login (run it on the internal network only until auth is added)
