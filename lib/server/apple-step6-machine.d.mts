import type {SupabaseClient} from "@supabase/supabase-js";
import type {DeletionLease} from "./account-deletion-orchestrator.ts";
export const ORIGIN:string,PROJECT:string,POLICY:string;
export type Step6Body={action:"preflight"}|{action:"revoke";requestId:string;ownerId:string;fence:string;policyVersion:string};
export function parseAppleStep6Body(b:unknown):Step6Body|null;
export function step6Hash(token:string,b:Extract<Step6Body,{action:"revoke"}>):string;
export type RemoteAppleStep6Settings={revision:string;deployment:string;deploymentId:string;effects:boolean;projectId:string;projectName:string};
export function serverConfig(env:Record<string,string|undefined>):RemoteAppleStep6Settings|null;
export function verifyAppleStep6(req:Request,env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<{token:string;expires:number;run:string;event:string}|null>;
export function remoteAppleStep6Proof(key:string,token:string,s:RemoteAppleStep6Settings,run:string,b:Step6Body):string;
export function readStep6Body(req:Request,auth:{token:string;expires:number;run:string;event:string},s:RemoteAppleStep6Settings,key:string):Promise<Step6Body|null>;
export function authenticateRemoteAppleStep6(req:Request,env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<Readonly<{cfg:RemoteAppleStep6Settings;auth:{token:string;expires:number;run:string;event:string};body:Step6Body}>|null>;
export type RemoteAppleStep6={preflight:()=>Promise<boolean>;execute:(admin:SupabaseClient,lease:DeletionLease,guard:()=>Promise<void>)=>Promise<{confirmed:true;receipt:string}>};
export function createRemoteAppleStep6(env:Record<string,string|undefined>,fetchImpl?:typeof fetch):RemoteAppleStep6|null;

export function handleAppleStep6ProductionReadiness(req:Request,env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<Response>;
export function checkAppleStep6ProductionReadinessOnce(env:Record<string,string|undefined>,fetchImpl?:typeof fetch,now?:()=>number):Promise<Readonly<{ready:true;vaultKeyFormat:true;transportReady:true}>>;

export function checkAppleStep6ProductionRemotePreflightOnce(env:Record<string,string|undefined>,fetchImpl?:typeof fetch):Promise<Readonly<{ready:true;transportReady:true}>>;
