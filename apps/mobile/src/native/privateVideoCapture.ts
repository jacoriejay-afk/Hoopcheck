import {NATIVE2_ENABLED} from "../lib/native2/contracts";
export type PrivateCapturePurpose="highlight"|"verification";
export function privateCaptureAllowed(purpose:PrivateCapturePurpose,role:unknown,platform:string,cameraEnabled:boolean,flags= NATIVE2_ENABLED){
 return role==="player"&&platform!=="web"&&cameraEnabled&&(purpose==="highlight"?flags.highlightCamera===true:purpose==="verification"?flags.verificationVideo===true:false);
}
