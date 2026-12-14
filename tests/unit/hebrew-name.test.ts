import { describe, expect, it, vi } from "vitest";
import { HEBREW_NAMES, firstToken, hebrewFirstName, transliterateToHebrew, validHebrewName } from "@/lib/hebrew-name";

const noLlm = { llm: null } as const;

describe("hebrewFirstName – Hebrew passthrough", () => {
  it("returns a Hebrew first name unchanged and never calls the LLM", async () => {
    const llm = vi.fn(async () => "x");
    expect(await hebrewFirstName("דנה כהן", { llm })).toBe("דנה");
    expect(await hebrewFirstName("  מירי  ", { llm })).toBe("מירי");
    expect(await hebrewFirstName("בת-אל לוי", { llm })).toBe("בת-אל");
    expect(await hebrewFirstName("נועה Cohen", { llm })).toBe("נועה");
    expect(llm).not.toHaveBeenCalled();
  });

  it("empty / missing names give an empty string", async () => {
    expect(await hebrewFirstName("", noLlm)).toBe("");
    expect(await hebrewFirstName("   ", noLlm)).toBe("");
    expect(await hebrewFirstName(undefined, noLlm)).toBe("");
    expect(await hebrewFirstName(null, noLlm)).toBe("");
  });
});

describe("hebrewFirstName – dictionary", () => {
  it.each([
    ["Gal Oren", "גל"],
    ["miri levi", "מירי"],
    ["NOA", "נועה"],
    ["Yossi Cohen", "יוסי"],
    ["Avi", "אבי"],
    ["tal", "טל"],
    ["Shira Ben-David", "שירה"],
    ["Itai", "איתי"],
    ["Itay", "איתי"],
    ["Michal", "מיכל"],
    ["Bat-El Levi", "בת-אל"],
    ["Ze'ev Katz", "זאב"],
  ])("%s → %s (case-insensitive, first token only)", async (full, he) => {
    const llm = vi.fn(async () => "שגוי");
    expect(await hebrewFirstName(full, { llm })).toBe(he);
    expect(llm).not.toHaveBeenCalled();
  });

  it("has 200+ entries, all valid Hebrew", () => {
    const entries = Object.entries(HEBREW_NAMES);
    expect(entries.length).toBeGreaterThanOrEqual(200);
    for (const [k, v] of entries) {
      expect(k).toBe(k.toLowerCase());
      expect(validHebrewName(v), `${k} → ${v}`).toBe(v);
    }
  });
});

describe("hebrewFirstName – LLM and fallbacks", () => {
  it("uses a valid LLM answer for names not in the dictionary", async () => {
    const llm = vi.fn(async () => " צור׳יאל \n");
    expect(await hebrewFirstName("Zurielx Mizrahi", { llm })).toBe("צור׳יאל");
    expect(llm).toHaveBeenCalledWith("Zurielx", expect.any(AbortSignal));
  });

  it("normalizes an ASCII apostrophe in the LLM answer to a geresh", async () => {
    expect(await hebrewFirstName("Jonnyq", { llm: async () => "ג'וני" })).toBe("ג׳וני");
  });

  it("an invalid, failing or slow LLM falls back to rule-based transliteration", async () => {
    expect(await hebrewFirstName("Rinaq", { llm: async () => "The name is Rina" })).toBe(transliterateToHebrew("Rinaq"));
    expect(await hebrewFirstName("Rinaw", { llm: async () => { throw new Error("401"); } })).toBe(transliterateToHebrew("Rinaw"));
    const slow = (_: string, signal: AbortSignal) => new Promise<string>((res) => { const t = setTimeout(() => res("רינה"), 1000); signal.addEventListener("abort", () => clearTimeout(t)); });
    expect(await hebrewFirstName("Rinaz", { llm: slow, timeoutMs: 20 })).toBe(transliterateToHebrew("Rinaz"));
  });

  it("without an LLM, unknown Latin names are transliterated by rules", async () => {
    expect(await hebrewFirstName("Kinneret", noLlm)).toMatch(/^[א-ת]+$/);
    expect(await hebrewFirstName("Zur", noLlm)).toBe("זור");
    expect(await hebrewFirstName("Lavan", noLlm)).toBe("לבן");
  });

  it("returns the original first name when nothing gives valid Hebrew", async () => {
    expect(await hebrewFirstName("Анна Иванова", noLlm)).toBe("Анна");
    expect(await hebrewFirstName("X Æ", noLlm)).toBe(transliterateToHebrew("X") ?? "X");
  });
});

describe("helpers", () => {
  it("firstToken strips surrounding punctuation", () => {
    expect(firstToken('  "Gal" Oren ')).toBe("Gal");
    expect(firstToken("Gal, Oren")).toBe("Gal");
  });
  it("validHebrewName accepts 1–20 Hebrew letters, ׳ and -", () => {
    expect(validHebrewName("גל")).toBe("גל");
    expect(validHebrewName("בת-אל")).toBe("בת-אל");
    expect(validHebrewName("Gal")).toBeNull();
    expect(validHebrewName("גל אורן")).toBeNull();
    expect(validHebrewName("א".repeat(21))).toBeNull();
    expect(validHebrewName("")).toBeNull();
    expect(validHebrewName("-")).toBeNull();
  });
});
