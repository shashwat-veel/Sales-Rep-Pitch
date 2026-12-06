// AI-drafted outreach/pitch script for a business, from its saved analysis + brand toolkit.
// Grounds on the same facts as the talking points and follows the same wording rules (no money claims).
// No Next APIs here, so `node --test` can load it; the model call's fetch is injectable.
import { llmJson, type LlmOpts } from "./llm.ts";
import type { pitchFacts } from "./pitch.ts";
import { HttpError } from "./rbac.ts";

export type ScriptKit = { niche?: string; products?: string; audience?: string; tone?: string };

const SCHEMA = {
  type: "object",
  properties: { script: { type: "string" } },
  required: ["script"],
  additionalProperties: false,
};

const RULES = `You write a short outreach/pitch script a Veel sales rep will say or send to a business, proposing a creator (user-generated content) campaign.
You get JSON: the business's Instagram analytics, competitors, the creators they tag, and an optional brand toolkit (niche, products, tone).
Rules:
- Use only the facts in the JSON. Quote its numbers ("timesUsual" means engagement vs. that account's own average). Never invent numbers, products or creators.
- Public likes and comments only. Never claim reach, saves, sales, revenue, ROI or profit, and never say anything "made money". Say "above-normal engagement" or "N× their usual".
- Don't promise any creator is available, interested or paid. Tagged accounts may be other brands.
- Warm, plain language, concise (under ~250 words total). Reference the brand's niche/tone when provided.
Return one field, "script": the full script as plain text with short labelled sections, each on its own line:
Opening: (one friendly line on why you're reaching out)
What's working: (1-2 lines with a number from the data)
Opportunity: (one line on a gap vs. competitors, or a format that works)
Creator plan: (one line on the kind of creator content to run, referencing the tagged creators/formats)
Next step: (one line asking for a short call)`;

// Wording the sales rules forbid (CLAUDE.md): reject the draft rather than save it.
const BANNED = /made money|revenue|\bROI\b|profit/i;

export function parseScript(text: string): string {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(502, "Claude returned something that isn't JSON. Try again.");
  }
  const script = typeof raw.script === "string" ? raw.script.trim() : "";
  if (!script) throw new HttpError(502, "Claude's draft was empty. Try again.");
  if (BANNED.test(script)) throw new HttpError(502, "Claude's draft made claims about money or sales, which we can't back up. Try again.");
  return script;
}

// Rewrite the rep's OWN script, weaving the findings in — keep their structure and voice.
const ENHANCE_RULES = `You revise a Veel sales rep's EXISTING pitch script, weaving in findings from the business's Instagram analysis.
You get JSON: the rep's existing script (as "existingScript"), the business's Instagram analytics, competitors, the creators they tag, and an optional brand toolkit.
Rules:
- Keep the rep's own structure, voice and intent. Don't replace it with a new script — edit it: insert the real findings where they fit, make its claims specific with the data's numbers, and tighten wording. Keep roughly the same length and section shape.
- Use only the facts in the JSON. Quote its numbers ("timesUsual" means engagement vs. that account's own average). Never invent numbers, products or creators.
- Public likes and comments only. Never claim reach, saves, sales, revenue, ROI or profit, and never say anything "made money". Say "above-normal engagement" or "N× their usual".
- Don't promise any creator is available, interested or paid. Tagged accounts may be other brands.
Return one field, "script": the full revised script as plain text, in the same shape as the rep's.`;

/** Rewrites the rep's pasted script with the analysis findings woven in (keeps their voice). */
export async function enhanceScript(facts: ReturnType<typeof pitchFacts>, kit: ScriptKit | null, existingScript: unknown, opt: LlmOpts = {}) {
  if (!facts.business) throw new HttpError(400, "The business's own Instagram account wasn't found in this run, so there's nothing to pitch from.");
  const base = (typeof existingScript === "string" ? existingScript : "").trim();
  if (!base) throw new HttpError(400, "Paste your existing pitch script first.");
  const { text, model } = await llmJson(
    {
      system: ENHANCE_RULES,
      user: JSON.stringify({ existingScript: base.slice(0, 8000), ...facts, brandToolkit: kit ?? undefined }),
      schema: SCHEMA,
      missingKey: "The AI script needs ANTHROPIC_API_KEY in .env.local.",
    },
    opt,
  );
  return { script: parseScript(text), model };
}

export async function generateProposalScript(facts: ReturnType<typeof pitchFacts>, kit: ScriptKit | null, opt: LlmOpts = {}) {
  if (!facts.business) throw new HttpError(400, "The business's own Instagram account wasn't found in this run, so there's nothing to pitch from.");
  const { text, model } = await llmJson(
    {
      system: RULES,
      user: JSON.stringify({ ...facts, brandToolkit: kit ?? undefined }),
      schema: SCHEMA,
      missingKey: "The AI script needs ANTHROPIC_API_KEY in .env.local.",
    },
    opt,
  );
  return { script: parseScript(text), model };
}
