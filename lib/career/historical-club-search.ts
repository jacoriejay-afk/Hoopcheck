import { parseCareerSeason } from "./claim-input";
export type HistoricalClubSearch = { name: string; season: ReturnType<typeof parseCareerSeason> & object; basketballType: "mens" | "womens"; offset?:number; country?:string; league?:string };
export function historicalClubSearch(params: URLSearchParams, nowYear: number): HistoricalClubSearch | null {
 if(["q","season","basketballType","offset","country","league"].some(key=>params.getAll(key).length>1))return null;
 const page=params.get("offset");
 if(page!==null&&(!/^(0|[1-9][0-9]{0,3})$/.test(page)||Number(page)>3000||Number(page)%historicalClubResultLimit!==0))return null;
 const name = (params.get("q") || "").trim();
 const season = parseCareerSeason(params.get("season"), nowYear);
 const basketballType = params.get("basketballType");
 // Require a literal search, rather than allow user-supplied wildcard filters.
 if (name.length < 2 || name.length > 100 || /[%_*\\\x00-\x1f\x7f]/.test(name) || !season || (basketballType !== "mens" && basketballType !== "womens")) return null;
 const country=(params.get("country")??"").trim(),league=(params.get("league")??"").trim();
 if(country.length>100||league.length>160||/[%_*\\\x00-\x1f\x7f]/.test(country+league))return null;
 return {name,season,basketballType,...(page===null?{}:{offset:Number(page)}),...(country?{country}:{}),...(league?{league}:{})};
}
export const historicalClubFields = "id,team_id,womens_team_id,season_start_year,season_end_year,historical_name,historical_league,historical_division,historical_country,club_state";
export const historicalClubResultLimit = 30;
