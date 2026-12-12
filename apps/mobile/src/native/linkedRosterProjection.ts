/** Shared projection of public self-linked profiles, not verified roster or transfer evidence. */
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const linkedRosterPageSize=100;
export type LinkedRosterTable="teams"|"womens_teams";
export function linkedRosterField(table:LinkedRosterTable){
 if(table==="teams")return "selected_team_id";
 if(table==="womens_teams")return "selected_womens_team_id";
 throw Error("Invalid roster directory.");
}
export function linkedRosterRange(page:number){
 if(!Number.isSafeInteger(page)||page<0||page>100)throw Error("Invalid roster page.");
 const start=page*linkedRosterPageSize;return {start,end:start+linkedRosterPageSize};
}
const clean=(value:unknown,max:number)=>typeof value==="string"?value.trim().slice(0,max)||null:null;
export function projectLinkedRoster(rows:unknown,table:LinkedRosterTable,teamId:string){
 const field=linkedRosterField(table);
 if(!uuid.test(teamId)||!Array.isArray(rows)||rows.length>linkedRosterPageSize+1)throw Error("Roster research could not load.");
 const seen=new Set<string>(),players:{id:string;name:string;position:string|null}[]=[];
 for(const row of rows){
  if(!row||typeof row.id!=="string"||!uuid.test(row.id)||seen.has(row.id.toLowerCase())||row.account_type!=="player"||row.profile_visibility!=="public"||row[field]!==teamId)throw Error("Unexpected roster response.");
  seen.add(row.id.toLowerCase());players.push({id:row.id,name:clean(row.display_name,100)||clean(row.username,100)||"HoopCheck player",position:clean(row.position,50)});
 }
 return {players:players.slice(0,linkedRosterPageSize),limited:players.length>linkedRosterPageSize};
}
