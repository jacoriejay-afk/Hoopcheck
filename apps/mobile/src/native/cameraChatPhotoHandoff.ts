// The photo is never represented by a URL, a route parameter, or a persisted draft.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const lifetime=5*60_000;
export const MAX_CAMERA_CHAT_PHOTO_BYTES=750_000;
export function isCameraChatJpeg(bytes:ArrayBuffer):boolean {
 const b=new Uint8Array(bytes);
 return b.length>=4&&b.length<=MAX_CAMERA_CHAT_PHOTO_BYTES&&b[0]===255&&b[1]===216&&b[2]===255;
}
export function createCameraChatPhotoHandoff(now=Date.now){
 let pending:{owner:string;ticket:string;bytes:ArrayBuffer;until:number}|null=null;
 let timer:ReturnType<typeof setTimeout>|undefined;
 const clear=()=>{pending=null;clearTimeout(timer);timer=undefined;};
 return {
  stage(owner:string,ticket:string,bytes:ArrayBuffer){
   if(!uuid.test(owner)||!uuid.test(ticket)||!isCameraChatJpeg(bytes))return false;
   clear();pending={owner,ticket,bytes,until:now()+lifetime};
   timer=setTimeout(clear,lifetime);
   return true;
  },
  read(ticket:string,owner:string){
   if(pending&&pending.until<=now())clear();
   return pending?.ticket===ticket&&pending.owner===owner?pending.bytes:null;
  },
  clear(ticket:string,owner:string){
   if(pending?.ticket===ticket&&pending.owner===owner)clear();
  },
 };
}
export const cameraChatPhotoHandoff=createCameraChatPhotoHandoff();
