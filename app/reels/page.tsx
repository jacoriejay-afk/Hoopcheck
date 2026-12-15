import { reelRouteSelection } from "../../lib/hoopreels/share-link";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageShell } from "../../components/LayoutSystem";
import ReelsViewer from "./ReelsViewer";
import "./reels.css";

/** Public launch stays off until moderation, reporting and physical-device
 * checks are accepted. The environment flag must be explicitly enabled at
 * build time for the public Reels viewer to become visible. */
export default async function ReelsPage({searchParams}:{searchParams:Promise<{post?:string|string[]}>}) {
  const {post}=await searchParams;
  const selection=reelRouteSelection(Array.isArray(post)?post:post===undefined?[]:[post]);
  if(selection.kind==="invalid") redirect("/feed");
  const requested=selection.kind==="post"?selection.id:null;
  if (process.env.NEXT_PUBLIC_HOOPCHECK_REELS_ENABLED !== "true") {
    return <PageShell><main className="hc-reels-page">
      <header className="hc-reels-top hc-remodel-reels-banner"><div><p className="hc-reels-eyebrow">HOOPCHECK™</p><h1>HoopReels<span>.</span></h1></div><Link href="/feed" className="hc-reels-back">HoopFeed</Link></header>
      <section className="hc-reels-state" aria-label="Reels rollout status">
        <h2>Reels launch in preparation</h2>
        <p>Video browsing is being checked for playback, reporting, moderation and privacy before release.</p>
        <Link href={requested?"/feed#post-"+requested:"/feed"} className="hc-reels-back">Return to HoopFeed</Link>
      </section>
    </main></PageShell>;
  }
  return <ReelsViewer requested={requested} />;
}
