// Company signals for a pitch: recent funding, launches, news and "what's trending", via Claude + web search.
// Web search returns prose + the pages it read, so this has its own call rather than using llmJson.
// No Next APIs here; the SDK's fetch is injectable via LlmOpts.
import type Anthropic from "@anthropic-ai/sdk";
import { llmClient, llmError, llmModel, withRetry, type LlmOpts } from "./llm.ts";
import { HttpError } from "./rbac.ts";

export type CompanySignals = { summary: string; sources: { title: string; url: string }[]; model: string };

const prompt = (name: string, website?: string, niche?: string) =>
  `Research the company "${name}"${website ? ` (${website})` : ""}${niche ? `, a ${niche} business` : ""} for a sales rep preparing to pitch them creator marketing.
Using web search, give a short briefing of what would help the pitch and its timing:
- recent funding or investment
- new product launches or announcements
- recent news, partnerships, expansion, hiring, or what's trending about them
Return 4-6 short bullet points, most recent/relevant first. Only include things you actually find in search; if little is found, say so plainly. Be factual — never invent funding, dates or events.`;

export async function fetchCompanySignals(
  biz: { name?: string; brand: string; website?: string; niche?: string },
  opt: LlmOpts = {},
): Promise<CompanySignals> {
  const apiKey = opt.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new HttpError(503, "Company signals need ANTHROPIC_API_KEY in .env.local.");
  const name = biz.name || biz.brand;
  const model = opt.model ?? llmModel();
  const client = llmClient(apiKey, opt);
  let msg: Anthropic.Message;
  try {
    msg = await withRetry(
      () =>
        client.messages.create({
          model,
          max_tokens: 2048,
          messages: [{ role: "user", content: prompt(name, biz.website, biz.niche) }],
          tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 5 }],
        }),
      opt.retryDelayMs,
    );
  } catch (e) {
    throw llmError(e);
  }
  const summary = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (!summary) throw new HttpError(502, "No signals came back. Try again.");

  // Pages Claude actually read, from the web_search_tool_result blocks (error results carry an object, not a list).
  const seen = new Set<string>();
  const sources: { title: string; url: string }[] = [];
  for (const b of msg.content) {
    if (b.type !== "web_search_tool_result" || !Array.isArray(b.content)) continue;
    for (const r of b.content as { url?: string; title?: string }[]) {
      const url = r.url ?? "";
      if (url && !seen.has(url)) {
        seen.add(url);
        sources.push({ title: r.title || url, url });
      }
    }
  }
  return { summary, sources: sources.slice(0, 8), model };
}
