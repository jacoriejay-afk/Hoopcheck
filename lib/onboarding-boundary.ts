export type OnboardingRole = "player"|"coach"|"scout"|"agent"|"fan"|"manager";
const roles: ReadonlySet<string> = new Set(["player","coach","scout","agent","fan","manager"]);
export function isOnboardingRole(value: unknown): value is OnboardingRole {
 return typeof value === "string" && roles.has(value);
}
// Accept only a same-origin relative route, not a protocol-relative URL,
// escaped path separator, control character, or login loop.
export function safeOnboardingReturn(value: string|null, origin: string): string {
 if(!value||!value.startsWith("/")||value.startsWith("//")||/[\\\s\u0000-\u001f\u007f]/.test(value)||/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(value))return "";
 try {
  const target=new URL(value,origin);
  if(target.origin!==origin||target.username||target.password||target.pathname==="/login"||target.pathname.startsWith("/login/")||target.pathname.startsWith("//"))return "";
  return target.pathname+target.search+target.hash;
 }catch{return "";}
}

export type OnboardingTeamProfile={id:string;account_type:unknown;current_team:string|null;free_agent:boolean|null};

export function initialOnboardingTeam(profile:OnboardingTeamProfile):"blank"|"keep"|"unavailable" {
 if(profile.account_type!=="player")return "unavailable";
 if(profile.free_agent===true)return "keep";
 if(typeof profile.current_team==="string"&&profile.current_team.trim())return "keep";
 if((profile.free_agent===false||profile.free_agent===null)&&(profile.current_team===null||profile.current_team===""))return "blank";
 return "unavailable";
}

export function canAddOnboardingCareer(role:unknown,enabled:boolean):boolean {
 return enabled&&role==="player";
}

type TeamReceipt={data:OnboardingTeamProfile|null;error:unknown};
type InitialTeamStore={
 hasSession:()=>Promise<boolean>;
 writeIfEmpty:(team:string,expected:string|null)=>PromiseLike<TeamReceipt>;
 read:()=>PromiseLike<TeamReceipt>;
};

export async function saveOnboardingTeam(owner:string,profile:OnboardingTeamProfile,selection:string,store:InitialTeamStore):Promise<void>{
 const team=selection.trim();
 // Leave pre-existing player and free agent state untouched.
 if(!team||profile.id!==owner||initialOnboardingTeam(profile)!=="blank")return;
 if(team.length>160||/[\u0000-\u001f\u007f]/.test(team))throw new Error("Team selection is unavailable");
 if(!await store.hasSession())throw new Error("Session changed");
 const written=await store.writeIfEmpty(team,profile.current_team);
 if(written.error||!await store.hasSession())throw new Error("Team save not confirmed");
 if(written.data){
  if(written.data.id===owner&&written.data.account_type==="player"&&written.data.current_team===team)return;
  throw new Error("Team save not confirmed");
 }
 // No matching update means another session may have filled this field or
 // recorded free agency. Confirm the authoritative row and never overwrite it.
 const latest=await store.read();
 if(latest.error||!await store.hasSession()||latest.data?.id!==owner||initialOnboardingTeam(latest.data)!=="keep")
  throw new Error("Team save not confirmed");
}
