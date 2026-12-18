// Asphalt is one design system: appearance changes the materials, not the route or content.
export const asphaltPaint = "#FF5A1F";
const stock = {
  background: "#151515", surface: "#1E1E1E", elevatedSurface: "#262626",
  foreground: "#FFFFFF", muted: "#BFBFBA", border: "#42423F", input: "#191919",
  accent: asphaltPaint, accentText: asphaltPaint, accentSurface: "#352018",
  chip: "#272725", onChip: "#F4F4F4", error: "#FFD7D7", errorSurface: "#301916",
  success: "#F4F4F4", successSurface: "#222222",
  glassFill: "rgba(25,25,25,0.88)", glassTint: "rgba(10,10,10,0.68)", glassBorder: "rgba(255,255,255,0.22)",
  glassBrandTint: "rgba(255,90,31,0.18)",
};
export const asphaltPalettes = {
  asphalt: stock,
  light: {
    ...stock, background: "#F1EEE7", surface: "#FFFAF1", elevatedSurface: "#FFFFFF",
    foreground: "#171410", muted: "#5D554A", border: "#B1A797", input: "#FFFAF1",
    accent: "#A63310", accentText: "#A63310", accentSurface: "#FDE3D4",
    chip: "#EDE5D9", onChip: "#372E26", error: "#861D28", errorSurface: "#FCE4E4",
    success: "#185B40", successSurface: "#DCF2E2",
    glassFill: "rgba(255,250,241,0.94)", glassTint: "rgba(241,238,231,0.90)", glassBorder: "rgba(101,85,66,0.32)",
    glassBrandTint: "rgba(255,90,31,0.08)",
  },
  darker: {
    ...stock, background: "#0B0B0B", surface: "#171717", elevatedSurface: "#1E1E1E",
    muted: "#C4C3BF", border: "#383836", input: "#141414", glassFill: "rgba(14,14,14,0.92)",
  },
  orange: {
    ...stock, accentSurface: "#452117", elevatedSurface: "#312017", chip: "#502316",
    glassBrandTint: "rgba(255,90,31,0.24)", glassFill: "rgba(48,24,16,0.94)",
  },
} as const;
export type AsphaltMode = keyof typeof asphaltPalettes;
