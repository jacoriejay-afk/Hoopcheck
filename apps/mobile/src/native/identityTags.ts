import type {SupabaseClient} from "@supabase/supabase-js";
import {awaitAbortable} from "./awaitAbortable.ts";
import {parseTagRows,parseTagCommand,tagId,type IdentityTag,type TagCommand} from "../../../../lib/hoopfeed/identity-tag-contract.ts";
export type {IdentityTag,TagCommand};
export const identityTagsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_IDENTITY_TAGS_ENABLED==="true";
export async function identityTagRequest(client:SupabaseClient,origin:string,owner:string,signal:AbortSignal,post?:string,command?:TagCommand,request:typeof fetch=fetch):Promise<{tags:IdentityTag[];status?:string}>{
 if(!tagId(owner)||post!==undefined&&!tagId(post)||command&&!parseTagCommand(command)||signal.aborted)throw Error("Tag access unavailable.");
 const url=new URL(origin);if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw Error("Invalid API origin.");
 url.pathname="/api/hoopfeed/identity-tags";if(post&&!command)url.searchParams.set("post_id",post);
 const first=await awaitAbortable(()=>client.auth.getSession(),signal,"Tag access unavailable.");
 const token=first.data.session?.access_token;
 if(first.error||first.data.session?.user.id!==owner||!token||signal.aborted)throw Error("Verify your account.");
 const response=await awaitAbortable(()=>request(url.toString(),{method:command?"POST":"GET",headers:{Authorization:"Bearer "+token,...(command?{"Content-Type":"application/json"}:{})},body:command?JSON.stringify(command):undefined,cache:"no-store",redirect:"error",signal}),signal,"Tag action could not be confirmed.");
 if(response.redirected||!response.ok)throw Error("Tag action unavailable. Refresh before retrying.");
 const body=await awaitAbortable(()=>response.json(),signal,"Tag action could not be confirmed.");
 const after=await awaitAbortable(()=>client.auth.getSession(),signal,"Tag access unavailable.");
 if(signal.aborted||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token||body?.ok!==true)throw Error("Tag access changed.");
 if(command){const allowed=command.action==="create"?["pending","duplicate"]:command.action==="accept"?["accepted","duplicate"]:["removed"];if(!allowed.includes(body.status))throw Error("Tag action unconfirmed.");return {tags:[],status:body.status};}
 const tags=parseTagRows(body.tags,owner,post);if(!tags)throw Error("Tag access unavailable.");return {tags};
}
