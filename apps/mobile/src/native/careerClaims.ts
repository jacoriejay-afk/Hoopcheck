export const nativeCareerClaimsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED==="true";
export type Club={id:string;team_id:string|null;womens_team_id:string|null;historical_name:string;historical_league:string;historical_division:string|null;historical_country:string;club_state:string};
export type HistoricalClubLabel={name:string;league:string;division:string|null;country:string};
export type Claim={id:string;start_date?:string|null;end_date?:string|null;season_start_year:number;season_end_year:number;verification_status:string;team_id:string|null;womens_team_id:string|null;historicalClub?:HistoricalClubLabel|null};
export type MissingClub={id:string;historical_name:string;season_start_year:number;season_end_year:number;status:string};
export type History={claims:Claim[];missingClubs:MissingClub[];hasMore:boolean};
export function careerRequestUrl(origin:string,path:"claims"|"historical-clubs",query?:URLSearchParams){
 const u=new URL(origin);
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash)throw Error("Invalid career service configuration.");
 u.pathname="/api/career/"+path;
 if(query)u.search=query.toString();
 return u.toString();
}
export async function requestCareer<T>(origin:string,token:string,path:"claims"|"historical-clubs",options:{query?:URLSearchParams;body?:object;signal?:AbortSignal}={},request:typeof fetch=fetch):Promise<T>{
 if(!token||token.length>16384||/\s/.test(token)||options.signal?.aborted)throw Error("Sign in to manage career history.");
 const endpoint=careerRequestUrl(origin,path,options.query);
 const response=await request(endpoint,{method:options.body?"POST":"GET",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+token,...(options.body?{"Content-Type":"application/json"}:{})},...(options.body?{body:JSON.stringify(options.body)}:{}),signal:options.signal});
 if(!response.ok){const message=response.status===404?"Career history is not available on this server. Try again later.":response.status===409?"This claim already exists.":response.status===401||response.status===403?"Career history is not available to this session.":response.status===400?"Check your team and season details.":"Career history is unavailable. Try again.";throw Error(message);}
 if(response.redirected||response.url!==endpoint||options.signal?.aborted)throw Error("Career history is not available to this session.");
 const result=await response.json() as T;
 if(options.signal?.aborted)throw Error("Career history is not available to this session.");
 return result;
}

export function careerTimeline(rows:readonly Claim[]){
 return [...rows].sort((a,b)=>b.season_start_year-a.season_start_year||b.season_end_year-a.season_end_year).map(row=>{
  const club=row.historicalClub;
  const clean=(value:unknown)=>typeof value==="string"?value.trim():"";
  const season=row.season_start_year===row.season_end_year?String(row.season_start_year):row.season_start_year+"–"+row.season_end_year;
  const status=({pending:"Pending verification",verified:"Verified",rejected:"Rejected",revoked:"Verification revoked"} as Record<string,string>)[row.verification_status];
  return {id:row.id,name:clean(club?.name)||"Historical club name unavailable",detail:[season,row.womens_team_id?"Women’s":"Men’s",clean(club?.league),clean(club?.division),clean(club?.country)].filter(Boolean).join(" · "),status:typeof status==="string"?status:"Verification status unavailable"};
 });
}

// Private, bounded summary of separately verified historical claims only.
// Not identity proof, travel evidence, or a complete career when truncated.
export function verifiedCareerPassport(rows: readonly Claim[], partial: boolean) {
 const clubs = new Set<string>(), countries = new Map<string,string>(), records = new Set<string>();
 let unresolved = 0;
 const seen = new Set<string>();
 for (const row of rows) {
  if (row.verification_status !== "verified" || seen.has(row.id)) continue;
  seen.add(row.id);
  const id = row.team_id ?? row.womens_team_id;
  const country = typeof row.historicalClub?.country === "string" ? row.historicalClub.country.trim().replace(/\s+/g," ") : "";
  const name = typeof row.historicalClub?.name === "string" ? row.historicalClub.name.trim() : "";
  if (!id || Boolean(row.team_id) === Boolean(row.womens_team_id) || !name || !country || country.length > 100 ||
      !Number.isInteger(row.season_start_year) || !Number.isInteger(row.season_end_year) ||
      row.season_end_year < row.season_start_year || row.season_end_year > row.season_start_year + 1) { unresolved++; continue; }
  const club = (row.womens_team_id ? "womens:" : "mens:") + id.toLowerCase();
  clubs.add(club);
  records.add(club + ":" + row.season_start_year + ":" + row.season_end_year);
  const key = country.toLocaleLowerCase();
  if (!countries.has(key)) countries.set(key,country);
 }
 return { clubs: clubs.size, seasons: records.size, countries: [...countries.values()].sort((a,b)=>a.localeCompare(b)), unresolved, partial };
}
