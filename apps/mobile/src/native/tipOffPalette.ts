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
