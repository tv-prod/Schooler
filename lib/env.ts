import "server-only";
/** Small typed accessors for env vars. Secrets are never exposed to the client. */
export const env = {
  appUrl: () => (process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(/\/$/, ""),
  isProd: () => process.env.NODE_ENV === "production",
  adminEmails: () =>
    (process.env.ADMIN_EMAILS || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  emailFrom: () => process.env.EMAIL_FROM || "TV Production <courses@example.com>",
  /** "file" writes to .outbox/ and never sends. Default: resend if a key exists, else file. */
  emailTransport: (): "resend" | "file" => {
    const t = process.env.EMAIL_TRANSPORT;
    if (t === "file" || t === "resend") return t;
    return process.env.RESEND_API_KEY ? "resend" : "file";
  },
  webhookSecret: () => process.env.PURCHASE_WEBHOOK_SECRET || "",
  webhookHmacSecret: () => process.env.PURCHASE_WEBHOOK_HMAC_SECRET || "",
  bunny: () => ({
    libraryId: process.env.BUNNY_STREAM_LIBRARY_ID || "",
    apiKey: process.env.BUNNY_STREAM_API_KEY || "",
    tokenKey: process.env.BUNNY_STREAM_TOKEN_AUTH_KEY || process.env.BUNNY_TOKEN_AUTH_KEY || "",
    cdnHost: process.env.BUNNY_CDN_HOSTNAME || "",
    webhookSecret: process.env.BUNNY_WEBHOOK_SECRET || "",
  }),
  blobToken: () => process.env.BLOB_READ_WRITE_TOKEN || "",
};

export function isPlaceholder(v: string) {
  return !v || /^placeholder/i.test(v);
}
