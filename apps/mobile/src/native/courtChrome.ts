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
  opaque ? 1 : material === "clear" ? .75 : material === "tinted" ? .84 : .79;

/**
 * Only the older-iOS BlurView fallback needs a static contrast floor. The actual
 * UIGlassEffect keeps its adaptive transparent material, and cards never sample live content.
 * These opacity values preserve at least 4.5:1 foreground contrast even over white/black media
 * in all three Tip-Off themes (see the measured palette test).
 */
export function legacyClearChromeFloor(nav: string, dark: boolean) {
  const alpha = dark ? .70 : .60;
  const [r,g,b]=[1,3,5].map(offset=>parseInt(nav.slice(offset,offset+2),16));
  return `rgba(${r},${g},${b},${alpha})`;
}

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
