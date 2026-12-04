"use client";
import type {MarketTransport} from "../lib/player-market-client";
import {useMarketAlerts} from "../lib/use-market-alerts";
export default function MarketAlertsPanel({transport}:{transport:MarketTransport}){
 const a=useMarketAlerts(transport),p=a.preferences;
 return <section className="dashboard-card" aria-label="Job alerts"><h2>Job alerts</h2><p>Choose which verified opportunities appear in your private alerts. Off by default; no push delivery.</p>
 {a.error&&<><p role="alert">{a.error}</p><button className="btn dark" onClick={a.retry}>Retry</button></>}{a.notice&&<p role="status">{a.notice}</p>}
 {!a.loading&&<><label><input type="checkbox" checked={p.enabled} onChange={e=>a.setPreferences(v=>({...v,enabled:e.target.checked}))}/>Enable matching alerts</label><label>Position<input maxLength={40} value={p.position} onChange={e=>a.setPreferences(v=>({...v,position:e.target.value}))}/></label><label>Country<input maxLength={80} value={p.country} onChange={e=>a.setPreferences(v=>({...v,country:e.target.value}))}/></label><button className="btn" disabled={a.busy} onClick={()=>void a.save()}>Save preferences</button>
 {a.items.map(j=><article key={j.id} className="dashboard-card"><h3>{j.title}</h3><p>{j.team_name} · {j.country}</p><p>{j.match_reason}</p><button className="btn dark" disabled={a.busy} onClick={()=>void a.dismiss(j.id)}>Dismiss</button></article>)}
 {!a.error&&!a.items.length&&<p>No matching alerts.</p>}<button className="btn dark" disabled={a.offset===0} onClick={a.previous}>Previous</button><button className="btn dark" disabled={!a.more} onClick={a.next}>Next</button></>}
 </section>;
}
