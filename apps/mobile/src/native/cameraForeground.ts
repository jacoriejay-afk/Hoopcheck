import { AppState } from "react-native";

export function waitForPhotoForeground(allowed:()=>boolean){
  if(!allowed())return Promise.reject(Error("Photo selection is no longer active."));
  if(AppState.currentState==="active")return Promise.resolve();
  return new Promise<void>((resolve,reject)=>{
    let done=false;
    const finish=(ok:boolean)=>{
      if(done)return;
      done=true;clearTimeout(deadline);listener.remove();
      if(ok&&allowed())resolve();else reject(Error("Return to HoopCam to use this photo."));
    };
    const listener=AppState.addEventListener("change",status=>{if(status==="active")finish(true);});
    const deadline=setTimeout(()=>finish(false),4500);
    if(AppState.currentState==="active")finish(true);
  });
}
