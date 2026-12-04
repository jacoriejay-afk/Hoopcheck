import Svg, { Circle, Path, Rect } from "react-native-svg";

export type ArenaIconName = "home" | "feed" | "search" | "alerts" | "account" | "teams" | "live" | "groups" | "chat" | "leagues" | "camera" | "menu" | "verification" | "pre-sign";
/** Small, authored vector symbols: shared 24-unit grid, rounded stroke ends,
 * consistent optical weight. These are interface icons, not replacement logos. */
export function ArenaIcon({ name, color, size = 24, active = false }: { name: ArenaIconName; color: string; size?: number; active?: boolean }) {
  const line = { stroke: color, strokeWidth: active ? 2.2 : 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" as const };
  const art = {
    home: <><Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" {...line}/><Path d="M9 21v-6h6v6" {...line}/></>,
    feed: <><Circle cx={12} cy={12} r={9} {...line}/><Path d="M3.5 9c6 0 11-2 14.5-4M6 19.3c1-6 5-11 10-14M3.5 14.5c6-1 11 1 14 5M14 3.3c-1 7 2 13 6.7 15" {...line}/></>,
    search: <><Circle cx={12} cy={12} r={9} {...line}/><Path d="m15.8 8.2-2.1 5.5-5.5 2.1 2.1-5.5Z" {...line} fill={active?color:"none"}/></>,
    alerts: <><Path d="M5.5 9a6.5 6.5 0 0 1 13 0c0 6 1.2 7.5 2 8H3.5c.8-.5 2-2 2-8ZM10 21h4" {...line}/><Path d="M12 2v.5" {...line}/></>,
    account: <><Circle cx={12} cy={7.8} r={3.5} {...line}/><Path d="M4 21v-1.5a8 8 0 0 1 16 0V21Z" {...line}/></>,
    teams: <><Path d="m12 3 8 3.5v5.8c0 4.5-3.2 7.1-8 9.2-4.8-2.1-8-4.7-8-9.2V6.5Z" {...line}/><Path d="m8.3 12 2.4 2.4 5-5" {...line}/></>,
    live: <><Circle cx={12} cy={12} r={2.5} fill={color}/><Path d="M7.5 7a7 7 0 0 0 0 10M16.5 7a7 7 0 0 1 0 10M4.5 4a11 11 0 0 0 0 16M19.5 4a11 11 0 0 1 0 16" {...line}/></>,
    groups: <><Circle cx={9} cy={7.5} r={3} {...line}/><Path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4.8a3 3 0 0 1 0 5.7M17 13a5 5 0 0 1 4 5v2" {...line}/></>,
    chat: <><Path d="M4 4h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-9l-6 3v-3H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" {...line}/><Path d="M7 9h10M7 13h7" {...line}/></>,
    leagues: <><Path d="M8 3h8v7a4 4 0 0 1-8 0ZM8 5H4v3a4 4 0 0 0 4 4M16 5h4v3a4 4 0 0 1-4 4M12 14v6M8 21h8" {...line}/></>,
    camera: <><Rect x={3} y={6} width={18} height={14} rx={3} {...line}/><Path d="m8 6 1.5-3h5L16 6" {...line}/><Circle cx={12} cy={13} r={3.5} {...line}/></>,
    verification: <><Path d="M12 2.5 20.5 7v7.2L12 21.5 3.5 14.2V7Z" {...line}/><Path d="m8 12 2.5 2.5 5.5-5.5" {...line}/></>,
    "pre-sign": <><Rect x={5} y={5} width={14} height={16} rx={2} {...line}/><Rect x={9} y={2.5} width={6} height={5} rx={1.5} fill={color}/><Path d="m8 12 1.5 1.5 2-2M13 12h3M8 17h8" {...line}/></>,
    menu: <Path d="M4 7h16M4 12h16M4 17h10" {...line}/>,
  };
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false} importantForAccessibility="no-hide-descendants">{art[name]}</Svg>;
}
