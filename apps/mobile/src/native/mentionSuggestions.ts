import type { SupabaseClient } from "@supabase/supabase-js";
import { awaitAbortable } from "./awaitAbortable.ts";
import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const mentionLookupEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_VERIFIED_MENTION_LOOKUP_ENABLED==="true";
export type MentionSuggestion={id:string;username:string;display_name:string|null};
export function trailingMention(draft:string):string|null{
 return draft.match(/(?:^|[^\p{L}\p{M}\p{N}_@#./+-])@([A-Za-z0-9_]{2,20})$/u)?.[1]?.toLowerCase()??null;
}
export function insertMention(draft:string,prefix:string,username:string,max=2000):string{
 if(trailingMention(draft)!==prefix||!/^[a-z0-9_]{3,20}$/.test(username)||!username.startsWith(prefix))return draft;
 const next=draft.slice(0,-prefix.length)+username+" ";
 return next.length<=max?next:draft;
}
export async function readMentionSuggestions(client:SupabaseClient,origin:string,owner:string,prefix:string,signal:AbortSignal,request:NativeJsonFetch=fetch):Promise<MentionSuggestion[]>{
 if(!UUID.test(owner)||!/^[a-z0-9_]{2,20}$/.test(prefix)||signal.aborted)throw Error("Mention search unavailable.");
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.username||url.password||url.search||url.hash||url.pathname!=="/")throw Error("Invalid API origin.");
 url.pathname="/api/hoopfeed/mentions";url.searchParams.set("q",prefix);
 const initial=await awaitAbortable(()=>client.auth.getSession(),signal,"Mention search unavailable.");
 const token=initial.data.session?.access_token;
 if(initial.error||initial.data.session?.user.id!==owner||!token||signal.aborted)throw Error("Verify your account.");
 const response=await awaitAbortable(()=>request(url.toString(),{headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal}),signal,"Mention search unavailable.");
 if(signal.aborted||response.redirected||response.url!==url.toString()||!response.ok)throw Error("Mention search unavailable.");
 const body=await awaitAbortable(()=>response.json(),signal,"Mention search unavailable.");
 const latest=await awaitAbortable(()=>client.auth.getSession(),signal,"Mention search unavailable.");
 if(signal.aborted||latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token||body?.ok!==true||!Array.isArray(body.suggestions)||body.suggestions.length>8)throw Error("Mention search unavailable.");
 const suggestions:MentionSuggestion[]=body.suggestions;
 if(suggestions.some(row=>!row||typeof row.id!=="string"||!UUID.test(row.id)||row.id===owner||typeof row.username!=="string"||!/^[a-z0-9_]{3,20}$/.test(row.username)||!row.username.startsWith(prefix)||!(row.display_name===null||typeof row.display_name==="string"&&row.display_name.length<=100))||new Set(suggestions.map(row=>row.id)).size!==suggestions.length)throw Error("Mention search unavailable.");
 return suggestions.map(({id,username,display_name})=>({id,username,display_name}));
}
