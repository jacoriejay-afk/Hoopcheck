const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const supportMessageLimit=30;
export const supportResponseLimit=5000;
export type SupportMessage={id:string;ticket_id:string;author_id:string;body:string;created_at:string};
export type SupportResponse=Omit<SupportMessage,"created_at">;
export function validSupportResponse(value:string){
  return Boolean(value.trim()&&value.length<=supportResponseLimit&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
}
export function parseSupportThread(rows:unknown,ticketId:string){
  if(!uuid.test(ticketId)||!Array.isArray(rows)||rows.length>supportMessageLimit+1)throw Error("Support responses unavailable");
  const seen=new Set<string>();
  const messages=rows.map(raw=>{
    if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid support response");
    const {id,ticket_id,author_id,body,created_at}=raw as Record<string,unknown>;
    if(typeof id!=="string"||!uuid.test(id)||seen.has(id)||ticket_id!==ticketId||typeof author_id!=="string"||!uuid.test(author_id)
      ||typeof body!=="string"||!body||body.length>supportResponseLimit||typeof created_at!=="string"||!Number.isFinite(Date.parse(created_at)))throw Error("Invalid support response");
    seen.add(id);
    return {id,ticket_id:ticketId,author_id,body,created_at};
  });
  return {messages:messages.slice(0,supportMessageLimit).reverse(),older:messages.length>supportMessageLimit};
}
export function confirmSupportResponse(raw:unknown,expected:SupportResponse):SupportMessage{
  const row=parseSupportThread([raw],expected.ticket_id).messages[0];
  if(row.id!==expected.id||row.author_id!==expected.author_id||row.body!==expected.body)throw Error("Support response not confirmed");
  return row;
}

type Receipt={data:unknown;error:unknown};
type ResponseScope={
 verify:()=>Promise<void>;
 insert: (attempt:SupportResponse)=>Promise<Receipt>;
 readExact:(id:string,ticketId:string,authorId:string)=>Promise<Receipt>;
};
export async function checkSupportResponse(attempt:SupportResponse,scope:ResponseScope){
  await scope.verify();
  const result=await scope.readExact(attempt.id,attempt.ticket_id,attempt.author_id);
  await scope.verify();
  if(result.error)throw Error("Support response could not be confirmed");
  return result.data===null?null:confirmSupportResponse(result.data,attempt);
}
export async function sendSupportResponse(attempt:SupportResponse,scope:ResponseScope){
  if(!uuid.test(attempt.id)||!uuid.test(attempt.ticket_id)||!uuid.test(attempt.author_id)||!validSupportResponse(attempt.body))throw Error("Invalid support response");
  await scope.verify();
  const result=await scope.insert(attempt);
  await scope.verify();
  if(!result.error){try{return confirmSupportResponse(result.data,attempt);}catch{/* Recover an ambiguous receipt using the same ID. */}}
  const exact=await checkSupportResponse(attempt,scope);
  if(!exact)throw Error("Support response could not be confirmed");
  return exact;
}
