export const completionSender:string, completionSubject:string, completionTag:string;
export type VerifiedDeliveryClaims=Readonly<{tag:string;provider_id:string;recipient_sha256:string;sender:string;subject_sha256:string;event_sha256:string;event_at:string;provider_created_at:string}>;
export function verifyCompletionDelivered(input:{enabled:boolean;secret:string;raw:Buffer;headers:Headers;now?:number}):{state:'disabled'|'reject'|'ignore'}|{state:'verified';claims:VerifiedDeliveryClaims};
export function attestCompletionDelivered(claims:VerifiedDeliveryClaims,options:{key:string;projectRef:string;now?:number}):Record<string,string|number>|null;
export function handleCompletionDelivered(request:Request,env:Record<string,string|undefined>,record:(url:string,service:string,args:Record<string,string|number>)=>Promise<unknown>,now?:number,send?:typeof fetch):Promise<Response>;
