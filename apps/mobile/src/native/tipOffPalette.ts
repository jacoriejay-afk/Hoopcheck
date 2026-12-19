export const tipOffOrange = "#FF5A1F";

const light = {
  background: "#FBF8F4", surface: "#FFFFFF", elevatedSurface: "#F1EBE4", foreground: "#191820",
  muted: "#615C66", border: "#DED5D0", accentText: "#AA3614", accentSurface: "#FDE3D5", nav: "#F3EBE4",
  error: "#861D28", errorSurface: "#FCE4E4", success: "#185B40", successSurface: "#DCF2E2",
};
const dark = {
  background: "#14161C", surface: "#22262E", elevatedSurface: "#30353E", foreground: "#F5F4F1",
  muted: "#B1B5C0", border: "#383D46", accentText: "#FF916B", accentSurface: "#462A21", nav: "#1C2129",
  error: "#FFD7D7", errorSurface: "#301916", success: "#A3E5B8", successSurface: "#203629",
};
const materialLight = {
  ...light, background: "#FFF9F6", surface: "#F8EFE9", elevatedSurface: "#F1E5DD",
  foreground: "#211B18", muted: "#635953", border: "#E7D9D0", accentText: "#9F350F", accentSurface: "#FAD7C3", nav: "#F2E5DD",
};
const materialDark = {
  ...dark, background: "#191419", surface: "#272127", elevatedSurface: "#392D35",
  foreground: "#F4ECEF", muted: "#C5B6BF", border: "#40343C", accentText: "#FFAD92", accentSurface: "#593129", nav: "#282228",
};
export function tipOffPalette(isDark: boolean, platform: string) {
  return platform === "android" ? (isDark ? materialDark : materialLight) : isDark ? dark : light;
}

/** Opaque editorial finishes for reading surfaces; live glass stays in the chrome. */
export function tipOffFinish(isDark: boolean, platform: string) {
  const palette = tipOffPalette(isDark, platform);
  return {
    heroStart: isDark ? "#322723" : "#FFF1E6",
    heroEnd: palette.surface,
    outline: isDark ? "#61504A" : "#DCC3B4",
    inset: isDark ? "#1C1F26" : "#F9F4EF",
    skeleton: palette.elevatedSurface,
    selection: palette.accentSurface,
    rim: isDark ? "rgba(255,177,130,.56)" : "rgba(179,67,19,.42)",
    highlight: isDark ? "rgba(255,255,255,.36)" : "rgba(255,255,255,.95)",
  } as const;
}
