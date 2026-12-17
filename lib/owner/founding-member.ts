/** Cohort decision uses only verified Auth creation time and the frozen cutoff.
 * Never trust profile metadata or use this recognition for billing or verification.
 */
export const FOUNDER_ACCOUNT_CUTOFF_UTC = "2026-12-17T07:04:32Z";
const iso=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/;
function timestamp(value:unknown){
 if(typeof value!=="string")return null;
 const parts=iso.exec(value.replace(/\+00:00$/,"Z"));
 if(!parts)return null;
 const fraction=(parts[2]??"").padEnd(6,"0");
 const canonical=parts[1]+"."+fraction.slice(0,3)+"Z";
 const ms=Date.parse(canonical);
 return Number.isFinite(ms)&&new Date(ms).toISOString()===canonical
   ? BigInt(ms)*BigInt(1000)+BigInt(fraction.slice(3))
   : null;
}
export function foundingMemberEligible({enabled,cutoff,createdAt,confirmed,now,inclusive=false}:{enabled:boolean;cutoff:unknown;createdAt:unknown;confirmed:boolean;now:number;inclusive?:boolean}){
 if(!enabled||!confirmed||!Number.isFinite(now)||!Number.isInteger(now))return false;
 const boundary=timestamp(cutoff),created=timestamp(createdAt),present=BigInt(now)*BigInt(1000);
 return boundary!==null&&created!==null&&boundary<=present&&created<=present&&(inclusive?created<=boundary:created<boundary);
}
