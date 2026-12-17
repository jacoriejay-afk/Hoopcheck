/**
 * One player lease for the private HoopCam editor across key and route changes.
 * File disposal waits until the current consumer has detached from native.
 */
export function createHoopCamPreviewLifetime() {
 let tail=Promise.resolve();
 const files=new Map<string,{readers:number;discard?:()=>void}>();
 function hold(uri:string){
  const slot=files.get(uri)??{readers:0};
  files.set(uri,slot);slot.readers++;
  let done=false;
  return ()=>{
   if(done)return;
   done=true;
   if(--slot.readers===0){files.delete(uri);slot.discard?.();}
  };
 }
 function discard(uri:string,remove:()=>void){
  const slot=files.get(uri);
  if(slot?.readers){slot.discard??=remove;return;}
  remove();
 }
 function run<T>(uri:string,open:(waitForDetach:Promise<void>)=>Promise<T>){
  const releaseFile=hold(uri);
  let detach!:()=>void;
  const detached=new Promise<void>(resolve=>{detach=resolve;});
  // Open the next native player only after the prior native replacement
  // has settled, its view has detached, and the old player has been released.
  const result=tail.then(()=>open(detached)).finally(releaseFile);
  tail=result.then(()=>undefined,()=>undefined);
  return {result,detach};
 }
 return {hold,discard,run};
}
export const hoopCamPreviewLifetime=createHoopCamPreviewLifetime();
