// One JSON call to Claude: system + user, output constrained to a JSON schema (structured outputs).
// Shared by every AI feature. No Next APIs here, so `node --test` can load it; the SDK's fetch is injectable.
import Anthropic from "@anthropic-ai/sdk";
import { HttpError } from "./rbac.ts";

// Sonnet is the sweet spot for these extraction/drafting tasks; override per deploy with ANTHROPIC_MODEL.
export const llmModel = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const BUSY = new Set([429, 500, 503, 529]);

export type LlmOpts = { apiKey?: string; model?: string; fetch?: typeof fetch; retryDelayMs?: number };

export function llmClient(apiKey: string, opt: LlmOpts) {
  // maxRetries: 0 — we do one deterministic retry ourselves (keeps tests predictable).
  return new Anthropic({ apiKey, fetch: opt.fetch, maxRetries: 0 });
}

/** Maps SDK errors to HttpErrors a rep can read. Pass the thrown value straight in. */
export function llmError(e: unknown): HttpError {
  if (e instanceof Anthropic.APIConnectionError) return new HttpError(502, `Couldn't reach Claude: ${e.message}`);
  if (e instanceof Anthropic.APIError) return new HttpError(502, `Claude error ${e.status}: ${e.message}`);
  return new HttpError(502, `Couldn't reach Claude: ${(e as Error).message}`);
}

/** Runs `send` once, retrying a single time if Claude is briefly overloaded. */
export async function withRetry<T>(send: () => Promise<T>, retryDelayMs = 2000): Promise<T> {
  try {
    return await send();
  } catch (e) {
    if (e instanceof Anthropic.APIError && e.status && BUSY.has(e.status)) {
      await new Promise((r) => setTimeout(r, retryDelayMs));
      return send();
    }
    throw e;
  }
}

/** Sends system + user with a JSON-schema output format; returns the model's JSON text and the model used. */
export async function llmJson(
  req: { system: string; user: string; schema: Record<string, unknown>; missingKey: string },
  opt: LlmOpts = {},
) {
  const apiKey = opt.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new HttpError(503, req.missingKey);
  const model = opt.model ?? llmModel();
  const client = llmClient(apiKey, opt);
  let msg: Anthropic.Message;
  try {
    msg = await withRetry(
      () =>
        client.messages.create({
          model,
          max_tokens: 4096,
          system: req.system,
          messages: [{ role: "user", content: req.user }],
          output_config: { effort: "medium", format: { type: "json_schema", schema: req.schema } },
        }),
      opt.retryDelayMs,
    );
  } catch (e) {
    throw llmError(e);
  }
  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return { text, model };
}
