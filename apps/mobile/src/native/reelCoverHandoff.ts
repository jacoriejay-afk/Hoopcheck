import {reelSubmissionId} from "./reelSubmissionReceipts.ts";
let pending:{owner:string;postId:string;ms:number}|null=null;
export function stageReelCover(owner:string,postId:string,ms:number){if(!reelSubmissionId(owner)||!reelSubmissionId(postId)||!Number.isSafeInteger(ms)||ms<0||ms>=60000)throw Error("Invalid Reel cover.");pending={owner,postId,ms};}
export function takeReelCover(owner:string,postId:string){const value=pending;pending=null;return value?.owner===owner&&value.postId===postId?value.ms:undefined;}
export function clearReelCover(){pending=null;}
