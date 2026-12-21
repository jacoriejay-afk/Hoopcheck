type ThreadComment = { id: string; parent_id?: string | null; created_at: string };

/** Newest conversations first; replies read in chronological order below their parent. */
export function orderCommentThreads<T extends ThreadComment>(rows: readonly T[]): Array<T & { depth: number }> {
  const entries = [...new Map(rows.map(row => [row.id, row])).values()];
  const known = new Set(entries.map(row => row.id));
  const children = new Map<string | null, T[]>();
  for (const row of entries) {
    const parent = row.parent_id && row.parent_id !== row.id && known.has(row.parent_id) ? row.parent_id : null;
    const siblings = children.get(parent) ?? [];
    siblings.push(row);
    children.set(parent, siblings);
  }
  const stamp = (row: T) => Date.parse(row.created_at) || 0;
  const chronological = (a: T, b: T) => stamp(a) - stamp(b) || a.id.localeCompare(b.id);
  for (const siblings of children.values()) siblings.sort(chronological);
  const ordered: Array<T & { depth: number }> = [];
  const visited = new Set<string>();
  const visit = (root: T) => {
    if (visited.has(root.id)) return;
    visited.add(root.id);
    ordered.push({ ...root, depth: 0 });
    const descendants: T[] = [];
    const stack = [...(children.get(root.id) ?? [])];
    while (stack.length) {
      const row = stack.pop()!;
      if (visited.has(row.id)) continue;
      visited.add(row.id);
      descendants.push(row);
      for (const reply of children.get(row.id) ?? []) stack.push(reply);
    }
    // One visual reply level; the original parent ID still identifies the
    // actual reply target for existing exact links and permission checks.
    for (const row of descendants.sort(chronological)) ordered.push({ ...row, depth: 1 });
  };
  for (const root of [...(children.get(null) ?? [])].reverse()) visit(root);
  // Preserve readable replies if an older parent isn't loaded or a malformed cycle is returned.
  for (const row of entries.sort((a, b) => chronological(b, a))) visit(row);
  return ordered;
}

type ReplyContext = {owner:string|null|undefined;scope:string;postId?:string;canWrite:boolean;visible:readonly ReplyParent[]};
type ReplyViewer = {uid:string|null|undefined;scope:string;focused:boolean;canRead:boolean};
export function allowReplyIntent(
 current:ReplyContext,viewer:ReplyViewer,selected:{owner:string;scope:string;postId:string;id:string},
):boolean{
 return current.canWrite&&current.owner===selected.owner&&current.scope===selected.scope&&current.postId===selected.postId&&
   viewer.uid===selected.owner&&viewer.scope===selected.scope&&viewer.focused&&viewer.canRead&&current.visible.some(row=>row.id===selected.id);
}

type ReplyParent={id:string;parent_id?:string|null};
/** Keep new replies on the root of the currently authorized thread.
 * A missing, duplicate or cyclic path is not permission to create a reply. */
export function oneLevelReplyRoot<T extends ReplyParent>(visible:readonly T[], selectedId:string):T|null {
 const byId=new Map<string,T|null>();
 for(const row of visible)byId.set(row.id,byId.has(row.id)?null:row);
 const seen=new Set<string>();
 let at=byId.get(selectedId);
 while(at){
   if(seen.has(at.id))return null;
   if(at.parent_id===null)return at;
   if(typeof at.parent_id!=="string"||!at.parent_id)return null;
   seen.add(at.id);
   at=byId.get(at.parent_id);
 }
 return null;
}

// Visual grouping only: the signed, blocked-author-filtered reply authority
// remains the complete set of loaded rows, not what this control renders.
export function commentReplySections<T extends ThreadComment & {depth:number}>(
 ordered: readonly T[], focusedId?: string,
): Array<{root:T; replies:T[]; focused:boolean}> {
 const sections: Array<{root:T; replies:T[]; focused:boolean}> = [];
 let current: (typeof sections)[number] | undefined;
 for (const row of ordered) {
   if (row.depth === 0 || !current || current.root.parent_id !== null) {
     current = {root:row,replies:[],focused:row.id===focusedId};
     sections.push(current);
   } else {
     current.replies.push(row);
     if (row.id===focusedId) current.focused=true;
   }
 }
 return sections;
}

/** Only actual scroll input near the end of a readable, nonempty page
 * requests the next page. The caller still enforces its live reader grant. */
export function nextCommentPageOnScroll(
 page: { more:boolean; loading:boolean; error:string; offset:number }|undefined,
 { y, height, viewport }: { y:number; height:number; viewport:number },
):number|null {
 if(!page?.more||page.loading||page.error||!Number.isSafeInteger(page.offset)||page.offset<0||
    page.offset>Number.MAX_SAFE_INTEGER-50||![y,height,viewport].every(Number.isFinite)||
    viewport<=0||height<=viewport||y<=0||height-viewport-y>Math.min(240,viewport/2))return null;
 return page.offset+50;
}
