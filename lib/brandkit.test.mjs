import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBrandKit } from "./brandkit.ts";

test("parseBrandKit cleans keywords, keeps only valid hex colours, caps lists", () => {
  const k = parseBrandKit(JSON.stringify({
    niche: " Specialty Coffee ",
    keywords: ["#Coffee", "@Roasters", "espresso", ""],
    products: "Single-origin beans",
    audience: "",
    tone: "warm, artisanal",
    colors: [{ hex: "#1A2B3C", role: "primary" }, { hex: "not-a-color", role: "x" }, { hex: "#fff" }],
    fonts: ["Inter", "Playfair", "A", "B", "C"],
    logoUrl: "https://x.com/logo.png",
  }));
  assert.equal(k.niche, "Specialty Coffee");
  assert.deepEqual(k.keywords, ["coffee", "roasters", "espresso"]);
  assert.deepEqual(k.colors.map((c) => c.hex), ["#1A2B3C", "#fff"]);
  assert.equal(k.colors[1].role, "brand"); // defaulted when missing
  assert.equal(k.fonts.length, 4);
  assert.equal(k.logoUrl, "https://x.com/logo.png");
});

test("parseBrandKit drops a non-http logo and rejects an empty kit", () => {
  const k = parseBrandKit(JSON.stringify({ niche: "x", keywords: [], products: "", audience: "", tone: "", colors: [], fonts: [], logoUrl: "javascript:alert(1)" }));
  assert.equal(k.logoUrl, "");
  assert.throws(() => parseBrandKit(JSON.stringify({ niche: "", keywords: [], colors: [] })), /Couldn't read a brand toolkit/);
});
