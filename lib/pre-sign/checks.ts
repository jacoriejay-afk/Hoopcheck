export const preSignChecks=[
 {id:"identity",title:"Verify the club",detail:"Confirm the club, competition, country, and the person offering the contract.",href:"/teams",link:"Browse clubs"},
 {id:"reviews",title:"Read player experiences",detail:"Look for multiple published reviews and compare the details—not just the overall score.",href:"/reviews",link:"Explore reviews"},
 {id:"pay",title:"Ask about payment reliability",detail:"Check what players report about payment timing. Missing or low-sample data is not proof of reliability.",href:"/teams",link:"Research clubs"},
 {id:"roster",title:"Check roster movement",detail:"Look for confirmed arrivals and departures; distinguish club-listed updates from independent sources.",href:"/teams",link:"Explore team profiles"},
 {id:"contract",title:"Verify the offer in writing",detail:"Confirm salary, currency, dates, housing, travel, medical coverage, termination terms and dispute process.",href:"/directory",link:"Research the directory"},
 {id:"references",title:"Speak with former players",detail:"Independently verify at least two references and ask specific questions about daily operations.",href:"/players",link:"Find players"}
] as const;

export type PreSignTeam={directory:"men"|"women";id:string};
export function preSignTeam(directory:unknown,id:unknown):PreSignTeam|null{
 if((directory!=="men"&&directory!=="women")||typeof id!=="string"||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))return null;
 return {directory,id:id.toLowerCase()};
}
export function preSignTeamFromQuery(query:URLSearchParams){
 const directory=query.getAll("directory"),id=query.getAll("teamId");
 return directory.length===1&&id.length===1?preSignTeam(directory[0],id[0]):null;
}
export function preSignTeamPath(team:PreSignTeam){
 return (team.directory==="women"?"/womens/":"/teams/")+team.id;
}
export function preSignTeamHref(team:PreSignTeam){
 return "/pre-sign?"+new URLSearchParams({directory:team.directory,teamId:team.id}).toString();
}
export function preSignResearchHref(check:(typeof preSignChecks)[number],team:PreSignTeam|null){
 if(!team||check.id==="references"||check.id==="contract")return check.href;
 const path=preSignTeamPath(team);
 if(check.id==="reviews")return path+"#reviews";
 if(check.id==="pay")return path+(team.directory==="men"?"#pay-transparency":"#reviews");
 if(check.id==="roster")return path+"#roster";
 return path;
}
export function preSignChecklistKey(team:PreSignTeam|null){
 return "hc-presign-checks-v1"+(team?":"+team.directory+":"+team.id:"");
}
export function normalizePreSignProgress(value:unknown){
 return Array.isArray(value)?preSignChecks.map(c=>c.id).filter(id=>value.includes(id)):[];
}

/** Native navigation uses only known routes; missing native evidence remains a
 * clearly identified handoff to the existing first-party web evidence surface. */
export function preSignNativeResearch(check:(typeof preSignChecks)[number],team:PreSignTeam|null,womensRosterAvailable=false){
 const selected=team&&["identity","reviews","pay","roster"].includes(check.id);
 if(selected&&team){
  if(check.id==="pay"&&team.directory==="men"||check.id==="roster"&&team.directory==="women"&&!womensRosterAvailable){
   return {kind:"web" as const,url:"https://hoopcheck.online"+preSignResearchHref(check,team),label:check.id==="pay"?"Research payment reports on website":"Research roster on website"};
  }
  const label=check.id==="reviews"?"Read selected club reviews":check.id==="roster"?"Research selected club roster":check.id==="pay"?"Research available club reviews":"Open selected club";
  return {kind:"native" as const,destination:team.directory==="women"?{pathname:"/womens/[id]" as const,params:{id:team.id}}:{pathname:"/teams/[id]" as const,params:{id:team.id}},label};
 }
 return {kind:"native" as const,destination:check.href==="/players"?"/players" as const:check.href==="/directory"?"/search" as const:"/teams" as const,label:check.id==="reviews"?"Find club reviews":check.link};
}
