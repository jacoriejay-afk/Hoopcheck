export const overviewClubId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const clubOverviewMax=20;
export type ClubOverviewRow={id:string;name:string;fanMembers:number|null;publishedWeek:number|null;pendingJoins:number|null;openReports:number|null};
export function overviewClubIds(rows:readonly {entity_id:unknown}[]):string[]|null{
 if(rows.length>clubOverviewMax||rows.some(row=>typeof row.entity_id!=="string"||!overviewClubId.test(row.entity_id)))return null;
 return [...new Set(rows.map(row=>String(row.entity_id).toLowerCase()))].sort();
}
export function overviewCount(value:unknown):number|null{
 if(typeof value!=="number"&&(typeof value!=="string"||!/^\d{1,10}$/.test(value)))return null;
 const n=Number(value);
 return Number.isSafeInteger(n)&&n>=0?n:null;
}
export function parseClubOverview(input:unknown,owner:string):ClubOverviewRow[]|null{
 if(!input||typeof input!=="object"||!("ownerId" in input)||input.ownerId!==owner||!("clubs" in input)||!Array.isArray(input.clubs)||input.clubs.length>clubOverviewMax)return null;
 const used=new Set<string>();
 const clubs:ClubOverviewRow[]=[];
 for(const value of input.clubs){
  if(!value||typeof value!=="object"||Object.keys(value).length!==6||typeof value.id!=="string"||!overviewClubId.test(value.id)||used.has(value.id)||typeof value.name!=="string"||!value.name.trim()||value.name.length>150)return null;
  used.add(value.id);
  const counts=[value.fanMembers,value.publishedWeek,value.pendingJoins,value.openReports];
  if(counts.some(n=>n!==null&&(typeof n!=="number"||overviewCount(n)===null)))return null;
  clubs.push({id:value.id,name:value.name,fanMembers:value.fanMembers,publishedWeek:value.publishedWeek,pendingJoins:value.pendingJoins,openReports:value.openReports});
 }
 return clubs;
}
