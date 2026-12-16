import {NATIVE2_ENABLED} from "../lib/native2/contracts";
export type PrivateCapturePurpose="highlight"|"verification";
export function privateCaptureAllowed(purpose:PrivateCapturePurpose,role:unknown,platform:string,cameraEnabled:boolean,flags= NATIVE2_ENABLED,paidMembership=false){
 if((platform!=="ios"&&platform!=="android")||!cameraEnabled)return false;
 if(purpose==="verification")return role==="player"&&flags.verificationVideo===true;
 return purpose==="highlight"&&paidMembership===true&&["player","fan","coach","agent","scout","manager","club_admin"].includes(String(role))&&flags.highlightCamera===true;
}

/** One local capture lease per camera opening. Late callbacks cannot adopt or close a newer capture. */
export function createCaptureEpoch(){
 let epoch=0;
 let active:number|null=null;
 return {
  begin(){active=++epoch;return active;},
  matches(value:number){return active!==null&&value===active;},
  invalidate(){active=null;},
 };
}
