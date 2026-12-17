// Device-local icon appearance; the OS is authoritative, not the signed-in account.
// Colors are taken from scripts/render-alternate-icons.py.
export const openingPalettes = {
  Classic: { background: "#040404", ink: "#FFFFFF", light: false },
  Blackout: { background: "#272D36", ink: "#FFFFFF", light: false },
  Orange: { background: "#FF5A1F", ink: "#16110D", light: true },
  Whiteout: { background: "#DED9D0", ink: "#16110D", light: true },
  Gold: { background: "#FFF2B3", ink: "#35210D", light: true },
  Chrome: { background: "#F0F6FF", ink: "#15212F", light: true },
  ElectricBlue: { background: "#265CDD", ink: "#FFFFFF", light: false },
  Stealth: { background: "#27232F", ink: "#FFFFFF", light: false },
  Court: { background: "#8A421F", ink: "#FFFFFF", light: false },
} as const;
export type OpeningIcon = keyof typeof openingPalettes;
export function isOpeningIcon(value: unknown): value is OpeningIcon {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(openingPalettes, value);
}

// Edition-specific finite motion. The visual layer never owns startup readiness.
export const openingEffects = {
  Classic: { accent: "#FF5A1F", shape: "ring", rotation: 0, scale: 0.84 },
  Blackout: { accent: "#A0ABBC", shape: "ring", rotation: -20, scale: 0.78 },
  Orange: { accent: "#FFD2A8", shape: "slash", rotation: -32, scale: 0.86 },
  Whiteout: { accent: "#8C8272", shape: "ring", rotation: 0, scale: 0.92 },
  Gold: { accent: "#B77B22", shape: "ring", rotation: 28, scale: 0.72 },
  Chrome: { accent: "#6889A9", shape: "slash", rotation: -35, scale: 0.82 },
  ElectricBlue: { accent: "#9ACBFF", shape: "slash", rotation: -45, scale: 0.75 },
  Stealth: { accent: "#8876B2", shape: "slash", rotation: 24, scale: 0.85 },
  Court: { accent: "#FFC185", shape: "court", rotation: 0, scale: 0.8 },
} as const satisfies Record<OpeningIcon, { accent: string; shape: "ring" | "slash" | "court"; rotation: number; scale: number }>;
