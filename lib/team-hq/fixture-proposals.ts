import type {SupabaseClient} from "@supabase/supabase-js";
export const fixtureId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const lifecycleKinds = ["reschedule","postpone","cancel"] as const;
export type FixtureChangeKind = typeof lifecycleKinds[number];
export type HomeFixture = {id:string; name:string; scheduledAt:string; status:"scheduled"|"postponed"};
export const proposalLabel = {schedule:"Schedule",result:"Final result",reschedule:"Reschedule",postpone:"Postpone",cancel:"Cancel"} as const;
export function parseUtcTipoff(value:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const date=new Date(value+":00Z");
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,16)===value?date.toISOString():null;
}
export function fixtureChangePayload(kind:FixtureChangeKind, fixture:HomeFixture, nextTip:string, evidence:string){
 const parsed=kind==="reschedule"?parseUtcTipoff(nextTip):null, proof=evidence.trim();
 if(!lifecycleKinds.includes(kind)||!fixtureId.test(fixture.id)||!Number.isFinite(Date.parse(fixture.scheduledAt))||
    !["scheduled","postponed"].includes(fixture.status)||(kind==="postpone"&&fixture.status==="postponed")||
    !proof||proof.length>2000||(kind==="reschedule"&&(!parsed||Date.parse(parsed)===Date.parse(fixture.scheduledAt)))||
    (kind!=="reschedule"&&nextTip))throw Error("Select an eligible fixture and provide a valid UTC tipoff or official evidence.");
 return {p_game:fixture.id,p_expected_tipoff:fixture.scheduledAt,p_kind:kind,p_new_tipoff:parsed,p_evidence:proof};
}
export async function readHomeFixtures(db:SupabaseClient, team:string, league:string, token:string,signal:AbortSignal){
 if(!fixtureId.test(team)||!fixtureId.test(league)||!/^\S{1,16384}$/.test(token)||signal.aborted)throw Error("Fixture access unavailable.");
 const result=await db.from("fan_live_games").select("id,team_id,opponent_team_id,league_id,opponent_name,scheduled_at,status")
  .eq("team_id",team).eq("league_id",league).in("status",["scheduled","postponed"])
  .order("scheduled_at").order("id").limit(101).setHeader("Authorization","Bearer "+token).abortSignal(signal);
 if(result.error||signal.aborted||!Array.isArray(result.data)||result.data.length>101)throw Error("Fixture access unavailable.");
 const seen=new Set<string>();
 const rows=result.data.map((row):HomeFixture=>{
  if(row.team_id!==team||row.league_id!==league||typeof row.id!=="string"||!fixtureId.test(row.id)||seen.has(row.id)||
   typeof row.opponent_team_id!=="string"||!fixtureId.test(row.opponent_team_id)||row.opponent_team_id===team||
   typeof row.scheduled_at!=="string"||!Number.isFinite(Date.parse(row.scheduled_at))||!["scheduled","postponed"].includes(row.status))
   throw Error("Fixture access unavailable.");
  seen.add(row.id);
  return {id:row.id,name:typeof row.opponent_name==="string"&&row.opponent_name.trim()?row.opponent_name.slice(0,160):"Recorded opponent",scheduledAt:row.scheduled_at,status:row.status};
 });
 return {rows:rows.slice(0,100),limited:rows.length>100};
}
export function readProposalReceipt(value:unknown){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==2)throw Error("Proposal not confirmed.");
 const r=value as Record<string,unknown>;
 if(typeof r.id!=="string"||!fixtureId.test(r.id)||(r.status!=="pending"&&r.status!=="approved"&&r.status!=="rejected"))throw Error("Proposal not confirmed.");
 return {id:r.id,status:r.status};
}
