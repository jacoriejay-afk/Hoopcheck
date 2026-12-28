// Disconnected pure shape verifier for the Free-only architecture. It does
// not call whoami, does not prove a plan, and is not imported by any worker.
const required=['video:read','video:write','robots:read','robots:write'];
export function matchesFreeMuxIdentity(data,{org='02ggfl',env='82rt25',envName,expectedPermissions=required}={}){
 if(!Array.isArray(expectedPermissions)||expectedPermissions.length>16||new Set(expectedPermissions).size!==expectedPermissions.length||
  !expectedPermissions.every(x=>typeof x==='string'&&/^[a-z]+:(?:read|write)$/.test(x))||!required.every(x=>expectedPermissions.includes(x)))return false;
 if(typeof envName!=='string'||!envName||envName.trim()!==envName||envName==='HoopCheck Test')return false;
 if(org!=='02ggfl'||env!=='82rt25')return false;
 if(typeof data!=='object'||data===null||Array.isArray(data))return false;
 const p=data.permissions;
 return data.organization_id===org&&data.organization_name==='HoopCheck'&&data.environment_id===env&&
  data.environment_name===envName&&data.environment_type==='production'&&Array.isArray(p)&&p.length===expectedPermissions.length&&
  new Set(p).size===p.length&&expectedPermissions.every(x=>p.includes(x));
}
