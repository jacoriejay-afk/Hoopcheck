import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionLease} from "./account-deletion-orchestrator.ts";
export const ORIGIN:string,PROJECT:string,POLICY:string;
export type Step6Body={action:"preflight"}|{action:"revoke";requestId:string;ownerId:string;fence:string;policyVersion:string};
export function parseAppleStep6Body(b:unknown):Step6Body|null;
export function step6Hash(token:string,b:Extract<Step6Body,{action:"revoke"}>):string;
export function serverConfig(env:Record<string,string|undefined>):{revision:string;deployment:string}|null;
export function verifyAppleStep6(req:Request,env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<{token:string;expires:number}|null>;
export function readStep6Body(req:Request):Promise<Step6Body|null>;
export type RemoteAppleStep6={preflight:()=>Promise<boolean>;execute:(admin:SupabaseClient,lease:DeletionLease,guard:()=>Promise<void>)=>Promise<{confirmed:true;receipt:string}>};
export function createRemoteAppleStep6(env:Record<string,string|undefined>,fetchImpl?:typeof fetch):RemoteAppleStep6|null;

export function handleAppleStep6ProductionReadiness(req:Request,env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<Response>;
export function checkAppleStep6ProductionReadinessOnce(env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<Readonly<{ready:true;vaultKeyFormat:true;transportReady:true}>>;
