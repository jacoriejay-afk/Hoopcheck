// Scoped directory claims and scoped capability execution must be accepted together.
// Legacy posting is preserved only while neither new release gate is enabled.
export function teamFanfeedMode(directoryAccepted, capabilitiesAccepted) {
  const directory = directoryAccepted === "true";
  const capabilities = capabilitiesAccepted === "true";
  if (directory !== capabilities) return "held";
  return directory ? "scoped" : "legacy";
}

// Both existing writers target the men's ID-only feed. A scoped request
// must explicitly name that directory; never alias a women's club ID.
export function mayPublishTeamFanfeedDirectory(mode, directory) {
  return mode === "legacy" ? directory === null || directory === "men" : mode === "scoped" && directory === "men";
}
