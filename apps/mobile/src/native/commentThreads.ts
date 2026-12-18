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
    const stack = [{ row: root, depth: 0 }];
    while (stack.length) {
      const { row, depth } = stack.pop()!;
      if (visited.has(row.id)) continue;
      visited.add(row.id);
      ordered.push({ ...row, depth });
      const replies = children.get(row.id) ?? [];
      for (let i = replies.length - 1; i >= 0; i--) stack.push({ row: replies[i], depth: Math.min(depth + 1, 3) });
    }
  };
  for (const root of [...(children.get(null) ?? [])].reverse()) visit(root);
  // Preserve readable replies if an older parent isn't loaded or a malformed cycle is returned.
  for (const row of entries.sort((a, b) => chronological(b, a))) visit(row);
  return ordered;
}
