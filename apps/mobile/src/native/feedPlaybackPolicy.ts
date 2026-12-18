/** Select at most one already-authorized visible post; order matches the timeline. */
export function activeTimelineVideo(posts: readonly {id:string;video_url?:string|null}[],visible:ReadonlySet<string>,eligible:boolean):string|undefined {
  return eligible ? posts.find(post=>Boolean(post.video_url)&&visible.has(post.id))?.id : undefined;
}
