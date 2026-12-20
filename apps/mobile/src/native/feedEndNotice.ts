/** The end is only claimed for a visible, verified tail in this exact feed scope. */
export type FeedEnd = {scope:string;postId:string};
type FeedView = {scope:string;ids:ReadonlySet<string>};

export function observeFeedEnd(previous:FeedEnd|null,scope:string,tailId:string|undefined,visible:FeedView):FeedEnd|null {
  if(!tailId||visible.scope!==scope||!visible.ids.has(tailId))return previous;
  return previous?.scope===scope&&previous.postId===tailId?previous:{scope,postId:tailId};
}

export function mayShowFeedEnd(observed:FeedEnd|null,scope:string,tailId:string|undefined,eligible:boolean):boolean {
  return Boolean(eligible&&tailId&&observed?.scope===scope&&observed.postId===tailId);
}
