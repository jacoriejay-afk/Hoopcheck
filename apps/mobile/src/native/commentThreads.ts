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

type ReplyContext = {owner:string|null|undefined;scope:string;postId?:string;canWrite:boolean;visible:readonly {id:string}[]};
type ReplyViewer = {uid:string|null|undefined;scope:string;focused:boolean;canRead:boolean};
export function allowReplyIntent(
 current:ReplyContext,viewer:ReplyViewer,selected:{owner:string;scope:string;postId:string;id:string},
):boolean{
 return current.canWrite&&current.owner===selected.owner&&current.scope===selected.scope&&current.postId===selected.postId&&
   viewer.uid===selected.owner&&viewer.scope===selected.scope&&viewer.focused&&viewer.canRead&&current.visible.some(row=>row.id===selected.id);
}
