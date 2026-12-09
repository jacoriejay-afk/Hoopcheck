// Club-derived authorization requires a new directory-scoped transactional
// writer; it must not inherit the service-role legacy mutation path.
export function mayModerateLegacyFanGroup({scoped, explicitType, isPlatformAdmin, isPlatformModerator, hasPlatformAppointment}) {
  if (isPlatformAdmin === true || (hasPlatformAppointment === true && isPlatformModerator === true)) return true;
  if (explicitType === "platform") return true;
  if (explicitType === "fan_co_moderator") return true;
  return scoped === false && explicitType === "club_admin";
}
