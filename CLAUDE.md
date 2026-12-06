@AGENTS.md

# CLAUDE.md: Sales Prospector

Internal tool for Veel's sales team. After sales decides to pursue a business, they enter its Instagram handle and up to
3 competitors. The tool shows what content works for them and their competitors, finds the creators they tag, and
exports a creator request list the data team imports into Veel before the proposal is sent.

## Why this exists (decided Dec 2026)

- Veel compared two ideas: **Creative DNA** (explain why campaign videos performed) and this **sales prospecting tool**.
  With few businesses and few campaigns today, the sales tool goes first: it doesn't need Veel's campaign volume and it
  targets acquisition. Creative DNA waits until there are a few dozen posted campaign videos per niche.
- Plan: (1) lightweight tool tested on ~10 real pitches, measuring replies, meetings and wins vs. the usual way;
  (2) if it helps, a free public "competitor audit" for inbound leads; (3) a fuller internal tool; (4) Creative DNA.
- The post classifier (format/theme/product/collab tagging) is meant to be shared with Creative DNA later; keep it
  reusable when added.
- Comparison doc for leadership (plain language): https://claude.ai/artifact/6g4nGoi9GMQ9LkZMc2BTkX
- Technical build map: https://claude.ai/artifact/1FKFzsXohxH4avVz7AxdTD

## Scope rules

- **Instagram only for now.** It uses the Graph API Business Discovery endpoint (v24.0), the same call as Cerberus
  `Adapter/SocialMedia/Instagram/Extension/InstagramFieldExtensions.cs`. It can read business/creator accounts only,
  and it returns likes, comments, captions, timestamps and formats. It does **not** return reach, saves, sales or the
  "Paid partnership" label.
- **Ads** come from the Meta Ad Library API (`/ads_archive`, `lib/ads.ts`). Ads that aren't political are only returned if shown in
  the EU (DSA). It looks up Facebook Page IDs, so the Page is matched by name to the IG handle/display name. Never request
  or render `ad_snapshot_url`: it embeds the access token. Link to `facebook.com/ads/library/?id=<ad id>` instead.
- **No scraping.** Use official APIs or a licensed data vendor only. TikTok needs a vendor (no official API for other accounts).
- The IG hashtag API returns no author username, so creator discovery uses **caption @mentions** (the "mention graph"),
  not hashtag search.
- Wording: "above-normal engagement", never "this campaign made money". Creator outreach asks about interest and
  availability only, and never promises pay before the business signs.
- "Above normal" = more than 1.5× the account's average likes + comments (mirrors Cerberus
  `Core/Domains/CreatorAnalysis.Calculator.cs` `CalculateViralPostCount`).

## Creator request list → Veel

The CSV columns match Cerberus `src/Commons/Contracts/CreateSoftUserDTO.cs` (`[Name(...)]` attributes), so the data team
uploads it through the existing soft-user import: Apollo `UploadSoftUserCSVFacade` → `SoftUserCSVUploaded` →
sanitisation → `BatchedSoftUserIngestionConsumer` → soft creator in Cerberus (`SoftUserDetail`). Format rules found in
Cerberus:
- list columns are separated with `;` (`CsvHelperTypeCollectionConverterUtils`)
- `engagement_rate` is a **percent** (Cerberus rounds it to an int)
- `priority` is a `CreatorPriority` name: Lowest, Low, Medium, High, Highest

## Related Veel services (sibling repos in ../)

| Repo | Useful here |
| --- | --- |
| `../cerberus` (.NET) | Identity, soft creators (`SoftUserDetail`: `SocialHandle`, `MostUsedHashtags`, `MostUsedMentions`), IG/YouTube handle analysis (`GetCreatorAnalysisFacade`), placeholder creators from IG handles (`CreateTemporaryUsersByThirdPartySubjectsFacade`) |
| `../Selena` (Python, OpenAI) | Website crawl (`business_url_insights_extractor_service.py`), brand toolkit, UGC readiness score, creator search/recommendation, content-angle and campaign prompts |
| `../zeus` (.NET) | Campaigns, `BusinessCreatorCollaboration` (who worked with whom on Veel), IG DMs (`ThirdPartyDirectMessage`) |
| `../apollo` (.NET) | Media, per-post insights, soft-user CSV upload |
| `../hermes` (.NET) | Email journeys, suppression/unsubscribe (use for creator outreach) |

Shared dev/qa databases are VPN-only and **read-only** for this kind of work.

## Next steps (not built)

1. "Already on Veel?" check for each tagged handle. Match against Cerberus soft creators / third-party profiles by
   platform + handle; decide between a read-only query and a new Cerberus endpoint.
2. ~~LLM post classifier~~ — built (`lib/classifier.ts`). All AI features now run on Claude via the Anthropic SDK through
   the shared `lib/llm.ts` helper (structured outputs); set `ANTHROPIC_API_KEY`, optionally `ANTHROPIC_MODEL`
   (default `claude-sonnet-5-5`). Selena still uses OpenAI; this tool standardised on Claude.
3. ~~Website crawl for products/niche~~ — built (`lib/brandkit.ts`) in-app rather than reusing Selena's extractor.
4. Outreach status per creator (requested → with data team → imported → contacted → interested → confirmed).
5. Before it leaves the internal network: login rate limiting, password reset, HTTPS.
6. Upwork leads: `lib/leads.ts` has the Upwork GraphQL query, but its field names are unverified (Upwork's docs returned 403).
   Get an Upwork API key, check the query in their API explorer, then set `UPWORK_ACCESS_TOKEN`.

## Lead sources (/leads) and competitor discovery

- `/leads` lists businesses posting jobs for UGC creators: Remotive, Remote OK and Arbeitnow (public JSON APIs) and Upwork
  (official GraphQL, needs a token). Remotive and Remote OK require visible attribution links (kept in the page footer);
  Remotive asks for at most ~4 calls a day, so results are cached 6 hours per server (`lib/leads.ts`).
- Competitor discovery (`lib/competitors.ts`): Claude proposes accounts from the niche, each is checked with Business
  Discovery, ideas are saved as `competitor_suggestions` versions, and nothing changes until the rep saves their picks.

## Conventions

- Next.js 16 with Cache Components: read `node_modules/next/dist/docs/` before using an API (see AGENTS.md).
- Keep analysis in `lib/analyze.ts` pure and import-free so `npm test` (`node --test`) can load it directly; add a
  test there for any new logic.
- Server Components by default; add client components only for real interactivity.
- Data lives in MongoDB (Mongoose, `lib/models.ts`). Files under `lib/` that tests load use relative `.ts` imports and no
  Next APIs, so `node --test` can run them; Next-only code goes in `lib/session.ts`, `app/` or Route Handlers.
- RBAC: `super_admin` and `member`. Every read goes through `scope(actor)` / `getOwned` in `lib/rbac.ts` (members get
  404 for others' records); every write is a service in `lib/services.ts` that calls `recordActivity` exactly once.
  New UI writes go through the `OPS` allow-list in `app/actions.ts`; new API endpoints through `ROUTES` in `lib/api.ts`.
  `proxy.ts` is only an optimistic redirect. Add a test in `lib/*.test.mjs` for any new endpoint (404 for other
  members, one activity entry).
- Saved outcomes are versioned in `analysis_outcomes`; never overwrite one, add a version.
