import type {SearchGroup} from "./directorySearch";

export function publicCachedSearchGroups(groups: SearchGroup[]): SearchGroup[] {
  return groups.filter(group => (group.kind === "teams" || group.kind === "women") && !group.failed && group.rows.length > 0);
}

/** Only an explicit failed public category may use the same request's saved page.
 * Successful empty pages are authoritative; never revive private results. */
export function mergeCachedSearchGroups(live: SearchGroup[], saved: SearchGroup[]): SearchGroup[] {
  if (!saved.length) return live;
  let used = false;
  const merged = live.map(group => {
    if (!group.failed || (group.kind !== "teams" && group.kind !== "women")) return group;
    const substitute = saved.find(candidate => candidate.kind === group.kind && !candidate.failed && candidate.rows.length > 0);
    if (!substitute) return group;
    used = true;
    return substitute;
  });
  return used ? merged : live;
}

