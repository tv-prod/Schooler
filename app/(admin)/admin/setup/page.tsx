import Link from "next/link";
import { headers } from "next/headers";
import { CopyField } from "@/components/admin/purchases";
import { ManualCheck, RecheckButton, RefreshVideosButton } from "@/components/admin/setup";
import { Icon, type IconName } from "@/components/ui/icon";
import { ProgressBar } from "@/components/ui/progress";
import { he } from "@/lib/i18n/he";
import { requireAdmin } from "@/lib/session";
import { countStatuses, MANUAL_IDS, runChecks, type Check, type CheckStatus } from "@/lib/setup/checks";

export const dynamic = "force-dynamic";
export const metadata = { title: he.admin.setup.title };

const t = he.admin.setup;
const ORDER: Record<CheckStatus, number> = { fail: 0, warn: 1, manual: 2, ok: 3 };
const ICON: Record<CheckStatus, IconName> = { ok: "check", warn: "alert", fail: "x", manual: "circle" };
const TAG: Record<CheckStatus, string> = { ok: "ok", warn: "warn", fail: "err", manual: "mut2" };

const effective = (c: Check): CheckStatus => (c.status === "manual" && c.done ? "ok" : c.status);

export default async function SetupPage() {
  await requireAdmin();
  const host = (await headers()).get("host");
  const groups = await runChecks({ live: true, requestHost: host });
  const n = countStatuses(groups);
  const pct = n.total ? (n.ok / n.total) * 100 : 0;
  const ready = n.fail === 0 && n.warn === 0 && n.manual === 0;

  return (
    <>
      <div className="head">
        <div>
          <h1 className="h1">{t.title}</h1>
          <div className="sub">{t.sub}</div>
        </div>
        <RecheckButton />
      </div>

      <section className="card pad vstack setup-sum" aria-label={t.progress(n.ok, n.total)} data-testid="setup-summary">
        <div className="hstack between" style={{ flexWrap: "wrap", gap: 8 }}>
          <b>{t.progress(n.ok, n.total)}</b>
          <span className={ready ? "tag ok" : n.fail ? "tag err" : "tag warn"}>{ready ? t.summaryReady : t.summary(n.fail, n.warn, n.manual)}</span>
        </div>
        <ProgressBar percent={pct} label={t.progress(n.ok, n.total)} />
      </section>

      {groups.map((g) => {
        const checks = [...g.checks].sort((a, b) => ORDER[effective(a)] - ORDER[effective(b)]);
        const bad = checks.filter((c) => effective(c) === "fail").length;
        return (
          <section key={g.id} className="card setup-group" aria-labelledby={`g-${g.id}`} data-testid={`setup-group-${g.id}`}>
            <div className="card-h">
              <h2 className="h2 hstack" id={`g-${g.id}`} style={{ fontSize: 16, margin: 0, gap: 10, flexWrap: "nowrap" }}>
                <span style={{ flex: "none", display: "inline-flex" }}><Icon name={g.icon} size={18} /></span>
                {g.title}
              </h2>
              {bad ? <span className="tag err">{t.status.fail}: {bad}</span> : null}
            </div>
            <ul className="setup-list">
              {checks.map((c) => (
                <Row key={c.id} c={c} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function Row({ c }: { c: Check }) {
  const s = effective(c);
  return (
    <li className={`setup-row s-${s}`} data-testid="setup-check" data-check={c.id} data-status={s}>
      <span className={`setup-ic ${s}`} aria-hidden>
        <Icon name={ICON[s]} size={14} />
      </span>
      <div className="setup-body">
        <div className="setup-title">
          <span>{c.title}</span>
          <span className={`tag ${TAG[s]}`}>{c.status === "manual" && c.done ? t.markedDone : t.status[s]}</span>
        </div>
        {c.detail ? <p className="setup-detail">{c.detail}</p> : null}
        {c.fix && s !== "ok" ? (
          <details className="setup-fix">
            <summary>{t.howToFix}</summary>
            <p>{c.fix}</p>
          </details>
        ) : null}
        {c.copy ? (
          <div className="field" style={{ margin: "8px 0 0" }}>
            <span className="label">{c.copy.label}</span>
            <CopyField value={c.copy.value} label={c.copy.label} />
          </div>
        ) : null}
        {c.link || c.action || c.status === "manual" ? (
          <div className="hstack" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            {c.link ? (
              <Link href={c.link.href} className="btn sm ghost">
                {c.link.label}
              </Link>
            ) : null}
            {c.action === "refresh_videos" ? <RefreshVideosButton /> : null}
            {c.status === "manual" && (MANUAL_IDS as readonly string[]).includes(c.id) ? (
              <ManualCheck key={`${c.id}-${!!c.done}`} id={c.id} done={!!c.done} title={c.title} />
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
