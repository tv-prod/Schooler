import { describe, expect, it } from "vitest";
import { emailDomain, probeBunnyApi, probeBunnyToken, probeResend } from "@/lib/setup/probes";
import { signEmbedToken } from "@/lib/bunny";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Call = { url: string; headers: Record<string, string> };
function fake(handler: (url: string, headers: Record<string, string>) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, headers });
    return handler(url, headers);
  };
  return { f, calls };
}

describe("probeBunnyApi", () => {
  it("reports the library size and a sample video", async () => {
    const { f, calls } = fake(() => json(200, { totalItems: 42, items: [{ guid: "abc" }] }));
    expect(await probeBunnyApi({ libraryId: "123", apiKey: "k" }, f)).toEqual({ ok: true, totalVideos: 42, sampleVideoId: "abc" });
    expect(calls[0].url).toContain("/library/123/videos");
    expect(calls[0].headers.AccessKey).toBe("k");
  });
  it("maps 401 to auth, 404 to not_found, 500 to http and throws to network", async () => {
    expect(await probeBunnyApi({ libraryId: "1", apiKey: "k" }, fake(() => json(401, {})).f)).toMatchObject({ ok: false, reason: "auth" });
    expect(await probeBunnyApi({ libraryId: "1", apiKey: "k" }, fake(() => json(404, {})).f)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await probeBunnyApi({ libraryId: "1", apiKey: "k" }, fake(() => json(500, {})).f)).toMatchObject({ ok: false, reason: "http" });
    expect(await probeBunnyApi({ libraryId: "1", apiKey: "k" }, fake(() => Promise.reject(new Error("x"))).f)).toMatchObject({ ok: false, reason: "network" });
  });
});

describe("probeBunnyToken", () => {
  const cfg = { libraryId: "9", tokenKey: "secret-key", videoId: "vid", referer: "https://courses.example.org" };
  const now = 1_700_000_000_000;
  const goodToken = signEmbedToken("secret-key", "vid", Math.floor(now / 1000) + 300);
  // Bunny with token auth ON: only the correctly signed URL loads
  const tokenAuthOn = (url: string) => new Response("", { status: new URL(url).searchParams.get("token") === goodToken ? 200 : 403 });

  it("ok when the signed URL loads and a wrong token is refused", async () => {
    const { f, calls } = fake(tokenAuthOn);
    expect(await probeBunnyToken(cfg, f, now)).toBe("ok");
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.headers.Referer === "https://courses.example.org/")).toBe(true);
  });
  it("token_auth_off when a wrong token also loads", async () => {
    expect(await probeBunnyToken(cfg, fake(() => new Response("", { status: 200 })).f, now)).toBe("token_auth_off");
  });
  it("bad_key when even our signed URL is refused", async () => {
    expect(await probeBunnyToken(cfg, fake(() => new Response("", { status: 403 })).f, now)).toBe("bad_key");
  });
  it("unknown on anything else", async () => {
    expect(await probeBunnyToken(cfg, fake(() => new Response("", { status: 500 })).f, now)).toBe("unknown");
    expect(await probeBunnyToken(cfg, fake(() => Promise.reject(new Error("x"))).f, now)).toBe("unknown");
  });
  it("never sends the token key itself", async () => {
    const { f, calls } = fake(tokenAuthOn);
    await probeBunnyToken(cfg, f, now);
    expect(calls.some((c) => c.url.includes("secret-key"))).toBe(false);
  });
});

describe("probeResend", () => {
  const cfg = { apiKey: "re_x", fromDomain: "tvprod.co.il" };
  it("verified", async () => {
    const { f, calls } = fake(() => json(200, { data: [{ name: "tvprod.co.il", status: "verified" }] }));
    expect(await probeResend(cfg, f)).toEqual({ state: "verified", domain: "tvprod.co.il" });
    expect(calls[0].headers.Authorization).toBe("Bearer re_x");
  });
  it("pending and missing domains", async () => {
    expect(await probeResend(cfg, fake(() => json(200, { data: [{ name: "tvprod.co.il", status: "pending" }] })).f)).toEqual({ state: "domain_pending", domain: "tvprod.co.il", status: "pending" });
    expect(await probeResend(cfg, fake(() => json(200, { data: [{ name: "other.com", status: "verified" }] })).f)).toEqual({ state: "domain_missing", domain: "tvprod.co.il" });
  });
  it("restricted (sending-only) key vs bad key", async () => {
    expect(await probeResend(cfg, fake(() => json(401, { name: "restricted_api_key" })).f)).toEqual({ state: "restricted_key" });
    expect(await probeResend(cfg, fake(() => json(401, { name: "validation_error" })).f)).toEqual({ state: "bad_key" });
    expect(await probeResend(cfg, fake(() => Promise.reject(new Error("x"))).f)).toEqual({ state: "unknown" });
  });
});

describe("emailDomain", () => {
  it("extracts the sender domain", () => {
    expect(emailDomain("TV Production <courses@tvprod.co.il>")).toBe("tvprod.co.il");
    expect(emailDomain("courses@Mail.Example.org")).toBe("mail.example.org");
    expect(emailDomain("no email here")).toBeNull();
  });
});
