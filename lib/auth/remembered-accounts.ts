export const accountPickerKey="hoopcheck.remembered-emails.v1";
export function parseRememberedEmails(value:string|null):string[]{
 try{const rows:unknown=JSON.parse(value||"[]");return Array.isArray(rows)?Array.from(new Set(rows.filter((v):v is string=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)))).slice(0,5):[];}catch{return [];}
}
export function rememberEmail(current:string[], email:string){return parseRememberedEmails(JSON.stringify([email.trim().toLowerCase(),...current]));}
