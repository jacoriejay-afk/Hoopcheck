type Identity={id:string};
type Section<T extends Identity>={root:T;replies:readonly T[];focused:boolean};
export type VirtualCommentRow<Node>={id:string;render:()=>Node};
/** Flatten the already authorized presentation section. Each reply is its
 * own lazy cell; a single expanded thread cannot eagerly mount 500 replies.
 * Access and expansion state are owned by the existing thread controller. */
export function virtualCommentRows<T extends Identity,Node>(
 sections:readonly Section<T>[],
 resolve:(section:Section<T>)=>{key:string;expanded:boolean},
 renderComment:(row:T)=>Node,
 renderToggle:(section:Section<T>, state:{key:string;expanded:boolean})=>Node,
):VirtualCommentRow<Node>[]{
 const out: VirtualCommentRow<Node>[]=[];
 for(const section of sections){
  const state=resolve(section);
  out.push({id:"comment:"+section.root.id,render:()=>renderComment(section.root)});
  if(section.replies.length>0)out.push({id:"toggle:"+section.root.id,render:()=>renderToggle(section,state)});
  if(state.expanded)for(const reply of section.replies)out.push({id:"comment:"+reply.id,render:()=>renderComment(reply)});
 }
 return out;
}
