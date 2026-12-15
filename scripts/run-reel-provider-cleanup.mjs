import {pathToFileURL} from "node:url";
import {createReelCleanupProvider,runReelCleanup} from "../lib/hoopreels/provider-cleanup.mjs";
export async function run({env=process.env,postId,createClient,providerFactory=createReelCleanupProvider}={}){
 if(env.HOOPREELS_PROVIDER_CLEANUP_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true")return "held";
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(typeof postId!=="string"||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(postId)||typeof origin!=="string"||origin!==env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL||! /^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(origin)||typeof key!=="string"||!key||/\s/.test(key))throw Error("Cleanup configuration invalid");
 const provider=providerFactory({env}),factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const assertCurrent=async()=>{
  if(env.HOOPREELS_PROVIDER_CLEANUP_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
     env.NEXT_PUBLIC_SUPABASE_URL!==origin||env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL!==origin||env.SUPABASE_SERVICE_ROLE_KEY!==key)throw Error("Cleanup authorization no longer current");
 };
 return runReelCleanup({client:factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}),postId,provider,assertCurrent});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log("reel_cleanup: "+await run({postId:process.argv[2]}));}
 catch{console.error("reel_cleanup: requires reconciliation");process.exitCode=2;}
}
