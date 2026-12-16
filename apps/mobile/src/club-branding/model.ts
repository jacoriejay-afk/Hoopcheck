export const clubStyles=["courtside","baseline","hardwood"] as const;
export type ClubStyle=typeof clubStyles[number];
export type ClubDirectory="men"|"women";
export const clubCoverMaxBytes=98304;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validClubBrandId(id:unknown):id is string{return typeof id==="string"&&uuid.test(id);}
export function validClubDirectory(value:unknown):value is ClubDirectory{return value==="men"||value==="women";}
export type ClubBranding={revision:string|null;style:ClubStyle;intro:string;hasCover:boolean;canEdit:boolean};
export function parseClubBranding(value:unknown):ClubBranding|null{
 if(!value||typeof value!=="object")return null;
 const v=value as Record<string,unknown>;
 if(!(v.revision===null||validClubBrandId(v.revision))||!clubStyles.includes(v.style as ClubStyle)||typeof v.intro!=="string"||[...v.intro].length>280||typeof v.hasCover!=="boolean"||typeof v.canEdit!=="boolean")return null;
 if(v.hasCover&&v.revision===null)return null;
 return {revision:v.revision,style:v.style as ClubStyle,intro:v.intro,hasCover:v.hasCover,canEdit:v.canEdit};
}
