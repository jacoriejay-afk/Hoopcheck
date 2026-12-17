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
