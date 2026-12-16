import { parseReleaseObservation, compareReleaseObservations } from "../../lib/owner/release-observations";
import { getOwnerMetrics } from "../../lib/owner/metrics";
import type { Metadata } from "next";
import Link from "next/link";
import OwnerRolePreview from "./OwnerRolePreview";
import AdminSystemHealth from "../admin/AdminSystemHealth";
import OwnerOperations from "./OwnerOperations";
import AdminAlertPreference from "../admin/AdminAlertPreference";
import { getOwnerStripeSummary } from "../../lib/owner/stripe-summary";
import { getAmbassadorWorkspace, requireAmbassadorSession } from "../../lib/ambassador/server";

export const metadata: Metadata = {
  title: "Owner HQ | HoopCheck™",
  robots: { index: false, follow: false },
};

const views = [
  { name: "Player HQ", href: "/dashboard" },
  { name: "Fan HQ", href: "/team-hub" },
  { name: "Agents HQ", href: "/agents-hq" },
  { name: "Team HQ", href: "/team-dashboard" },
] as const;

export default async function OwnerHQ() {
  const user = await requireAmbassadorSession("/owner-hq", true);
  const [stripeSummary, metrics, ambassador] = await Promise.all([
    getOwnerStripeSummary(),
    getOwnerMetrics(),
    getAmbassadorWorkspace(user.id),
  ]);
  const observation = parseReleaseObservation(process.env.HOOPCHECK_RELEASE_OBSERVATION_JSON);
  const comparisons = observation ? compareReleaseObservations(observation) : [];
  return <main className="page-shell hc25-owner-workspace">
    <div className="page-container" style={{ display: "grid", gap: 20, paddingBlock: 24 }}>
      <header className="hero-card">
        <p style={{ textTransform: "uppercase", letterSpacing: ".12em" }}>HoopCheck™ · Private owner workspace</p>
        <h1>Owner HQ</h1>
        <p>Platform metrics, Stripe activity, and account access previews.</p>
        <nav className="hc-social-profile-nav" aria-label="Owner workspace shortcuts">
          <Link href="/account">Account</Link>
          <Link href="/admin/directory">Admin Control Center</Link>
          <Link href="/owner-hq/basketball-data" prefetch={false}>Basketball Data Center</Link>
          <Link href="/admin/ambassadors" prefetch={false}>Ambassador administration</Link>
          <Link href="/owner-hq/campaigns" prefetch={false}>Campaign attribution</Link>
          <Link href="/owner-hq/growth" prefetch={false}>Launch growth</Link>
          <Link href="/owner-hq/launch-readiness" prefetch={false}>Launch readiness</Link>
          {ambassador && <Link href="/ambassador-hq" prefetch={false}>My Ambassador HQ</Link>}
        </nav>
      </header>
      <section aria-label="Platform metrics" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        {metrics.map(item => <div className="dashboard-card" key={item.label}>
          <p>{item.label}</p><strong style={{ fontSize: "clamp(1.5rem, 4vw, 2rem)" }}>{item.value}</strong>
        </div>)}
      </section>
      <section className="dashboard-card">
        <h2>Business operations</h2>
        <p>Paid USD invoices created in the past 30 days (grouped by invoice creation date, not payment date). This is gross paid invoice volume before refunds, processing fees and taxes; it is not cash received in the period, net revenue, or MRR.</p>
        {stripeSummary.error ? <p role="status">Stripe reporting unavailable. No financial totals shown.</p> : <div style={{display:"flex",gap:24,flexWrap:"wrap"}}><p><strong>{stripeSummary.paidInvoices}</strong> paid invoices</p><p><strong>{stripeSummary.activeSubscriptions ?? "Unavailable"}</strong> active Stripe subscriptions</p><p><strong>{new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(stripeSummary.grossPaidMinor/100)}</strong> gross paid invoice volume</p><p><strong>{stripeSummary.refundedMinor == null ? "Unavailable" : new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(stripeSummary.refundedMinor/100)}</strong> successful USD refunds created in the last 30 days</p></div>}
        {stripeSummary.incomplete && <p role="status">Partial results: invoice pagination limit reached.</p>}
        {stripeSummary.subscriptionsIncomplete && <p role="status">Partial results: subscription pagination limit reached.</p>}
        {stripeSummary.refundsIncomplete && <p role="status">Partial results: refund pagination limit reached.</p>}
        <p>Refunds are tracked by refund creation date, while paid invoices are grouped by invoice creation date. Do not subtract these figures to calculate net revenue.</p>
      </section>
      <section className="dashboard-card" aria-labelledby="release-observation-heading">
        <h2 id="release-observation-heading">Release comparison</h2>
        <p><Link href="/owner-hq/activation" prefetch={false}>Signup &amp; activation diagnostics</Link></p>
        <p>Compares aggregate operator-supplied observations with identical source, coverage, platform and measurement-window length. No individual telemetry is collected here. A review signal is a threshold check, not proof of a regression.</p>
        {!observation ? <p role="status">No valid release observations supplied. Comparison unavailable.</p> : <>
          <p>{observation.baseline.platform} · {observation.baseline.source} · {observation.baseline.coverage}</p>
          <p>Baseline {observation.baseline.build} · <code>{observation.baseline.sha}</code> · {observation.baseline.windowStart} to {observation.baseline.windowEnd}</p>
          <p>Candidate {observation.candidate.build} · <code>{observation.candidate.sha}</code> · {observation.candidate.windowStart} to {observation.candidate.windowEnd}</p>
          <ul>{comparisons.map(row => <li key={row.metric}><strong>{row.metric.replaceAll("_"," ")}</strong>: {row.state === "unavailable" ? "Unavailable: missing, small or stale sample" : <>
            {(100*row.baselineRate).toFixed(1)}% (n={row.baselineCount}) → {(100*row.candidateRate).toFixed(1)}% (n={row.candidateCount}), {row.changePoints.toFixed(1)} percentage points · {row.state === "review" ? "Review deterioration" : "No review threshold breach"}
          </>}</li>)}</ul>
        </>}
        <p>Review threshold: deterioration of at least 2 percentage points, 100 observations per build, candidate window ended within seven days. These initial thresholds require validation before operational use.</p>
      </section>
      {process.env.NEXT_PUBLIC_HOOPCHECK_ADMIN_CONTROLS_ACCEPTED==="true"&&<OwnerOperations key={user.id} uid={user.id}/>}
      {process.env.NEXT_PUBLIC_HOOPCHECK_ADMIN_ALERTS_ACCEPTED==="true"&&<AdminAlertPreference key={user.id} uid={user.id}/>}
      <AdminSystemHealth key={user.id} uid={user.id} />
      <OwnerRolePreview />
      <section className="dashboard-card">
        <h2>Open existing dashboards</h2>
        <p>Dashboard links use the permissions of your signed-in account.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          {views.map(view => <Link className="dashboard-card" key={view.name} href={view.href}>
            <strong>{view.name}</strong>
          </Link>)}
        </div>
      </section>
    </div>
  </main>;
}
