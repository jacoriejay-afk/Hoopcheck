// Shared Orange Glass ink, surfaces, and material strength.
export const courtChrome = {
  ink: "#FFFFFF",
  quiet: "#FFF0E7",
  keyline: "#FFD0B0",
  border: "#CE6438",
  dark: ["#6D1D0B", "#A2310D"],
  light: ["#852307", "#AB320B"],
  focus: ["rgba(47,10,2,.52)", "rgba(61,14,3,.30)"],
  pressed: "rgba(49,12,4,.32)",
} as const;

export const courtChromeOpacity = (opaque: boolean, material: string) =>
  opaque ? 1 : material === "clear" ? .87 : material === "tinted" ? .98 : .94;
