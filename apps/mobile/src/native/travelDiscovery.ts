import {countryFlag} from "../countryFlag";
export const travelDirectoryKinds = ["mens-teams","womens-teams","mens-leagues","womens-leagues"] as const;
export type TravelDirectoryKind = typeof travelDirectoryKinds[number];
export function matchingTravelLabels(countryCode:string,labels:readonly string[]):string[]{
 if(!/^[A-Z]{2}$/.test(countryCode))return [];
 const flag=countryFlag(countryCode);
 if(!flag)return [];
 return [...new Set(labels.filter(label=>typeof label==="string"&&label.trim().length>0&&label.length<=200&&countryFlag(label)===flag))].sort((a,b)=>a.localeCompare(b));
}
export function travelDirectorySelection(kind:TravelDirectoryKind){
 return {women:kind.startsWith("womens-"),league:kind.endsWith("-leagues")};
}

export type TravelDirectoryRow={id:string;name:string;country:string};
/** Validate the entire scoped page, including the lookahead row, before
 * publishing any result or advancing pagination. Never silently drop rows. */
export function parseTravelDirectoryPage(value:unknown,country:string,pageSize:number){
 if(!country.trim()||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100||!Array.isArray(value)||value.length>pageSize+1)throw Error("Invalid travel directory page.");
 const seen=new Set<string>();
 const rows:TravelDirectoryRow[]=[];
 for(const item of value){
  if(!item||typeof item!=="object"||Array.isArray(item))throw Error("Invalid travel directory row.");
  const row=item as Record<string,unknown>;
  if(typeof row.id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id)||seen.has(row.id.toLowerCase())||typeof row.name!=="string"||!row.name.trim()||row.country!==country)throw Error("Invalid travel directory row.");
  seen.add(row.id.toLowerCase());
  rows.push({id:row.id,name:row.name,country});
 }
 return {rows:rows.slice(0,pageSize),hasMore:rows.length>pageSize};
}
