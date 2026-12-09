import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSignedEmbedUrl, EMBED_TTL_SECONDS, signEmbedToken, signedEmbedUrl, tusSignature } from "@/lib/bunny";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("Bunny embed token signing", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("token = SHA256_HEX(key + videoId + expires)", () => {
    expect(signEmbedToken("key-123", "vid-abc", 1700000000)).toBe(sha("key-123vid-abc1700000000"));
  });

  it("changes when any input changes (a URL for one video cannot play another)", () => {
    const base = signEmbedToken("k", "v1", 100);
    expect(signEmbedToken("k", "v2", 100)).not.toBe(base);
    expect(signEmbedToken("k", "v1", 101)).not.toBe(base);
    expect(signEmbedToken("k2", "v1", 100)).not.toBe(base);
  });

  it("builds a player URL with token + expires", () => {
    const u = new URL(buildSignedEmbedUrl({ libraryId: "42", tokenKey: "k", videoId: "v", expires: 500, params: { autoplay: "false" } }));
    expect(u.origin + u.pathname).toBe("https://player.mediadelivery.net/embed/42/v");
    expect(u.searchParams.get("token")).toBe(sha("kv500"));
    expect(u.searchParams.get("expires")).toBe("500");
    expect(u.searchParams.get("autoplay")).toBe("false");
  });

  it("expires 2–4h from now by default, so a copied URL stops working (Bunny returns 403 after expiry)", () => {
    vi.stubEnv("BUNNY_STREAM_LIBRARY_ID", "42");
    vi.stubEnv("BUNNY_STREAM_TOKEN_AUTH_KEY", "k");
    const now = Date.UTC(2026, 0, 1);
    const { url, expires } = signedEmbedUrl("v", undefined, now);
    expect(EMBED_TTL_SECONDS).toBeGreaterThanOrEqual(2 * 3600);
    expect(EMBED_TTL_SECONDS).toBeLessThanOrEqual(4 * 3600);
    expect(expires).toBe(now / 1000 + EMBED_TTL_SECONDS);
    expect(new URL(url).searchParams.get("token")).toBe(sha(`kv${expires}`));
  });

  it("TUS signature = SHA256_HEX(library + apiKey + expiration + videoId)", () => {
    expect(tusSignature("42", "api", 99, "v")).toBe(sha("42api99v"));
  });
});
