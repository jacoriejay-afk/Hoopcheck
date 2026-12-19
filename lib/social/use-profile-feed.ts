import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {readProfileFeedPage,type FeedCursor,type FeedPost} from "../../apps/mobile/src/native/feedClient";

// Native owners may keep their own post list mounted behind a detail screen.
// Every return refreshes the page. The account subscription still invalidates
// the snapshot while the screen is covered.
export function useProfileFeed(client:SupabaseClient,viewerId:string,profileId:string,active=true) {
  const [cursor,setCursor]=useState<FeedCursor|undefined>();
  const [revision,setRevision]=useState(0);
  const key=JSON.stringify([viewerId,profileId,cursor,revision]);
  const [snapshot,setSnapshot]=useState<{key:string;posts:FeedPost[];next:FeedCursor|null;failed:boolean}|null>(null);
  useEffect(()=>{
    let live=true;
    const controller=new AbortController();
    let observedToken: string | null = null;
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      const previousToken = observedToken;
      observedToken = session?.user.id === viewerId ? session.access_token : null;
      if (event === "SIGNED_OUT" || session?.user.id !== viewerId) {
        controller.abort();
        setSnapshot(null);
        return;
      }
      // Supabase can echo the current sign-in on foreground. Keep the verified
      // rows and mounted thumbnails when the caller and token are identical.
      if (event === "INITIAL_SESSION" || (event === "SIGNED_IN" && observedToken && observedToken === previousToken)) return;
      controller.abort();
      setSnapshot(null);
      setRevision(value => value + 1);
    });
    if(active)void readProfileFeedPage(client,viewerId,profileId,cursor,controller.signal).then(page=>{
      if(live&&!controller.signal.aborted)setSnapshot({key,...page,failed:false});
    }).catch(()=>{
      if(live&&!controller.signal.aborted)setSnapshot({key,posts:[],next:null,failed:true});
    });
    return ()=>{live=false;controller.abort();subscription.unsubscribe();};
  },[client,viewerId,profileId,cursor,key,active]);
  const current=snapshot?.key===key?snapshot:null;
  return {posts:current?.posts??[],loading:!current,failed:current?.failed??false,
    hasNext:Boolean(current?.next),older:()=>{if(current?.next)setCursor(current.next);},
    isOlder:Boolean(cursor),latest:()=>setCursor(undefined),retry:()=>setRevision(n=>n+1)};
}
