// Pure request boundary for a future authenticated adapter. No DB access or credentials.
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const str=(x,min,max)=>typeof x==="string"&&x.length<=max&&x.trim().length>=min;
const offset=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000;
const bool=x=>typeof x==="boolean";
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(Date.parse(x+"T00:00:00Z")).toISOString().slice(0,10)===x;
const timestamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)&&date(x.slice(0,10))&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x.replace(/Z$/,x.includes(".")?"Z":".000Z");
const division=x=>["all","mens","womens"].includes(x);
const spec={
 discover:{position:x=>str(x,0,40),region:x=>str(x,0,80),offset},
 discover_division:{position:x=>str(x,0,40),region:x=>str(x,0,80),offset,division},
 jobs_division:{position:x=>str(x,0,40),offset,division},
 scout_players:{position:x=>str(x,0,40),region:x=>str(x,0,80),availableBy:x=>x===null||date(x),offset},
 my_board:{offset},
 jobs:{position:x=>str(x,0,40),offset},
 my_applications:{},
 set_availability:{days:x=>Number.isSafeInteger(x)&&x>=0&&x<=90,regions:x=>Array.isArray(x)&&x.length<=12&&x.every(v=>str(v,1,80)),from:x=>x===null||date(x)},
 apply:{jobId:uuid,shareConsent:x=>x===true},
 withdraw:{applicationId:uuid},
 save_job:{jobId:uuid,save:bool},
 save_player:{playerId:uuid,save:bool},
 recruiter_teams:{},
 recruiter_jobs:{offset},
 recruiter_applicants:{jobId:uuid,offset},
 draft_job:{teamId:uuid,title:x=>str(x,3,120),position:x=>str(x,1,40),description:x=>str(x,1,4000),deadline:timestamp},
 close_job:{jobId:uuid,filled:bool},
 recruiter_transition:{applicationId:uuid,status:x=>["viewed","shortlisted","closed"].includes(x)},
 my_alert_preferences:{},
 set_alert_preferences:{enabled:bool,position:x=>str(x,0,40),country:x=>str(x,0,80)},
 my_matching_alerts:{offset},
 dismiss_alert:{jobId:uuid},
 set_publish_opt_in:{publish:bool}
};
const playerOnly=new Set(["my_applications","set_availability","apply","withdraw","my_alert_preferences","set_alert_preferences","my_matching_alerts","dismiss_alert"]);
const recruiterOnly=new Set(["my_board","scout_players","save_player","recruiter_teams","recruiter_jobs","recruiter_applicants","draft_job","close_job","recruiter_transition","set_publish_opt_in"]);
export function parseMarketOperation(input){
 if(!input||typeof input!=="object"||Array.isArray(input)||!Object.hasOwn(input,"action")||typeof input.action!=="string"||!Object.hasOwn(spec,input.action))return null;
 const fields=spec[input.action],keys=Object.keys(input);
 if(keys.length!==Object.keys(fields).length+1||Object.keys(fields).some(key=>!Object.hasOwn(input,key)||!fields[key](input[key])))return null;
 if(input.action==="set_availability"&&(input.days===0?(input.from!==null||input.regions.length!==0):input.from===null))return null;
 return Object.fromEntries([["action",input.action],...Object.keys(fields).map(key=>[key,input[key]])]);
}
// Role comes ONLY from an authenticated server-side profile lookup. This is not a DB authorization check.
export function marketRoleAllows(role,action){
 if(typeof action!=="string"||!Object.hasOwn(spec,action))return false;
 const recruiter=["coach","agent","scout","manager"].includes(role);
 if(!recruiter&&role!=="player")return false;
 if(playerOnly.has(action))return role==="player";
 if(recruiterOnly.has(action))return recruiter;
 return true;
}
export function marketMutationSucceeded(action,result){
 if(["withdraw","close_job","recruiter_transition","dismiss_alert"].includes(action))return result===true;
 if(["apply","draft_job"].includes(action))return uuid(result);
 if(["set_availability","save_job","save_player","set_alert_preferences","set_publish_opt_in"].includes(action))return result===null;
 return false;
}
