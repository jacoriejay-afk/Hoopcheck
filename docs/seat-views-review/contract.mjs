// REVIEW ONLY. Not an API, upload handler, ACL, or publication permission.
// Evaluate only opaque, server-verified snapshots, never request-body assertions.
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const digest = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const label = (value, max) => typeof value === "string" && value.length > 0 &&
 value.length <= max && value === value.trim() && !/[\p{Cc}\p{Cf}<>]/u.test(value);

export function evaluateSeatView({entry, attendance, venue, section, publicConsent, derivative, moderation, privacy} = {}) {
 if (!entry || !attendance || !venue || !section || !publicConsent || !derivative || !moderation || !privacy) return null;
 if (!uuid(entry.publicId) || !uuid(entry.ownerId) || !uuid(entry.attendanceId) ||
     !uuid(entry.venueId) || !uuid(entry.sectionId) || !digest(entry.derivativeDigest) ||
     entry.state !== "published" || entry.withdrawnAt !== null || entry.publicAccessCurrent !== true) return null;
 if (attendance.id !== entry.attendanceId || attendance.ownerId !== entry.ownerId ||
     attendance.venueId !== entry.venueId || attendance.proof !== "venue_attestation" ||
     attendance.status !== "confirmed" || attendance.current !== true) return null;
 if (venue.id !== entry.venueId || venue.current !== true || venue.publicDirectoryVerified !== true || !label(venue.name,160) ||
     section.id !== entry.sectionId || section.venueId !== venue.id ||
     section.current !== true || section.canonicalSectionVerified !== true || !label(section.publicLabel,48)) return null;
 if (publicConsent.ownerId !== entry.ownerId || publicConsent.publicId !== entry.publicId ||
     publicConsent.venueId !== venue.id || publicConsent.sectionId !== section.id ||
     publicConsent.derivativeDigest !== entry.derivativeDigest ||
     publicConsent.purpose !== "public_seat_view_v1" || publicConsent.explicit !== true || publicConsent.revokedAt !== null ||
     publicConsent.rightsAttested !== true) return null;
 if (derivative.digest !== entry.derivativeDigest || derivative.variant !== "clean_still_jpeg" ||
     derivative.metadataStripped !== true || derivative.redecodedVerified !== true ||
     derivative.originalPrivate !== true) return null;
 for (const proof of [moderation, privacy]) {
   if (proof.derivativeDigest !== derivative.digest || proof.publicId !== entry.publicId ||
       proof.current !== true || proof.decision !== "approved") return null;
 }
 // Generic image policy is not a visual privacy review. Scan the final pixels
 // for ticket text/QR, faces, names, and private location clues as well.
 if (privacy.scope !== "seat_view_visual_privacy_v1" || privacy.clearedSensitivePixels !== true) return null;
 // No URL, coordinates, game/time, owner, attestation or ticket data.
 return {id:entry.publicId,venueName:venue.name,sectionLabel:section.publicLabel};
}
