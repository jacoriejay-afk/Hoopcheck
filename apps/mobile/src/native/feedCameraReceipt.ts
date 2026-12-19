// A confirmed camera publication is a hint, not a feed row or authorization.
// Never persist media, text, or credentials in the navigation handoff.
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxAgeMs=120_000;
type CameraReceipt=Readonly<{owner:string;postId:string;expiresAt:number}>;
let current:CameraReceipt|null=null;

export function stageFeedCameraReceipt(owner:string,postId:string):void{
  if(!idPattern.test(owner)||!idPattern.test(postId))return;
  current={owner:owner.toLowerCase(),postId:postId.toLowerCase(),expiresAt:Date.now()+maxAgeMs};
}
export function peekFeedCameraReceipt(owner:string):CameraReceipt|null{
  if(current&&(current.expiresAt<=Date.now()||current.owner!==owner.toLowerCase()))current=null;
  return current;
}
export function acknowledgeFeedCameraReceipt(receipt:CameraReceipt):boolean{
  if(current!==receipt)return false;
  if(receipt.expiresAt<=Date.now()){current=null;return false;}
  current=null;
  return true;
}
