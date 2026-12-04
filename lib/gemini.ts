// One JSON call to Gemini (REST, no SDK). No Next APIs here, so `node --test` can load it; fetch is injectable.
// shortcut: pitch.ts, brandkit.ts and proposal.ts still carry their own copy of this call; move them here when next touched.
import { HttpError } from "./rbac.ts";

export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
const BUSY = new Set([429, 500, 503]);

export type GeminiOpts = { apiKey?: string; model?: string; fetch?: typeof fetch; retryDelayMs?: number };

/** Sends `system` + `user` with a response schema; returns the model's JSON text and the model used. */
export async function geminiJson(
  req: { system: string; user: string; schema: object; temperature?: number; missingKey: string },
  opt: GeminiOpts = {},
) {
  const apiKey = opt.apiKey ?? process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(503, req.missingKey);
  const model = opt.model ?? geminiModel();
  const call = () =>
    (opt.fetch ?? fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: "user", parts: [{ text: req.user }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: req.schema, temperature: req.temperature ?? 0.3 },
      }),
      signal: AbortSignal.timeout(60_000),
    });
  let res: Response;
  try {
    res = await call();
    // Gemini is often briefly overloaded: one retry, then show its message.
    if (BUSY.has(res.status)) {
      await new Promise((r) => setTimeout(r, opt.retryDelayMs ?? 2000));
      res = await call();
    }
  } catch (e) {
    throw new HttpError(502, `Couldn't reach Gemini: ${(e as Error).message}`);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Gemini error ${res.status}: ${body?.error?.message ?? res.statusText}`);
  const text = (body?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  return { text, model };
}
