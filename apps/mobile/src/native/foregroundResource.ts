/** Own exactly one disposable resource while the focused scope is foreground eligible. */
export function bindForegroundResource(eligible:()=>boolean,subscribe:(sync:()=>void)=>()=>void,open:()=>()=>void){
 let disposed=false,release:(()=>void)|null=null;
 const sync=()=>{
  const run=!disposed&&eligible();
  if(run&&!release)release=open();
  else if(!run&&release){const close=release;release=null;close();}
 };
 const unsubscribe=subscribe(sync);
 sync();
 return ()=>{if(disposed)return;disposed=true;unsubscribe();sync();};
}

/** Supabase reuses channels by topic until unsubscribe settles. Keep the next
 * foreground generation behind the exact previous generation's cleanup. */
export function createSerialResource(){
 let tail=Promise.resolve();
 return (eligible:()=>boolean,open:(active:()=>boolean)=>()=>void|Promise<void>)=>{
  let live=true,close:(()=>void|Promise<void>)|undefined;
  const active=()=>live&&eligible();
  const opened=tail.then(()=>{if(active())close=open(active);});
  let finished!:()=>void;
  tail=new Promise<void>(resolve=>{finished=resolve;});
  // Reserve the entire lifetime immediately, even if two retained routes overlap.
  void opened.catch(()=>undefined);
  return ()=>{
   if(!live)return;
   live=false;
   void opened.then(()=>close?.()).then(finished,finished);
  };
 };
}
