export type ReelProviderCleanupJob = {post_id:string;fence:string;upload_id:string;asset_id:string|null;reason:string};
export type ReelCleanupProvider = { remove(job:ReelProviderCleanupJob,assertCurrent?:()=>Promise<void>):Promise<true> };
type ReelCleanupRpc = {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>};
export function createReelCleanupProvider(options?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch}):ReelCleanupProvider;
export function runReelCleanup(options:{client:ReelCleanupRpc;postId:string;provider:ReelCleanupProvider;assertCurrent?:()=>Promise<void>}):Promise<"held"|"confirmed">;
