// Scoped directory claims and scoped capability execution must be accepted together.
// Legacy posting is preserved only while neither new release gate is enabled.
export function teamFanfeedMode(directoryAccepted, capabilitiesAccepted) {
  const directory = directoryAccepted === "true";
  const capabilities = capabilitiesAccepted === "true";
  if (directory !== capabilities) return "held";
  return directory ? "scoped" : "legacy";
}

// Legacy writers target the men's ID-only feed, so legacy mode may only
// publish to the men's directory (or the historical null default). Scoped
// mode publishes through the directory-bound writer
// (team_hq_publish_moderated_update_scoped), which binds the exact
// directory and club inside the database, so both directories are
// publishable there. Held mode publishes nowhere. A women's club ID is
// never aliased into the men's writer in any mode.
export function mayPublishTeamFanfeedDirectory(mode, directory, womensAccepted = false) {
  return mode === "legacy" ? directory === null || directory === "men" :
    mode === "scoped" && (directory === "men" || (directory === "women" && womensAccepted));
}
