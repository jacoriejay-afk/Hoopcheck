import { getActiveMembershipTier } from "../membership-tier.ts";
export type TalentRole = "agent" | "scout";
export type PublicProspect = {id:string; username:string; displayName:string; position:string; team:string};
export const talentHandle = /^[A-Za-z0-9_]{3,20}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function line(value:unknown, max=120) {
  return typeof value === "string" ? value.replace(/[\p{Cc}\p{Cf}]/gu," ").trim().slice(0,max) : "";
}
export function talentRoleForTier(role: unknown, membership: Parameters<typeof getActiveMembershipTier>[0], now?:number): TalentRole | null {
  return (role==="agent"||role==="scout") && getActiveMembershipTier(membership,now)==="premium" ? role : null;
}
export function exactPublicProspect(rows:readonly unknown[], handle:string):PublicProspect|null {
  if(!talentHandle.test(handle))return null;
  const matches=rows.filter((row):row is Record<string,unknown>=>Boolean(row&&typeof row==="object"&&"username" in row&&typeof row.username==="string"&&row.username.toLowerCase()===handle.toLowerCase()));
  if(matches.length!==1)return null;
  const row=matches[0];
  if(typeof row.id!=="string"||!uuid.test(row.id)||typeof row.username!=="string")return null;
  return {id:row.id, username:row.username, displayName:line(row.display_name)||row.username, position:line(row.position), team:line(row.current_team)};
}
export function talentDraftText(role:TalentRole, profiles:readonly PublicProspect[], notes:Readonly<Record<string,string|undefined>>):string {
  const heading=role==="agent"?"HoopCheck · public player research draft":"HoopCheck · private scouting comparison";
  return [heading,"Public profile information only. Does not establish representation or player consent.","",...profiles.slice(0,4).flatMap(p=>[
    line(p.displayName)+" (@"+line(p.username,20)+")",
    ...(p.position?["Position: "+line(p.position)]:[]),
    ...(p.team?["Public team: "+line(p.team)]:[]),
    ...(role==="scout"&&notes[p.id]?.trim()?["Private scouting note: "+line(notes[p.id],400)]:[]),"",
  ])].join("\n");
}
