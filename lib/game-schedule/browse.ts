/** UI-only helpers. Canonical competition/team identities come from stored fixtures. */
export function followsFixture(
  game: { team_id: string; opponent_team_id: string | null },
  followed: ReadonlySet<string>,
) {
  return followed.has(game.team_id) || Boolean(game.opponent_team_id && followed.has(game.opponent_team_id));
}

export function scheduleLabels(
  game: { country?: string | null; league_name?: string | null },
  home?: { country?: string | null; league_name?: string | null },
) {
  return {country:game.country?.trim()||home?.country?.trim()||"",league:game.league_name?.trim()||home?.league_name?.trim()||""};
}

/** Counts describe selectable fixtures within the active time/followed/country window. */
export function scheduleFacetCounts(rows: readonly { country:string; league:string }[], country:string, locale?:string) {
  const countries=new Map<string,number>(), leagues=new Map<string,number>();
  for(const row of rows){
    if(row.country) countries.set(row.country,(countries.get(row.country)??0)+1);
    if(row.league&&(!country||row.country===country)) leagues.set(row.league,(leagues.get(row.league)??0)+1);
  }
  const rank=(counts:Map<string,number>)=>[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],locale));
  return {countries:rank(countries),leagues:rank(leagues)};
}

export function scheduleSearchKey(value:string,locale?:string){
  return value.trim().toLocaleLowerCase(locale).normalize("NFD").replace(/\p{Mark}/gu,"");
}

/** Past headings are real viewer-local date labels, never countdown buckets. */
export function schedulePastDay(value:string|null,locale?:string){
  const ms=value?Date.parse(value):NaN;
  if(!Number.isFinite(ms))return "";
  return new Intl.DateTimeFormat(locale,{weekday:"short",month:"short",day:"numeric",year:"numeric"}).format(ms);
}
