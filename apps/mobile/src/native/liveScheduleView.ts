export type NativeScheduleSection = "upcoming" | "past" | "my-teams";

export function nativeScheduleSection(value: unknown): NativeScheduleSection {
 if (value === "past" || value === "results") return "past";
 return value === "my-teams" ? "my-teams" : "upcoming";
}

export function nativeScheduleParams(side: "mens" | "womens", section: NativeScheduleSection, gameId?: string) {
 return { side, ...(section === "upcoming" ? {} : { section }), ...(gameId ? { gameId } : {}) };
}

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
