/**
 * Source-only contract. This is not an endpoint, storage lease, or authorization
 * check by itself. Callers supply only server-resolved, transactionally checked
 * facts. Never pass browser/client security flags through as facts.
 */
export const PROFILE_STORY_HIGHLIGHT_POLICY = "photo-community-profile-v1";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const exact = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const validId = value => typeof value === "string" && uuid.test(value);
const validTime = value => Number.isSafeInteger(value) && value > 0;

/** Public request carries no storage path, user identity, scope override or media receipt. */
export function parseProfileStoryHighlightIntent(input) {
  if (!exact(input, ["storyId", "requestId", "acknowledgement"])
    || !validId(input.storyId) || !validId(input.requestId)
    || input.acknowledgement !== PROFILE_STORY_HIGHLIGHT_POLICY) return null;
  return Object.freeze({ storyId: input.storyId, requestId: input.requestId,
    acknowledgement: PROFILE_STORY_HIGHLIGHT_POLICY });
}

export function canStageProfileStoryHighlight(intent, actor, story, now) {
  const request = parseProfileStoryHighlightIntent(intent);
  return !!request && validTime(now) && validId(actor?.id)
    && actor.player === true && actor.eligible === true && actor.activeSession === true
    && actor.mfaSatisfied === true && actor.canWriteFeed === true
    && actor.profileVisible === true && actor.activeForPublishing === true
    && story?.id === request.storyId && story.ownerId === actor.id
    && story.kind === "story" && story.mediaKind === "photo" && story.audience === "community"
    && story.moderation === "approved" && story.revoked === false && story.shared === false
    && story.ownedPrivatePhoto === true && validTime(story.expiresAt) && now < story.expiresAt;
}

/**
 * Recheck each read and again after any async signing before returning the
 * short-lived URL. A genuinely expired Story may have a separately consented
 * Highlight. An early deletion, takedown or missing lifecycle proof may not.
 */
export function canReadProfileStoryHighlight(highlight, owner, viewer, now) {
  return validTime(now) && validId(highlight?.id) && validId(highlight?.sourceStoryId)
    && validId(highlight?.ownerId) && highlight.ownerId === owner?.id && validId(viewer?.id)
    && owner.profileVisible === true && owner.eligible === true && owner.activeForPublishing === true
    && viewer.eligible === true && viewer.activeSession === true && viewer.mfaSatisfied === true
    && viewer.canReadFeed === true && viewer.blockedEitherWay === false && viewer.canSeeProfile === true
    && highlight.visibility === "eligible_profile_viewers" && highlight.revoked === false
    && highlight.policy === PROFILE_STORY_HIGHLIGHT_POLICY && highlight.mediaKind === "photo"
    && highlight.moderation === "approved" && highlight.independentPrivateAsset === true
    && highlight.sourceAudience === "community"
    && validTime(highlight.copiedAt) && validTime(highlight.sourceExpiresAt)
    && highlight.copiedAt <= now && highlight.copiedAt < highlight.sourceExpiresAt
    && (now < highlight.sourceExpiresAt
      ? highlight.sourceDisposition === "active"
      : highlight.sourceDisposition === "expired_normally");
}
