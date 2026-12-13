import {parseReelPlayerTags,type ReelPlayerTag} from "./reelDraftPolicy.ts";
import {reelSubmissionId} from "./reelSubmissionReceipts.ts";
// Ephemeral handoff, never navigation params or a public database field.
let pending:{owner:string;postId:string;tags:ReelPlayerTag[]}|null=null;
export function stageReelTags(owner:string,postId:string,tags:ReelPlayerTag[]){
 if(!reelSubmissionId(owner)||!reelSubmissionId(postId))throw Error("Invalid Reel source.");
 pending={owner,postId,tags:parseReelPlayerTags(tags,owner)};
}
export function takeReelTags(owner:string,postId:string):ReelPlayerTag[]{
 const match=pending;pending=null;
 return match?.owner===owner&&match.postId===postId?match.tags:[];
}
export function clearReelTags(){pending=null;}
