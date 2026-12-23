import type {SupabaseClient} from "@supabase/supabase-js";
import type {directMessagesClient} from "./dm1-client";
import {DM_MEDIA_BUCKET,DM_MEDIA_SIGNED_URL_TTL_SECONDS} from "./dm-media-contract";

type DmApi=ReturnType<typeof directMessagesClient>;

/** Upload one staged blob to the private DM media bucket. */
export async function uploadDmMedia(client:SupabaseClient,path:string,blob:Blob,contentType:string):Promise<void>{
 const {error}=await client.storage.from(DM_MEDIA_BUCKET).upload(path,blob,{contentType:contentType||"application/octet-stream",upsert:false});
 if(error)throw Error("Media upload failed. Try again.");
}

/** Short-TTL signed URL for an already-authorized storage path. Never a public URL. */
export async function dmMediaSignedUrl(client:SupabaseClient,path:string):Promise<string>{
 if(/^https?:\/\//i.test(path))throw Error("Media could not be verified.");
 const {data,error}=await client.storage.from(DM_MEDIA_BUCKET).createSignedUrl(path,DM_MEDIA_SIGNED_URL_TTL_SECONDS);
 if(error||!data?.signedUrl)throw Error("Media is unavailable right now.");
 return data.signedUrl;
}

/** Full access path: hoop_dm_media_access authorizes, then createSignedUrl signs. */
export async function resolveDmMediaUrl(client:SupabaseClient,api:DmApi,attachmentId:string):Promise<string>{
 const path=await api.mediaAccessPath(attachmentId);
 return dmMediaSignedUrl(client,path);
}
