import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { generateTempPassword, safeEqual, verifyHmacSignature } from "@/lib/crypto";
import { safeNext } from "@/lib/safe-next";

describe("webhook auth helpers", () => {
  it("safeEqual", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
  it("verifies X-Signature HMAC (with or without sha256= prefix)", () => {
    const body = '{"email":"a@b.co"}';
    const sig = createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(verifyHmacSignature("s3cret", body, sig)).toBe(true);
    expect(verifyHmacSignature("s3cret", body, `sha256=${sig.toUpperCase()}`)).toBe(true);
    expect(verifyHmacSignature("s3cret", body + " ", sig)).toBe(false);
    expect(verifyHmacSignature("", body, sig)).toBe(false);
    expect(verifyHmacSignature("s3cret", body, null)).toBe(false);
  });
  it("temp passwords are 4 groups of unambiguous characters", () => {
    const p = generateTempPassword();
    expect(p).toMatch(/^[A-HJ-NP-Za-km-z2-9]{4}(-[A-HJ-NP-Za-km-z2-9]{4}){3}$/);
    expect(generateTempPassword()).not.toBe(p);
  });
});

describe("post-login redirect", () => {
  it.each([
    ["/learn/x", "/learn/x"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["https://evil.com", "/"],
    ["/api/admin", "/"],
    ["/auth/magic", "/"],
    [null, "/"],
  ])("safeNext(%s) → %s", (input, out) => {
    expect(safeNext(input as string | null)).toBe(out);
  });
});
