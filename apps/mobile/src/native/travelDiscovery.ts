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
