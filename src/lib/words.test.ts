import { describe, expect, it } from "vitest";
import { choicesFor, WORDS } from "./words";

describe("word data", () => {
  it("is complete and has no repeats", () => {
    expect(WORDS).toHaveLength(300);
    expect(new Set(WORDS.map((w) => w.id)).size).toBe(300);
    for (const w of WORDS) {
      expect(w.example, w.id).toContain(w.target);
      for (const k of ["word", "speak", "pos", "ipa", "level", "meaning", "example", "exampleEn"] as const) expect(w[k], w.id).toBeTruthy();
    }
  });
  it("always offers four different meanings, one of them right", () => {
    for (const w of WORDS) {
      const c = choicesFor(w);
      expect(c, w.id).toHaveLength(4);
      expect(new Set(c.map((x) => x.meaning)).size, w.id).toBe(4);
      expect(c, w.id).toContain(w);
    }
  });
});
