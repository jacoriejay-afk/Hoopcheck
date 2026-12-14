// Shared Orange Glass ink, surfaces, and material strength.
export const courtChrome = {
  ink: "#FFFFFF",
  quiet: "#F0F0F0",
  keyline: "#FF5A1F",
  border: "#59595D",
  dark: ["#08080A", "#222226"],
  light: ["#17171A", "#303036"],
  focus: ["rgba(255,90,31,.24)", "rgba(255,90,31,.11)"],
  pressed: "rgba(255,255,255,.12)",
} as const;

export const courtChromeOpacity = (opaque: boolean, material: string) =>
  opaque ? 1 : material === "clear" ? .79 : material === "tinted" ? .88 : .84;

/** Reflections stay outside the reading area; the rim carries the HoopCheck orange. */
export function chromeReflectionColors(dark: boolean, material: string) {
  const tinted = material === "tinted";
  const clear = material === "clear";
  return {
    crown: dark ? (clear ? "rgba(255,255,255,.13)" : "rgba(255,255,255,.18)") : "rgba(255,255,255,.76)",
    base: dark ? "rgba(0,0,0,.26)" : "rgba(40,40,48,.08)",
    sheen: dark ? "rgba(255,255,255,.64)" : "#FFFFFF",
    orange: tinted ? "rgba(255,90,31,.95)" : clear ? "rgba(255,90,31,.33)" : "rgba(255,90,31,.65)",
  };
}
