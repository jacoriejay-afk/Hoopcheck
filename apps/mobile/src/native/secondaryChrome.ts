/** Stable display labels for routes whose Stack registration has no explicit title. */
const secondaryTitles: Record<string, string> = {
  "+not-found": "Page unavailable",
  "account/agent-studio": "Agent Studio",
  "account/agents-hq": "Agents HQ",
  "account/arena-club-setup": "Arena setup",
  "account/attendance-privacy": "Attendance privacy",
  "account/attendance": "Arena Check-in",
  "account/career-history": "Career Passport",
  "account/creator-studio": "Creator Studio",
  "account/network": "Connections",
  "account/personal-attendance": "My attendance",
  "account/rewards": "Volume 01 · Tip-Off",
  "account/policies": "HoopCheck Legal",
  "coaches/[id]/review": "Write a review",
  "player-market": "Player Market",
};

export function secondaryTitle(routeName:string,title?:string) {
  if(title&&title!==routeName)return title;
  return secondaryTitles[routeName]??"HoopCheck";
}

/** Back first uses native history. These fallbacks only apply to cold links. */
export function secondaryBack(routeName:string,signedIn:boolean):
  "/"|"/dashboard"|"/account"|"/search"|"/teams"|"/womens"|"/womens/leagues"|"/team-hub/groups"|"/coaches"|"/players"|"/leagues"|"/hoopgroups"|"/settings"|null {
  if (["index","dashboard","search","feed","account","messages","sign-in","sign-up"].includes(routeName))return null;
  if(!signedIn)return "/";
  if(routeName.startsWith("teams/"))return "/teams";
  if(routeName==="womens/leagues/[id]")return "/womens/leagues";
  if(routeName==="team-hub/groups/[teamId]")return "/team-hub/groups";
  if(routeName.startsWith("womens/"))return "/womens";
  if(routeName.startsWith("coaches/"))return "/coaches";
  if(routeName.startsWith("players/"))return "/players";
  if(routeName.startsWith("people/"))return "/search";
  if(routeName.startsWith("leagues/"))return "/leagues";
  if(routeName.startsWith("hoopgroups/"))return "/hoopgroups";
  if(["account/delete","account/security","account/privacy-center","account/policies"].includes(routeName))return "/settings";
  if(routeName.startsWith("account/")||["settings","membership","appearance","connections"].includes(routeName))return "/account";
  return "/dashboard";
}
/** The shared header now follows the active appearance on every route. */
export function nativeStatusBarStyle(_pathname:string,darkTheme:boolean):"light"|"dark" {
  return darkTheme?"light":"dark";
}
export const chromeMaximumWidth=638;
export const chromeHorizontalInset=12;

/** Match the iOS glass header and dock even with asymmetric landscape safe areas. */
export function iosChromeGutter(left: number, right: number) {
  return Math.max(chromeHorizontalInset,left,right);
}

/** Native detail headers stay in flow so the passport and directory actions remain visible. */
export function usesFloatingDetailHeader(_route: string, _platform: string) {
  return false;
}
