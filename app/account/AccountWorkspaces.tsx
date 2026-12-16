"use client";

import { useAccountWorkspaceAccess } from "../../components/useAccountWorkspaceAccess";
import Link from "next/link";

export default function AccountWorkspaces({ userId }: { userId: string }) {
  const access=useAccountWorkspaceAccess(userId,Boolean(userId));

  if (!access || !(access.owner || access.staff || access.ambassador)) return null;

  return (
    <section className="dashboard-card" aria-labelledby="account-workspaces">
      <h2 id="account-workspaces">Workspaces</h2>
      <nav className="hc-social-profile-nav" aria-label="Workspace shortcuts">
        {access.owner && <Link href="/owner-hq" prefetch={false}>Open Owner HQ</Link>}
        {access.ambassador && <Link href="/ambassador-hq" prefetch={false}>Open Ambassador HQ</Link>}
        {access.staff && <Link href="/admin/directory" prefetch={false}>Admin Control Center</Link>}
        {access.owner && <Link href="/admin/ambassadors" prefetch={false}>Ambassador administration</Link>}
        {access.staff && <Link href="/admin/reviews">Manage reviews</Link>}
        {access.staff && <Link href="/admin/hoopgroups">HoopGroups moderation</Link>}
        {access.staff && <Link href="/admin/league-logos">League logo studio</Link>}
        {access.staff && <Link href="/admin/rights">Rights coverage</Link>}
      </nav>
    </section>
  );
}
