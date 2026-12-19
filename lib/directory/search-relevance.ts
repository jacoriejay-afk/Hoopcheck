/** Deterministic, local ranking. Never grants access or fetches private records. */
export function normalizeSearch(value:string){
 return value.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
}
const aliases:Record<string,string[]> = {
 "hoopfeed":["feed","posts","social media","comments","likes","checks","discussion"],
 "hoopchat":["dm","dms","direct messages","inbox","chat","messages","message requests"],
 "hoopgroups":["groups","community","discussion","fan clubs"],
 "creator studio reels":["my reel submissions","reel submissions","video submission status","reel review status"],
 "travel mode":["travel","country preference","basketball abroad","discover by country"],
 "hoopreels":["reels","videos","short clips","highlights"],
 "hoopcam":["camera","record video","capture","photos","highlights"],
 "game schedule":["games","fixtures","matchups","tip off","upcoming games","calendar"],
 "membership":["subscription","subscriptions","pricing","prices","billing","upgrade","premium","pro","restore purchases"],
 "privacy center":["privacy","delete account","data export","download data"],
 "support":["help","faq","hoopbot","contact support"],
 "faq hoopbot":["help","faq","hoopbot","support"],
 "alerts":["notifications","push","reminders"],
 "alerts notifications":["notifications","push","reminders"],
 "pre sign check":["contracts","offers","signing","club reliability"],
 "career passport":["career","resume","cv","basketball history"],
 "private career history":["career history","claims","career timeline"],
 "career history claims":["career history","claims","career timeline"],
 "player market":["recruitment","jobs","opportunities","tryouts"],
 "coach placement":["coach jobs","coaching opportunities"],
 "team hq":["club manager","team management","roster"],
 "fan hq":["fan hub","my teams","favorites"],
 "settings":["preferences","appearance","theme","language"],
 "edit profile":["change name","profile picture","avatar","bio"],
 "security":["password","mfa","two factor","authentication"],
 "watchlist":["saved","bookmarks","favorites"],
 "professional teams":["teams","clubs","mens teams"],
 "women s basketball":["women","womens teams","women s teams"],
 "find players":["players","athletes","people"],
 "leagues competitions":["leagues","competitions","tournaments"],
 "basketball creators":["creators","media","content creators"],
 "profile account":["profile","account","settings"],
};
export function searchAliases(title:string){return aliases[normalizeSearch(title)]??[];}
export function searchScore(query:string,primary:string[],secondary:string[]=[]){
 const q=normalizeSearch(query); if(!q)return 0;
 const direct=primary.map(normalizeSearch).filter(Boolean), other=secondary.map(normalizeSearch).filter(Boolean);
 const words=q.split(" ");
 if(direct.some(v=>v===q))return 100;
 if(direct.some(v=>v.startsWith(q)))return 85;
 if(direct.some(v=>words.every(w=>v.split(" ").some(token=>token.startsWith(w)))))return 75;
 if(direct.some(v=>v.includes(q)))return 65;
 if(other.some(v=>v===q))return 60;
 if(other.some(v=>v.startsWith(q)))return 55;
 if(other.some(v=>v.includes(q)))return 45;
 const all=[...direct,...other].join(" ").split(" ");
 return words.every(w=>all.some(token=>token.startsWith(w)))?35:0;
}
export function rankSearch<T>(items:readonly T[],query:string,fields:(item:T)=>{primary:string[];secondary?:string[]},onlyMatches=false):T[]{
 return items.map((item,index)=>{const {primary,secondary}=fields(item);return {item,index,score:searchScore(query,primary,secondary)};})
 .filter(row=>!onlyMatches||row.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).map(row=>row.item);
}
