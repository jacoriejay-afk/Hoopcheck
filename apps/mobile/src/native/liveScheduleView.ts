/** A failed or pending read is never evidence of an empty provider schedule. */
export function liveScheduleView(input: {
 hasSnapshot: boolean;
 linkedRoom: boolean;
 hasLinkedGame: boolean;
 failed: boolean;
 loading: boolean;
 visibleCount: number;
}) {
 if (input.failed) return input.hasSnapshot && (!input.linkedRoom || input.hasLinkedGame) ? "stale" : "error";
 if (input.loading || !input.hasSnapshot) return "checking";
 if (input.linkedRoom) return input.hasLinkedGame ? "visible" : "missing-link";
 return input.visibleCount ? "visible" : "empty";
}
