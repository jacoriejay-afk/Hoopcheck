import {createClient} from "@supabase/supabase-js";
import {assuranceForVerifiedUser} from "../auth/mfa-core";
import type {CommentAttachmentScope} from "./comment-media-intake";

/** Config comes from the server, never the upload payload. Deliberately uses
 * the publishable key with the caller's bearer: no service-role read fallback. */
export function createCommentAttachmentAuthorizer(url:string,publishableKey:string,bearer:string){
 return async(scope:CommentAttachmentScope,signal:AbortSignal)=>{
  signal.throwIfAborted();
  const viewer=createClient(url,publishableKey,{
   global:{
    headers:{Authorization:"Bearer "+bearer},
    fetch:(input,init)=>fetch(input,{...init,signal:init?.signal?AbortSignal.any([signal,init.signal]):signal}),
   },
   auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},
  });
  const verified=await viewer.auth.getUser(bearer);
  signal.throwIfAborted();
  const user=verified.data.user;
  if(verified.error||!user?.email_confirmed_at)return null;
  const assurance=assuranceForVerifiedUser(bearer,user);
  if(assurance.required||assurance.expiresAt<=Date.now())return null;
  // SQL authorization also verifies the active session/MFA and exact RLS
  // target. A missing schema or malformed result can never return access.
  const result=await viewer.rpc("hoopfeed_comment_attachment_target",{
   p_post:scope.postId,p_parent:scope.parentId,
  }).abortSignal(signal);
  if(result.error)return null;
  signal.throwIfAborted();
  return result.data===true?user.id:null;
 };
}
