import type {SupabaseClient} from "@supabase/supabase-js";
import {pinFeedSession} from "../../../../lib/hoopfeed/feed-session.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";
import {parseCollaborators,parseTagRows,parseTagCommand,tagId,type IdentityTag,type TagCommand} from "../../../../lib/hoopfeed/identity-tag-contract.ts";
export type {IdentityTag,TagCommand};
export const identityTagsEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_IDENTITY_TAGS_ENABLED==="true";
export async function identityTagRequest(client:SupabaseClient,origin:string,owner:string,signal:AbortSignal,post?:string,command?:TagCommand,request:NativeJsonFetch=fetch):Promise<{tags:IdentityTag[];status?:string}>{
 if(!tagId(owner)||post!==undefined&&!tagId(post)||command&&!parseTagCommand(command)||signal.aborted)throw Error("Tag access unavailable.");
 const url=new URL(origin);if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw Error("Invalid API origin.");
 url.pathname="/api/hoopfeed/identity-tags";if(post&&!command)url.searchParams.set("post_id",post);
 const first=await awaitAbortable(()=>client.auth.getSession(),signal,"Tag access unavailable.");
 const token=first.data.session?.access_token;
 if(first.error||first.data.session?.user.id!==owner||!token||signal.aborted)throw Error("Verify your account.");
 const response=await awaitAbortable(()=>request(url.toString(),{method:command?"POST":"GET",headers:{Authorization:"Bearer "+token,...(command?{"Content-Type":"application/json"}:{})},body:command?JSON.stringify(command):undefined,cache:"no-store",redirect:"error",signal}),signal,"Tag action could not be confirmed.");
 if(signal.aborted||response.redirected||response.url!==url.toString()||!response.ok)throw Error("Tag action unavailable. Refresh before retrying.");
 const body=await awaitAbortable(()=>response.json(),signal,"Tag action could not be confirmed.");
 const after=await awaitAbortable(()=>client.auth.getSession(),signal,"Tag access unavailable.");
 if(signal.aborted||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token||body?.ok!==true)throw Error("Tag access changed.");
 if(command){const allowed=command.action==="create"?["pending","duplicate"]:command.action==="accept"?["accepted","duplicate"]:["removed"];if(!allowed.includes(body.status))throw Error("Tag action unconfirmed.");return {tags:[],status:body.status};}
 const tags=parseTagRows(body.tags,owner,post);if(!tags)throw Error("Tag access unavailable.");return {tags};
}

export async function readPostCollaborators(client: SupabaseClient, origin: string, owner: string, signal: AbortSignal, posts: string[], request: NativeJsonFetch = fetch) {
 const ids = [...new Set(posts.map(id => id.toLowerCase()))];
 if (!tagId(owner) || !ids.length || ids.length > 25 || ids.some(id => !tagId(id)) || signal.aborted) throw Error("Co-author access unavailable.");
 const target = new URL(origin);
 if (target.protocol !== "https:" || target.username || target.password || target.pathname !== "/" || target.search || target.hash) throw Error("Invalid API origin.");
 target.pathname = "/api/hoopfeed/identity-tags";
 target.searchParams.set("collaborators", ids.join(","));
 const {header, verify} = await awaitAbortable(()=>pinFeedSession(client, owner, signal),signal,"Co-author access unavailable.");
 const response = await awaitAbortable(()=>request(target.toString(), {headers:{Authorization:header}, signal, redirect:"error", cache:"no-store"}),signal,"Co-authors could not be loaded.");
 if (signal.aborted || !response.ok || response.redirected || response.url !== target.toString()) throw Error("Co-authors could not be loaded.");
 const result = await awaitAbortable(()=>response.json(),signal,"Co-authors could not be loaded.");
 await awaitAbortable(verify,signal,"Co-author access unavailable.");
 if(signal.aborted) throw Error("Co-author access unavailable.");
 const rows = parseCollaborators(result?.collaborators, ids);
 if (result?.ok !== true || !rows) throw Error("Co-authors could not be verified.");
 return rows;
}
