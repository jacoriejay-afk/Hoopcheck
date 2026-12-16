// Keep the title and metadata colors paired with the masthead gradient.
// Preserve the already approved fan-court palette in both themes.
const darkCourt = {
  surface: "#161316", gradient: ["#141317", "#301A13", "#211716"],
  title: "#FFFAF7", label: "#FFAC78", detail: "#E1D3CE",
  border: "#603828", courtLine: "#78412A", emblem: "#312019",
} as const;

const lightCourt = {
  surface: "#FFF8F3", gradient: ["#FFF8F3", "#FFE3D2", "#FFF4ED"],
  title: "#171717", label: "#67331C", detail: "#43352F",
  border: "#D6B8A8", courtLine: "#D9A78E", emblem: "#FFF3EA",
} as const;

export function groupMastheadPalette(dark: boolean, fanCourt: boolean) {
  return dark || fanCourt ? darkCourt : lightCourt;
}
