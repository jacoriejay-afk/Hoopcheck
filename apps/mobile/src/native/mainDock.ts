export const mainDockRoutes={
 home:"/dashboard",explore:"/search",camera:"/account/highlight-camera",messages:"/messages",profile:"/account",
} as const;
export type MainDockTab=keyof typeof mainDockRoutes;

export const mainDockDestinations=[
  {id:"home",label:"Home",icon:"home-outline",active:"home"},
  {id:"explore",label:"Search & Explore",icon:"search-outline",active:"search"},
  {id:"camera",label:"HoopCam",icon:"camera-outline",active:"camera"},
  {id:"messages",label:"HoopChat",icon:"chatbubble-ellipses-outline",active:"chatbubble-ellipses"},
  {id:"profile",label:"Profile",icon:"person-outline",active:"person"},
] as const satisfies ReadonlyArray<{id:MainDockTab;label:string;icon:string;active:string}>;

export function mainDockSelection(path:string):MainDockTab|null{
  if(path===mainDockRoutes.camera)return "camera";
  if(/^(\/messages)(\/|$)/.test(path))return "messages";
  if(/^\/(search|teams|womens|players|coaches|leagues)(\/|$)/.test(path))return "explore";
  if(/^\/(account|settings|appearance|connections|membership)(\/|$)/.test(path))return "profile";
  if(/^\/(dashboard|feed|fan-feed|feed-welcome|hoopgroups|team-hub|fan-live|player-market)(\/|$)/.test(path))return "home";
  return null;
}
export function hideMainDock(path:string){
  return /^(\/account\/(highlight-camera|verification-video|edit)|\/reels|\/fan-live\/room|\/sign-in|\/sign-up|\/forgot-password|\/reset-password|\/auth|\/choose-username|\/legal|\/link-unavailable|\/pre-sign)(\/|$)/.test(path)||path==="/";
}
