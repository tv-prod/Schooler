import { and, desc, eq, gt, ilike, inArray, or } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/db";
import { devices, ipLog, users } from "@/db/schema";
import { RevokeButton } from "@/components/admin/devices";
import { Icon } from "@/components/ui/icon";
import { ipAlertUserIds } from "@/lib/admin-badges";
import { getLimitsForUser } from "@/lib/devices";
import { fmtDateTime, fmtRelative } from "@/lib/format";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: he.admin.devices.title };
const t = he.admin.devices;
const UUID = /^[0-9a-f-]{36}$/i;
const REASON: Record<string, string> = { device_limit: "מגבלת מכשירים", admin: "ע״י מנהל", user: "ע״י התלמיד" };

export default async function DevicesPage({ searchParams }: { searchParams: Promise<{ q?: string; user?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = sp.q?.trim().slice(0, 100);
  const alerts = await ipAlertUserIds();
  const alertUsers = alerts.length
    ? await db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(inArray(users.id, alerts.map((a) => a.userId)))
    : [];
  const found = q
    ? await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(or(ilike(users.email, `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`), ilike(users.name, `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`)))
        .limit(20)
    : [];
  const selected = sp.user && UUID.test(sp.user) ? await db.query.users.findFirst({ where: eq(users.id, sp.user) }) : null;

  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{t.title}</h1>
          <div className="sub">{he.admin.devicesSub}</div>
        </div>
      </div>

      <div className="two" style={{ alignItems: "start", gap: 16, marginBottom: 16 }}>
        <section className="card">
          <div className="card-h">
            <h2 className="h2" style={{ fontSize: 16 }}>{t.alerts}</h2>
            {alerts.length ? <span className="tag err">{alerts.length}</span> : null}
          </div>
          {alerts.length === 0 ? (
            <p className="mut" style={{ padding: "16px 20px", margin: 0 }}>{t.noAlerts}</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 8 }}>
              {alerts.map((a) => {
                const u = alertUsers.find((x) => x.id === a.userId);
                return (
                  <li key={a.userId}>
                    <Link href={`/admin/devices?user=${a.userId}`} className="lrow" data-testid="ip-alert">
                      <Icon name="alert" size={16} className="ic" />
                      <span className="lrow-t ltr">{u?.email ?? a.userId}</span>
                      <span className="tag err num">{a.count} IP</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="card pad">
          <form role="search" action="/admin/devices" className="hstack" style={{ gap: 8 }}>
            <div className="insearch" style={{ flex: 1 }}>
              <Icon name="search" size={16} />
              <label htmlFor="dq" className="sr">{t.searchStudent}</label>
              <input id="dq" name="q" className="fld boxed" style={{ width: "100%" }} defaultValue={q} placeholder={t.searchStudent} />
            </div>
            <button className="btn">{he.common.search}</button>
          </form>
          {q ? (
            found.length ? (
              <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0 }}>
                {found.map((u) => (
                  <li key={u.id}>
                    <Link href={`/admin/devices?user=${u.id}&q=${encodeURIComponent(q)}`} className="lrow" aria-current={selected?.id === u.id ? "page" : undefined}>
                      <Icon name="users" size={16} />
                      <span className="lrow-t">{u.name || "—"}</span>
                      <span className="mut small ltr">{u.email}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mut small" style={{ margin: "10px 0 0" }}>{he.admin.students.empty}</p>
            )
          ) : (
            <p className="mut small" style={{ margin: "10px 0 0" }}>{t.pickStudent}</p>
          )}
        </section>
      </div>

      {selected ? <UserDevices userId={selected.id} email={selected.email} name={selected.name} /> : null}
    </>
  );
}

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);

async function UserDevices({ userId, email, name }: { userId: string; email: string; name: string }) {
  const since = daysAgo(30);
  const [devs, ips, limits] = await Promise.all([
    db.select().from(devices).where(eq(devices.userId, userId)).orderBy(desc(devices.lastSeen)),
    db.select().from(ipLog).where(and(eq(ipLog.userId, userId), gt(ipLog.lastSeen, since))).orderBy(desc(ipLog.lastSeen)),
    getLimitsForUser(userId),
  ]);
  const active = devs.filter((d) => !d.revokedAt);
  return (
    <section className="card" aria-label={`${t.devices}: ${email}`}>
      <div className="card-h">
        <div>
          <h2 className="h2" style={{ fontSize: 16 }}>{name || email}</h2>
          <div className="mut small ltr" style={{ textAlign: "end" }}>{email}</div>
        </div>
        <div className="hstack">
          <span className="tag">{t.devices}: <span className="num">{active.length}/{limits.deviceLimit}</span></span>
          <span className={ips.length > limits.ipLimit ? "tag err" : "tag"}>{t.ips}: <span className="num">{ips.length}/{limits.ipLimit}</span></span>
          {active.length ? <RevokeButton userId={userId} all label={`${t.revokeAll}: ${email}`} /> : null}
        </div>
      </div>
      <div className="tscroll">
        <table className="t">
          <thead>
            <tr>
              <th>{t.label}</th>
              <th>{t.firstSeen}</th>
              <th>{t.lastSeen}</th>
              <th>{t.lastIp}</th>
              <th>{he.admin.students.status}</th>
              <th className="end"><span className="sr">{he.common.actions}</span></th>
            </tr>
          </thead>
          <tbody>
            {devs.length === 0 ? (
              <tr><td colSpan={6} className="mut">—</td></tr>
            ) : (
              devs.map((d) => (
                <tr key={d.id} data-testid="device-row">
                  <td>{d.label ?? "—"} <span className="mut2 small ltr">{d.deviceId.slice(0, 8)}</span></td>
                  <td className="num mut">{fmtDateTime(d.firstSeen)}</td>
                  <td className="mut">{fmtRelative(d.lastSeen)}</td>
                  <td className="ltr num">{d.lastIp ?? "—"}</td>
                  <td>{d.revokedAt ? <span className="tag mut2">{t.revoked} · {REASON[d.revokedReason ?? ""] ?? ""}</span> : <span className="tag ok">{t.active}</span>}</td>
                  <td className="end">{d.revokedAt ? null : <RevokeButton userId={userId} deviceId={d.deviceId} label={`${t.revoke}: ${d.label ?? d.deviceId.slice(0, 8)}`} />}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="card-h" style={{ borderTop: "1px solid var(--line)" }}>
        <h3 className="h2" style={{ fontSize: 15 }}>{t.ips}</h3>
      </div>
      <div className="tscroll">
        <table className="t">
          <thead>
            <tr><th>IP</th><th>{t.firstSeen}</th><th>{t.lastSeen}</th></tr>
          </thead>
          <tbody>
            {ips.length === 0 ? (
              <tr><td colSpan={3} className="mut">—</td></tr>
            ) : (
              ips.map((i) => (
                <tr key={i.ip}>
                  <td className="ltr num">{i.ip}</td>
                  <td className="num mut">{fmtDateTime(i.firstSeen)}</td>
                  <td className="mut">{fmtRelative(i.lastSeen)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
