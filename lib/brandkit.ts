// Brand toolkit + niche extracted by Claude from the business's OWN website (AI-in-app, no Selena dependency).
// Crawling the business's own site (the URL they gave us) is allowed; this never touches third-party platforms.
// No Next APIs here, so `node --test` can load it; the network calls take an injectable fetch.
import { llmJson, type LlmOpts } from "./llm.ts";
import { HttpError } from "./rbac.ts";

export type BrandColor = { hex: string; role: string };
export type BrandKit = {
  niche: string;
  keywords: string[];
  products: string;
  audience: string;
  tone: string;
  colors: BrandColor[];
  fonts: string[];
  logoUrl: string;
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const SCHEMA = {
  type: "object",
  properties: {
    niche: { type: "string" },
    keywords: { type: "array", items: { type: "string" } },
    products: { type: "string" },
    audience: { type: "string" },
    tone: { type: "string" },
    colors: {
      type: "array",
      items: {
        type: "object",
        properties: { hex: { type: "string" }, role: { type: "string" } },
        required: ["hex", "role"],
        additionalProperties: false,
      },
    },
    fonts: { type: "array", items: { type: "string" } },
    logoUrl: { type: "string" },
  },
  required: ["niche", "keywords", "products", "audience", "tone", "colors", "fonts", "logoUrl"],
  additionalProperties: false,
};

const RULES = `You extract a brand toolkit from a business's own website HTML, for a sales rep preparing a creator-marketing pitch.
Use only what the HTML shows. Don't invent facts. If something isn't present, use "" (or [] for lists).
Return:
- niche: the niche/industry in 2-5 words (e.g. "sustainable skincare", "specialty coffee roaster").
- keywords: up to 8 short topic/niche keywords useful for finding relevant creators (no # or @, lowercase).
- products: one short sentence on what they sell.
- audience: one short sentence on who they sell to if the site suggests it, else "".
- tone: 3-6 words for the brand voice (e.g. "playful, bold, youthful").
- colors: the brand's colours as hex (#rrggbb), each with a role ("primary","secondary","accent","background","text"). Prefer CSS variables, the theme-color meta tag and prominent brand colours over generic greys. Up to 6.
- fonts: brand font-family names found in the HTML/CSS (up to 4).
- logoUrl: an absolute URL to the logo or og:image if present, else "".`;

const asObj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function parseBrandKit(text: string): BrandKit {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(502, "Claude returned something that isn't JSON. Try again.");
  }
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const kit: BrandKit = {
    niche: str(raw.niche),
    keywords: arr(raw.keywords)
      .map((k) => str(k).replace(/^[#@]/, "").toLowerCase())
      .filter(Boolean)
      .slice(0, 8),
    products: str(raw.products),
    audience: str(raw.audience),
    tone: str(raw.tone),
    colors: arr(raw.colors)
      .map((c) => ({ hex: str(asObj(c).hex), role: str(asObj(c).role) || "brand" }))
      .filter((c) => HEX.test(c.hex))
      .slice(0, 6),
    fonts: arr(raw.fonts).map(str).filter(Boolean).slice(0, 4),
    logoUrl: /^https?:\/\//i.test(str(raw.logoUrl)) ? str(raw.logoUrl) : "",
  };
  if (!kit.niche && kit.keywords.length === 0 && kit.colors.length === 0) {
    throw new HttpError(502, "Couldn't read a brand toolkit from that page. Try a different URL.");
  }
  return kit;
}

/** Fetches the business's own site and extracts its brand toolkit + niche with Claude. */
export async function extractBrandKit(url: string, opt: LlmOpts = {}) {
  const apiKey = opt.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new HttpError(503, "Brand toolkit needs ANTHROPIC_API_KEY in .env.local.");
  const target = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const f = opt.fetch ?? fetch;

  let html = "";
  try {
    const page = await f(target, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; VeelProspector/1.0)" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!page.ok) throw new Error(`site returned HTTP ${page.status}`);
    html = await page.text();
  } catch (e) {
    throw new HttpError(502, `Couldn't fetch ${target}: ${(e as Error).message}`);
  }
  // Keep <head> (meta/theme-color/fonts) plus the page start; cap size so the prompt stays small.
  const head = html.match(/<head[\s\S]*?<\/head>/i)?.[0] ?? "";
  const snippet = `${head}\n${html}`.slice(0, 60_000);

  const { text, model } = await llmJson(
    { system: RULES, user: `URL: ${target}\n\nHTML:\n${snippet}`, schema: SCHEMA, missingKey: "Brand toolkit needs ANTHROPIC_API_KEY in .env.local." },
    { ...opt, apiKey },
  );
  return { ...parseBrandKit(text), model, sourceUrl: target };
}
