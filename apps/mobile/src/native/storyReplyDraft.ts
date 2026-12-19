export type StoryReplyScope = Readonly<{owner:string;author:string;story:string;expiresAt:string}>;
export type StoryReplyDraft = Readonly<{text:string;attempt:Readonly<{id:string;body:string}>|null}>;
export const EMPTY_STORY_REPLY_DRAFT: StoryReplyDraft = {text:"",attempt:null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sameReplyScope=(a:StoryReplyScope,b:StoryReplyScope)=>
 a.owner===b.owner&&a.author===b.author&&a.story===b.story&&a.expiresAt===b.expiresAt;
export function editStoryReply(draft:StoryReplyDraft,text:string):StoryReplyDraft {
 return draft.attempt?draft:{text:text.slice(0,2000),attempt:null};
}
export function startStoryReply(draft:StoryReplyDraft,createId:()=>string):StoryReplyDraft {
 if(draft.attempt)return draft;
 const body=draft.text.trim();
 if(!body||draft.text.length>2000)return draft;
 const id=createId();
 if(!UUID.test(id))return draft;
 return {...draft,attempt:{id,body}};
}
export function confirmStoryReply(draft:StoryReplyDraft,receipt:string):StoryReplyDraft {
 return draft.attempt?.id===receipt?EMPTY_STORY_REPLY_DRAFT:draft;
}
/** Mount-local memory only. Never persist Story text or a retry capability. */
export function createStoryReplyDraftCache(now:()=>number=Date.now) {
 const byStory=new Map<string,{scope:StoryReplyScope;draft:StoryReplyDraft}>();
 const key=(scope:StoryReplyScope)=>scope.owner+":"+scope.story;
 const live=(scope:StoryReplyScope)=>Date.parse(scope.expiresAt)>now();
 function prune(){for(const [id,row] of byStory)if(!live(row.scope))byStory.delete(id);}
 return {
  read(scope:StoryReplyScope){
   prune();
   const stored=byStory.get(key(scope));
   return stored&&sameReplyScope(stored.scope,scope)?stored.draft:EMPTY_STORY_REPLY_DRAFT;
  },
  save(scope:StoryReplyScope,next:StoryReplyDraft){
   prune();if(!live(scope))return false;
   const id=key(scope),stored=byStory.get(id);
   if(stored&&!sameReplyScope(stored.scope,scope))return false;
   if(!next.text&&!next.attempt){byStory.delete(id);return true;}
   if(!stored&&byStory.size>=12)return false;
   byStory.set(id,{scope:{...scope},draft:next});return true;
  },
  dropOwner(owner:string){for(const [id,row] of byStory)if(owner===row.scope.owner)byStory.delete(id);},
 };
}
export type StoryReplyDraftCache=ReturnType<typeof createStoryReplyDraftCache>;
