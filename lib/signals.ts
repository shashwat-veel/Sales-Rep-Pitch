// Company signals for a pitch: recent funding, launches, news and "what's trending", via Gemini + Google Search grounding.
// Grounding returns prose + source citations (not JSON), so this has its own call rather than using geminiJson.
// Needs a Gemini model that supports the google_search tool and enough quota. No Next APIs; fetch is injectable.
import { geminiModel, type GeminiOpts } from "./gemini.ts";
import { HttpError } from "./rbac.ts";

export type CompanySignals = { summary: string; sources: { title: string; url: string }[]; model: string };

const BUSY = new Set([429, 500, 503]);

const prompt = (name: string, website?: string, niche?: string) =>
  `Research the company "${name}"${website ? ` (${website})` : ""}${niche ? `, a ${niche} business` : ""} for a sales rep preparing to pitch them creator marketing.
Using web search, give a short briefing of what would help the pitch and its timing:
- recent funding or investment
- new product launches or announcements
- recent news, partnerships, expansion, hiring, or what's trending about them
Return 4-6 short bullet points, most recent/relevant first. Only include things you actually find in search; if little is found, say so plainly. Be factual — never invent funding, dates or events.`;

export async function fetchCompanySignals(
  biz: { name?: string; brand: string; website?: string; niche?: string },
  opt: GeminiOpts = {},
): Promise<CompanySignals> {
  const apiKey = opt.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(503, "Company signals need GEMINI_API_KEY in .env.local.");
  const name = biz.name || biz.brand;
  const model = opt.model ?? geminiModel();
  const f = opt.fetch ?? fetch;
  const call = () =>
    f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        tools: [{ google_search: {} }],
        contents: [{ role: "user", parts: [{ text: prompt(name, biz.website, biz.niche) }] }],
        generationConfig: { temperature: 0.3 },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  let res: Response;
  try {
    res = await call();
    if (BUSY.has(res.status)) {
      await new Promise((r) => setTimeout(r, opt.retryDelayMs ?? 2000));
      res = await call();
    }
  } catch (e) {
    throw new HttpError(502, `Couldn't reach Gemini: ${(e as Error).message}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Gemini error ${res.status}: ${body?.error?.message ?? res.statusText}`);
  const cand = body?.candidates?.[0];
  const summary = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
  if (!summary) throw new HttpError(502, "No signals came back. Try again.");
  const chunks: { web?: { uri?: string; title?: string } }[] = cand?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources = chunks
    .map((c) => ({ title: c.web?.title || c.web?.uri || "", url: c.web?.uri || "" }))
    .filter((s) => s.url && !seen.has(s.url) && seen.add(s.url))
    .slice(0, 8);
  return { summary, sources, model };
}
