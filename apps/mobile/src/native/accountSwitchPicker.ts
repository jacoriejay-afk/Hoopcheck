import {parseRememberedEmails} from "../../../../lib/auth/remembered-accounts.ts";
type SessionRead={data:{session:{user:{id:string;email?:string|null}}|null};error?:unknown};
export type SwitchPicker={owner:string;request:number;emails:string[]|null};

/** Read both local sources concurrently. A failed or foreign session must not
 * expose any remembered identifiers or wait for a stalled storage read. */
export async function loadSwitchEmails(owner:string,readSaved:()=>Promise<string|null>,readSession:()=>Promise<SessionRead>):Promise<string[]>{
 const saved=Promise.resolve().then(readSaved).catch(()=>null);
 const session=await Promise.resolve().then(readSession).catch(()=>null);
 if(!session||session.error||session.data.session?.user.id!==owner)return [];
 const currentEmail=session.data.session.user.email?.trim().toLowerCase();
 return parseRememberedEmails(await saved).filter(email=>email.toLowerCase()!==currentEmail);
}

export function settleSwitchPicker(current:SwitchPicker|null,owner:string,request:number,emails:string[]):SwitchPicker|null{
 return current?.owner===owner&&current.request===request&&current.emails===null?{owner,request,emails}:current;
}
