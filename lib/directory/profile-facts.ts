type Website = {website?: string | null};
type Club = Website & {league_name?: string | null; city?: string | null; country?: string | null};
type League = Website & {level?: string | null; season?: string | null; country?: string | null};
const recorded = (value?: string | null) => typeof value==="string" ? value.trim() || null : null;

/** Display only a recorded HTTPS website; unknown and unsafe URLs stay unlisted. */
export function directoryWebsite(value?: string | null) {
 const raw=recorded(value);
 if(!raw||raw.length>2048||!/^https:\/\//i.test(raw)||/[\s\\]/.test(raw))return null;
 try{
  const url=new URL(raw);
  return url.protocol==="https:"&&url.hostname&&!url.username&&!url.password?url.href:null;
 }catch{return null;}
}
const websiteHost=(value?: string | null)=>{
 const url=directoryWebsite(value);
 return url?new URL(url).hostname:null;
};
export function directoryClubFacts(club: Club) {
 return [
  {label:"League",value:recorded(club.league_name)},
  {label:"Location",value:[recorded(club.city),recorded(club.country)].filter(Boolean).join(", ")||null},
  {label:"Website",value:websiteHost(club.website)},
 ];
}
export function directoryLeagueFacts(league: League) {
 return [
  {label:"Competition level",value:recorded(league.level)},
  {label:"Season",value:recorded(league.season)},
  {label:"Country",value:recorded(league.country)},
  {label:"Website",value:websiteHost(league.website)},
 ];
}
export function directoryLeagueId(id?: string | null) {
 return typeof id==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)?id:null;
}
export function directoryLeagueHref(side:"men"|"women",id?: string | null) {
 const valid=directoryLeagueId(id);
 return valid?(side==="women"?"/womens/leagues/":"/leagues/")+valid:null;
}
