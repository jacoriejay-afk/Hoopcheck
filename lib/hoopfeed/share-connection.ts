const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const roles=new Set(["player","fan","coach","agent","scout","manager","club_admin"]);
/** A person row from the signed following list; never a team, request, or inferred identity. */
export function eligibleShareConnection(row:Record<string,unknown>,owner:string,canonical:boolean):boolean{
  if(typeof row.id!=="string"||!uuid.test(row.id)||row.id===owner||row.target_id!==row.id)return false;
  if(!canonical)return row.target_type==="player"||row.target_type==="fan";
  return ["player","fan","account"].includes(String(row.target_type))&&typeof row.account_type==="string"&&roles.has(row.account_type);
}
export function canonicalShareReceipt(value:unknown):boolean{
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const r=value as Record<string,unknown>;
  return r.enabled===true&&r.status==="ok"&&r.relationship==="following"&&r.content_allowed===true&&(r.target_mode==="public"||r.target_mode==="private");
}
