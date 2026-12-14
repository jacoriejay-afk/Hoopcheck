export const chatPalettes = ["classic", "courtside", "slate"] as const;
export type ChatPalette = typeof chatPalettes[number];
export type ChatAppearance = { palette: ChatPalette; compact: boolean };
export const defaultChatAppearance: ChatAppearance = { palette:"classic", compact:false };
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function chatAppearanceKey(owner: string | null | undefined, thread: string | null | undefined) {
  return owner && thread && uuid.test(owner) && uuid.test(thread)
    ? `hoopcheck:chat-appearance:v1:${owner}:${thread}` : null;
}
export function readChatAppearance(raw:string|null):ChatAppearance {
  try {
    const data=JSON.parse(raw||"null");
    if(data && chatPalettes.includes(data.palette) && typeof data.compact==="boolean")return {palette:data.palette,compact:data.compact};
  } catch { /* Ignore old or malformed preferences. */ }
  return defaultChatAppearance;
}
export function chatAppearanceColors(palette:ChatPalette,dark:boolean) {
  if(palette==="courtside")return {canvas:dark?"#1B1210":"#FFF2E8",out:"#87310C",outInk:"#FFF7F0",outMeta:"#FFE1CD"};
  if(palette==="slate")return dark
    ? {canvas:"#111821",out:"#314765",outInk:"#F7FAFF",outMeta:"#E0EAF8"}
    : {canvas:"#EDF2F7",out:"#345070",outInk:"#FFFFFF",outMeta:"#E5EFF9"};
  return null;
}
