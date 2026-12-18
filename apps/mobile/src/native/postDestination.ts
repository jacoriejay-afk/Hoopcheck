export type PostDestination = "feed" | "story" | "reel";
export type DestinationState = "ready" | "held" | "restricted";
export type DestinationAccess = {
  active: boolean;
  canWriteFeed: boolean;
  canWriteStory: boolean;
  storyEnabled: boolean;
  reelViewerEnabled: boolean;
  reelSubmissionsEnabled: boolean;
  player: boolean;
};
/** This controls navigation only. Each destination still verifies access before publishing. */
export function postDestinationState(destination: PostDestination, access: DestinationAccess): DestinationState {
  if (!access.active || !access.canWriteFeed) return "restricted";
  if (destination === "feed") return "ready";
  if (destination === "story") return !access.storyEnabled ? "held" : access.canWriteStory ? "ready" : "restricted";
  if (!access.reelSubmissionsEnabled || !access.reelViewerEnabled) return "held";
  return access.player ? "ready" : "restricted";
}
