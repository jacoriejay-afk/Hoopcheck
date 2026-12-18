import { groupCreditLines } from "../lib/hoopgroups/group-credit-display";

/** Accept only the existing post viewer's server-authorized accepted rows. */
export function GroupPostCredits({viewerProjection}:{viewerProjection:unknown}) {
  const lines=groupCreditLines(viewerProjection);
  if (!lines.length) return null;
  return <ul aria-label="Group credits" className="hc-group-post-credits" style={{margin:"0.45rem 0 0",padding:"0 0 0 0.65rem",borderInlineStart:"2px solid #FF5A1F",listStyle:"none",fontSize:"0.875rem",lineHeight:1.4,overflowWrap:"anywhere"}}>
    {lines.map(line=><li key={line.kind}><strong>{line.label}</strong>{" "}<bdi>{line.text}</bdi></li>)}
  </ul>;
}
