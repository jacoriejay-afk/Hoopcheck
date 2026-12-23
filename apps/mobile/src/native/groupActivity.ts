import type { SupabaseClient } from "@supabase/supabase-js";
export type GroupActivity = { memberCount: number; recentMembers: number | null; coverage: "unavailable" | "seven_days" | "since_tracking" };
function count(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}
export function parseGroupActivity(value: unknown): GroupActivity | null {
  if (!Array.isArray(value) || value.length !== 1 || !value[0] || typeof value[0] !== "object") return null;
  const row = value[0] as Record<string, unknown>;
  if (Object.keys(row).sort().join(",") !== "coverage,member_count,recent_members") return null;
  const memberCount = count(row.member_count), recentMembers = row.recent_members === null ? null : count(row.recent_members);
  const coverage = row.coverage;
  if (coverage !== "seven_days" && coverage !== "since_tracking" && coverage !== "unavailable") return null;
  if (memberCount === null || (coverage === "unavailable" ? row.recent_members !== null : recentMembers === null || recentMembers > memberCount)) return null;
  return {memberCount,recentMembers,coverage};
}
export async function readGroupActivity(client: SupabaseClient, group: string, kind: "community" | "fan", header: string, signal: AbortSignal): Promise<GroupActivity | null> {
  if (signal.aborted || !/^Bearer \S+$/.test(header) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(group)) return null;
  try {
    const {data,error}=await client.rpc("hoop_group_member_activity",{p_group:group,p_kind:kind}).setHeader("Authorization",header).abortSignal(signal);
    const result=error || signal.aborted ? null : parseGroupActivity(data);
    return result&&(kind==='community'?result.coverage==='unavailable':result.coverage==='seven_days')?result:null;
  } catch { return null; }
}

/** Optional metadata cannot delay primary reads. */
export function createGroupActivityRefresh() {
 let active:AbortController|null=null;
 let disposed=false;
 function cancel(){active?.abort();active=null;}
 function dispose(){disposed=true;cancel();}
 function run(read:(signal:AbortSignal)=>Promise<GroupActivity|null>,commit:(value:GroupActivity|null)=>void){
  if(disposed)return;
  cancel();const request=new AbortController();active=request;
  const timer=setTimeout(()=>request.abort(),3000);
  void read(request.signal).then(value=>{
   if(!disposed&&active===request&&!request.signal.aborted)commit(value);
  }).catch(()=>{if(!disposed&&active===request&&!request.signal.aborted)commit(null);})
   .finally(()=>{clearTimeout(timer);if(active===request)active=null;});
 }
 return {run,cancel,dispose};
}
