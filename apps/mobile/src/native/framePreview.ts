/** Coalesce preview renders without dropping the caller's underlying input data.
 * Cancelled callbacks cannot render a completed/cancelled gesture, even when a
 * native frame callback was already dispatched before cancellation. */
export function createFramePreview<T>(request:(callback:()=>void)=>number,cancelFrame:(id:number)=>void,apply:(value:T)=>void){
 let pending:{value:T}|null=null,frame:number|null=null,revision=0;
 return {
  queue(value:T){
   pending={value};
   if(frame!==null)return;
   const expected=revision;
   frame=request(()=>{
    if(expected!==revision)return;
    frame=null;
    const next=pending;pending=null;
    if(next)apply(next.value);
   });
  },
  cancel(){
   revision++;
   if(frame!==null)cancelFrame(frame);
   frame=null;
   pending=null;
  },
 };
}
