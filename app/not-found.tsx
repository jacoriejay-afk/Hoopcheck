import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page-shell hc-entry-auth" style={{ minHeight: "52vh", display: "grid", placeItems: "center", padding: "48px 16px" }}>
      <section className="card hc-entry-unavailable-card" style={{ width: "100%", maxWidth: 620, padding: "clamp(24px, 5vw, 48px)", textAlign: "center" }}>
        <p className="eyebrow">HOOPCHECK™</p>
        <h1>This page is unavailable</h1>
        <p className="muted">This link may be outdated or the page may have moved. Return to HoopCheck to find the page again.</p>
        <div style={{ display: "flex", justifyContent: "center", marginTop: 24 }}>
          <Link href="/" className="btn">Return to HoopCheck</Link>
        </div>
      </section>
    </main>
  );
}
