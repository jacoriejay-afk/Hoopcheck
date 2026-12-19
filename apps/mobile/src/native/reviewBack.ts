type ReviewBackParams = { id?: unknown; directory?: unknown };

const entityId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** A cold review link has no Stack history; return to its source entity, not Home. */
export function reviewBackDestination(routeName: string, params?: ReviewBackParams) {
  const id = typeof params?.id === "string" && entityId.test(params.id) ? params.id : null;
  if (routeName === "teams/[id]/review") {
    const womens = params?.directory === "womens-team";
    if (!id) return womens ? "/womens" as const : "/teams" as const;
    return { pathname: womens ? "/womens/[id]" as const : "/teams/[id]" as const, params: { id, tab: "reviews" } };
  }
  if (routeName === "coaches/[id]/review") {
    return id ? { pathname: "/coaches/[id]" as const, params: { id } } : "/coaches" as const;
  }
  if (routeName === "leagues/[id]/review") {
    return id ? { pathname: "/leagues/[id]" as const, params: { id } } : "/leagues" as const;
  }
  return null;
}

type ReviewBackRouter = { canGoBack(): boolean; back(): void; replace(href: NonNullable<ReturnType<typeof reviewBackDestination>>): void };
export function leaveReview(router: ReviewBackRouter, routeName: string, params: ReviewBackParams) {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  const target = reviewBackDestination(routeName, params);
  if (target) router.replace(target);
}
