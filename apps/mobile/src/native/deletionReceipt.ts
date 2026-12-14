// A transport acknowledgement is not fulfillment. Corroborate the request
// envelope before displaying any success, and never render raw provider text.
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type ActiveDeletionStatus="pending"|"processing"|"failed";
export type DeletionReceipt={ requestId:string;status:ActiveDeletionStatus;requestedAt:string;scheduledFor:string };
export function decodeDeletionReceipt(code:number,input:unknown):DeletionReceipt|null {
  if(code!==202||!input||typeof input!=="object"||Array.isArray(input)) return null;
  const {requestId,status,requestedAt,scheduledFor}=input as Record<string,unknown>;
  if(typeof requestId!=="string"||!uuid.test(requestId)||(status!=="pending"&&status!=="processing"&&status!=="failed")||
    typeof requestedAt!=="string"||typeof scheduledFor!=="string")return null;
  const requested=Date.parse(requestedAt), scheduled=Date.parse(scheduledFor);
  if(!Number.isFinite(requested)||!Number.isFinite(scheduled)||scheduled<requested)return null;
  return {requestId,status,requestedAt,scheduledFor};
}
