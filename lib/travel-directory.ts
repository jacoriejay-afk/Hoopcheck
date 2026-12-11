import type {SupabaseClient} from "@supabase/supabase-js";
import {countryFlag} from "./countryFlag";
export const travelKinds=["mens-teams","womens-teams","mens-leagues","womens-leagues"] as const;
export type TravelKind=typeof travelKinds[number];
export const TRAVEL_PAGE=40;
export function travelTarget(kind:TravelKind){
 switch(kind){
 case "mens-teams":return {table:"teams",path:"/teams/",mens:true} as const;
 case "womens-teams":return {table:"womens_teams",path:"/womens/",mens:false} as const;
 case "mens-leagues":return {table:"leagues",path:"/leagues/",mens:true} as const;
 case "womens-leagues":return {table:"womens_leagues",path:"/womens/leagues/",mens:false} as const;
 default:throw Error("Invalid directory");
 }
}
export function travelLabels(code:string,labels:readonly string[]){
 if(!/^[A-Z]{2}$/.test(code))return [];
 const flag=countryFlag(code);
 return flag?[...new Set(labels.filter(label=>typeof label==="string"&&label.trim()&&label.length<=200&&countryFlag(label)===flag))].sort((a,b)=>a.localeCompare(b)):[];
}
export type TravelRow={id:string;name:string;country:string};
export function parseTravelPage(data:unknown,country:string){
 if(!country.trim()||!Array.isArray(data)||data.length>TRAVEL_PAGE+1)throw Error("Invalid directory receipt");
 const ids=new Set<string>(),rows:TravelRow[]=[];
 for(const row of data){
  if(!row||typeof row.id!=="string"||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id)||ids.has(row.id.toLowerCase())||typeof row.name!=="string"||!row.name.trim()||row.country!==country)throw Error("Invalid directory receipt");
  ids.add(row.id.toLowerCase());rows.push({id:row.id,name:row.name,country});
 }
 return {rows:rows.slice(0,TRAVEL_PAGE),hasMore:rows.length>TRAVEL_PAGE};
}
export async function readTravelLabels(client:SupabaseClient,kind:TravelKind,code:string,signal:AbortSignal){
 const target=travelTarget(kind),labels:string[]=[];
 let complete=false;
 for(let offset=0;offset<5000;offset+=500){
  if(signal.aborted)throw Error("Directory request cancelled");
  let query=client.from(target.table).select("id,country").eq("active",true);
  if(target.mens)query=query.eq("basketball_type","mens");
  const result=await query.order("id").range(offset,offset+499).abortSignal(signal);
  if(signal.aborted||result.error||!Array.isArray(result.data)||result.data.length>500)throw Error("Directory unavailable");
  for(const row of result.data)if(typeof row.country==="string")labels.push(row.country);
  if(result.data.length<500){complete=true;break;}
 }
 return {labels:travelLabels(code,labels),complete};
}
export async function readTravelPage(client:SupabaseClient,kind:TravelKind,country:string,offset:number,signal:AbortSignal){
 if(signal.aborted||!Number.isSafeInteger(offset)||offset<0||offset>4960||offset%TRAVEL_PAGE!==0)throw Error("Invalid directory page");
 const target=travelTarget(kind);
 let query=client.from(target.table).select("id,name,country").eq("active",true).eq("country",country);
 if(target.mens)query=query.eq("basketball_type","mens");
 const result=await query.order("name").order("id").range(offset,offset+TRAVEL_PAGE).abortSignal(signal);
 if(signal.aborted||result.error)throw Error("Directory unavailable");
 const page=parseTravelPage(result.data,country);
 return {...page,hasMore:page.hasMore&&offset<4960};
}
