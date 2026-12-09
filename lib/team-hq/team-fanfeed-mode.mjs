// Scoped directory claims and scoped capability execution must be accepted together.
// Legacy posting is preserved only while neither new release gate is enabled.
export function teamFanfeedMode(directoryAccepted, capabilitiesAccepted) {
  const directory = directoryAccepted === "true";
  const capabilities = capabilitiesAccepted === "true";
  if (directory !== capabilities) return "held";
  return directory ? "scoped" : "legacy";
}
