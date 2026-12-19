const routes = new Map<string,string>([
 ["/","/"], ["/pre-sign","/pre-sign"], ["/teams","/teams"], ["/leagues","/leagues"],
 ["/womens","/womens"], ["/players","/players"], ["/search","/search"], ["/feed","/feed"],
 ["/hoopgroups","/hoopgroups"], ["/reels","/reels"], ["/player-market","/player-market"]
]);
const publicResearchDetail = /^\/(teams|leagues|womens|players)\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Established page_view only. Never return a raw identifier, private route, query or fragment. */
export function canonicalAnalyticsWebView(pathname:unknown):string|null {
 if(typeof pathname!=="string"||pathname.length>96||!pathname.startsWith("/")||/[?#%\\\s]/.test(pathname))return null;
 const normalized=pathname.length>1&&pathname.endsWith("/")?pathname.slice(0,-1):pathname;
 const known=routes.get(normalized);
 if(known)return known;
 const detail=publicResearchDetail.exec(normalized);
 return detail?("/"+detail[1].toLowerCase()):null;
}
