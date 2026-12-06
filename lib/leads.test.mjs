import { test } from "node:test";
import assert from "node:assert/strict";
import { clearLeadCache, extractSocials, fetchSource, listLeads, stripHtml, UGC } from "./leads.ts";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Fake fetch that answers each job board with the given bodies and counts calls per host. */
function boards(bodies) {
  const calls = {};
  const f = async (url, init) => {
    const host = new URL(url).hostname.replace(/^www\./, "");
    calls[host] = (calls[host] ?? 0) + 1;
    if (!(host in bodies)) return json({ error: "nope" }, 500);
    const b = bodies[host];
    return typeof b === "function" ? b(url, init) : json(b);
  };
  return { f, calls };
}

const remotiveBody = {
  "0-legal-notice": "…",
  jobs: [
    { id: 1, url: "https://remotive.com/remote-jobs/1", title: "UGC Video Creator", company_name: "GlowCo", publication_date: "2026-12-02T20:02:27", description: "<p>Make <b>UGC</b> for our serums</p>", salary: "$50/video" },
    { id: 2, url: "https://remotive.com/remote-jobs/2", title: "Backend Engineer", company_name: "Acme", publication_date: "2026-12-03T10:00:00", description: "Go and Postgres", salary: "" },
  ],
};
const remoteokBody = [
  { last_updated: 1764800000, legal: "Link back to Remote OK" },
  { id: "9", position: "Content Lead", company: "PetPals", date: "2026-12-04T08:00:00+00:00", tags: ["marketing"], description: "We need user-generated content from creators", url: "https://remoteok.com/remote-jobs/9", salary_min: 40000, salary_max: 60000 },
  { id: "10", position: "Designer", company: "Pix", date: "2026-12-04T09:00:00+00:00", tags: [], description: "Figma", url: "https://remoteok.com/remote-jobs/10", salary_min: 0, salary_max: 0 },
];
const arbeitnowBody = { data: [{ slug: "ugc-x", company_name: "Brew", title: "Social Media", description: "Some text", tags: ["UGC"], url: "https://www.arbeitnow.com/jobs/ugc-x", created_at: 1764800000 }] };

test("UGC filter matches UGC and user-generated content, not unrelated words", () => {
  assert.ok(UGC.test("Hiring UGC creators"));
  assert.ok(UGC.test("user generated content"));
  assert.ok(UGC.test("User-Generated-Content videos"));
  assert.ok(!UGC.test("bugcatcher"));
  assert.equal(stripHtml("<p>Make&nbsp;<b>UGC</b> &amp; more</p>"), "Make UGC & more");
  assert.equal(stripHtml("&lt;p&gt;About us&lt;/p&gt; &lt;p&gt;We hire&lt;/p&gt;"), "About us We hire");
});

test("each source keeps only UGC posts and maps fields; Remote OK's legal notice is skipped", async () => {
  const { f } = boards({ "remotive.com": remotiveBody, "remoteok.com": remoteokBody, "arbeitnow.com": arbeitnowBody });
  const r = await fetchSource("remotive", { fetch: f });
  assert.equal(r.ok, true);
  assert.deepEqual(r.leads.map((l) => [l.title, l.company, l.pay, l.snippet]), [["UGC Video Creator", "GlowCo", "$50/video", "Make UGC for our serums"]]);
  assert.ok(!("_text" in r.leads[0]));

  const ok = await fetchSource("remoteok", { fetch: f });
  assert.deepEqual(ok.leads.map((l) => [l.id, l.company, l.pay, l.postedAt]), [["9", "PetPals", "$40,000–$60,000", "2026-12-04T08:00:00.000Z"]]);

  const an = await fetchSource("arbeitnow", { fetch: f });
  assert.deepEqual(an.leads.map((l) => [l.id, l.url]), [["ugc-x", "https://www.arbeitnow.com/jobs/ugc-x"]]);
  assert.equal(an.leads[0].postedAt, new Date(1764800000 * 1000).toISOString());
});

test("listLeads merges sources newest first, filters by text, isolates failures and caches for 6 hours", async () => {
  clearLeadCache();
  const { f, calls } = boards({ "remotive.com": remotiveBody, "remoteok.com": remoteokBody }); // arbeitnow fails
  const now = Date.parse("2026-12-04T12:00:00Z");
  const a = await listLeads({}, { fetch: f, env: {}, now });
  assert.deepEqual(a.leads.map((l) => l.company), ["PetPals", "GlowCo"]);
  const bySource = Object.fromEntries(a.sources.map((s) => [s.source, s.ok ? s.count : s.error]));
  assert.deepEqual(bySource, {
    remotive: 1,
    remoteok: 1,
    arbeitnow: "HTTP 500",
    himalayas: "HTTP 500",
  });

  const b = await listLeads({ q: "glow" }, { fetch: f, env: {}, now: now + 60_000 });
  assert.deepEqual(b.leads.map((l) => l.company), ["GlowCo"]);
  assert.equal(calls["remotive.com"], 1, "served from cache");
  assert.equal(calls["arbeitnow.com"], 1, "failed source not retried within 10 minutes");

  await listLeads({ source: "remotive" }, { fetch: f, env: {}, now: now + 7 * 3600_000 });
  assert.equal(calls["remotive.com"], 2, "refetched after 6 hours");
  assert.equal(calls["remoteok.com"], 1, "other sources untouched when filtering by source");
});

test("extractSocials pulls instagram handle, website and socials; skips job-board and apply hosts", () => {
  const t = `Apply at https://boards.greenhouse.io/acme/jobs/1. See our site https://glowco.com and IG https://instagram.com/glow.co/ and https://www.tiktok.com/@glowco. Posted on https://remoteok.com/x`;
  const r = extractSocials(t);
  assert.equal(r.instagram, "glow.co");
  assert.equal(r.website, "https://glowco.com");
  assert.deepEqual(r.socials.map((s) => s.platform).sort(), ["instagram", "tiktok"]);
});

test("extractSocials returns no fields when the text has only board/apply links", () => {
  assert.deepEqual(extractSocials("Apply https://remoteok.com/l/123 or https://lever.co/acme"), {});
});
