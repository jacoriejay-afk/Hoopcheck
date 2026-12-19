import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {readProfileFeedPage,type FeedCursor,type FeedPost} from "../../apps/mobile/src/native/feedClient";

// The hook owns a deliberately small page. On auth, focus or target changes,
// unmount the scoped consumer; never show its previous account's post rows.
export function useProfileFeed(client:SupabaseClient,viewerId:string,profileId:string) {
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
    void readProfileFeedPage(client,viewerId,profileId,cursor,controller.signal).then(page=>{
      if(live&&!controller.signal.aborted)setSnapshot({key,...page,failed:false});
    }).catch(()=>{
      if(live&&!controller.signal.aborted)setSnapshot({key,posts:[],next:null,failed:true});
    });
    return ()=>{live=false;controller.abort();subscription.unsubscribe();};
  },[client,viewerId,profileId,cursor,key]);
  const current=snapshot?.key===key?snapshot:null;
  return {posts:current?.posts??[],loading:!current,failed:current?.failed??false,
    hasNext:Boolean(current?.next),older:()=>{if(current?.next)setCursor(current.next);},
    isOlder:Boolean(cursor),latest:()=>setCursor(undefined),retry:()=>setRevision(n=>n+1)};
}
