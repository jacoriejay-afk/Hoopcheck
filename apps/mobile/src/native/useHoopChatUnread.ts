import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { supabase } from "../lib/supabase";
import { readAllUnread } from "./hoopChatServerInbox";
import { withHoopChatDeadline } from "./hoopChatLoad";

const enabled=process.env.EXPO_PUBLIC_HOOPCHECK_SERVER_INBOX_ENABLED==="true";
const invalidations=new Set<(owner:string)=>void>();
export function invalidateHoopChatUnread(owner:string){
  for(const listener of invalidations)listener(owner);
}

/** An exact server account total or no badge. Never estimate from the first inbox page. */
export function useHoopChatUnread(owner:string|null,offline:boolean){
  const [result,setResult]=useState<{owner:string;count:number}|null>(null);
  useEffect(()=>{
    if(!enabled||!owner||offline)return;
    let alive=true,busy=false,repeat=false;
    const ticket=new AbortController();
    async function refresh(){
      if(!alive||(AppState.currentState!=="active"&&AppState.currentState!==null))return;
      if(busy){repeat=true;return;}
      busy=true;
      try{
        const count=await withHoopChatDeadline(async signal=>{
          const current=await supabase.auth.getSession();
          if(signal.aborted||ticket.signal.aborted||current.error||current.data.session?.user.id!==owner)throw Error("Account changed.");
          const token=current.data.session.access_token;
          const count=await readAllUnread(supabase,"Bearer "+token,signal);
          const latest=await supabase.auth.getSession();
          if(signal.aborted||ticket.signal.aborted||latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token)throw Error("Account changed.");
          return count;
        });
        if(alive)setResult({owner:owner!,count});
      }catch{if(alive)setResult(null);}
      finally{busy=false;if(repeat&&alive){repeat=false;void refresh();}}
    }
    const invalidate=(id:string)=>{if(id===owner)void refresh();};
    invalidations.add(invalidate);
    const foreground=AppState.addEventListener("change",state=>{if(state==="active")void refresh();});
    const auth=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==="SIGNED_OUT"||session?.user.id!==owner)setResult(null);
    });
    const timer=setInterval(()=>void refresh(),30_000);
    void refresh();
    return ()=>{alive=false;ticket.abort();clearInterval(timer);foreground.remove();auth.data.subscription.unsubscribe();invalidations.delete(invalidate);};
  },[owner,offline]);
  return enabled&&!offline&&result&&result.owner===owner?result.count:0;
}
