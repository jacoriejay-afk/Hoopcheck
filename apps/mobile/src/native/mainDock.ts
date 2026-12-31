export const mainDockRoutes={
 home:"/dashboard",explore:"/search",feed:"/feed",camera:"/account/highlight-camera",messages:"/messages",profile:"/account",
} as const;
export type MainDockTab=keyof typeof mainDockRoutes;

export const mainDockDestinations=[
  {id:"home",label:"Home",icon:"home-outline",active:"home"},
  {id:"explore",label:"Search & Explore",icon:"search-outline",active:"search"},
  {id:"camera",label:"HoopCam",icon:"camera-outline",active:"camera"},
  {id:"messages",label:"HoopChat",icon:"chatbubble-ellipses-outline",active:"chatbubble-ellipses"},
  {id:"profile",label:"Profile",icon:"person-outline",active:"person"},
] as const satisfies ReadonlyArray<{id:MainDockTab;label:string;icon:string;active:string}>;

const feedDestination={id:"feed",label:"HoopFeed",icon:"basketball-outline",active:"basketball"} as const;

export function visibleMainDock(layout: "standard" | "chat-first" | "feed" | "chat-feed") {
  if (layout==="standard") return mainDockDestinations;
  const [home, explore, camera, messages, profile]=mainDockDestinations;
  const discovery=layout==="feed"||layout==="chat-feed"?feedDestination:explore;
  return layout==="chat-first"||layout==="chat-feed"
    ? [home,messages,camera,discovery,profile] as const
    : [home,discovery,camera,messages,profile] as const;
}

export function mainDockSelection(path:string, hasFeedTab=false):MainDockTab|null{
  if(hasFeedTab&&/^\/(feed|fan-feed|feed-welcome|hoopgroups)(\/|$)/.test(path))return "feed";
  if(hasFeedTab&&/^\/team-hub\/groups(\/|$)/.test(path))return "feed";
  // Explore is absent from the feed layouts. Do not highlight Home for directory links.
  if(hasFeedTab&&/^\/(search|teams|womens|players|coaches|leagues)(\/|$)/.test(path))return null;
  if(path===mainDockRoutes.camera)return "camera";
  if(/^\/(messages|notifications)(\/|$)/.test(path))return "messages";
  if(/^\/(search|teams|womens|players|coaches|leagues)(\/|$)/.test(path))return "explore";
  if(/^\/(account|settings|appearance|connections|membership)(\/|$)/.test(path))return "profile";
  if(/^\/(dashboard|feed|fan-feed|feed-welcome|hoopgroups|team-hub|fan-live|player-market)(\/|$)/.test(path))return "home";
  return null;
}
export function hideMainDock(path:string){
  return /^(\/account\/(highlight-camera|verification-video|edit)|\/reels|\/fan-live\/room|\/sign-in|\/sign-up|\/forgot-password|\/reset-password|\/auth|\/choose-username|\/legal|\/link-unavailable|\/pre-sign)(\/|$)/.test(path)||path==="/";
}

// Only scrollable routes with explicit bottom clearance draw behind the dock.
export const mainDockShellHeight = 62;
export const mainDockBottomGap = 7;
export const mainDockScrollClearance = mainDockShellHeight + mainDockBottomGap + 4;
// The floating bar uses a 62pt shell (including both 4pt row
// paddings), 4pt top padding, and a 7pt bottom gap above the home indicator.
export const frontPageDockBreathingRoom = 16;
export function frontPageBottomPadding(platform: string, bottomSafeArea: number, path?: string) {
  return platform === "web" || (platform === "ios" && (path === "/dashboard" || path === "/account"))
    ? mainDockShellHeight + 4 + mainDockBottomGap + frontPageDockBreathingRoom + bottomSafeArea
    : frontPageDockBreathingRoom;
}
export function usesFloatingMainDock(path: string, platform: string) {
  // Float only verified scroll surfaces with explicit bottom clearance.
  // Detail routes, chat composers and other native screens remain in flow.
  return (platform === "ios" || platform === "web") && ["/dashboard","/search","/feed","/account"].includes(path);

}
