import { bundleThemeTokens } from "./bundleThemeTokens.ts";

export type ThemeFamily = "asphalt" | "night" | "playground" | "mixtape";
export type BundleMode = "standard" | "light" | "darker" | "alternate";
export const bundleAssets = {
  asphalt: bundleThemeTokens.asphalt,
  night: bundleThemeTokens.night,
  playground: bundleThemeTokens.playground,
  mixtape: bundleThemeTokens.mixtape,
} as const;
type Variable = `--${string}`;
export function resolveBundleTokens(family: ThemeFamily, mode: BundleMode): Readonly<Record<Variable, string | undefined>> {
  const base = bundleAssets[family];
  return family === "asphalt" && mode !== "standard" ? { ...base, ...bundleThemeTokens[`asphalt + ${mode}`] } : base;
}

function colorParts(color: string) {
  if (color.startsWith("#")) return [1,3,5].map(index => parseInt(color.slice(index,index+2),16));
  return color.match(/[\d.]+/g)?.map(Number) ?? [];
}
export function opaqueBundleColor(color: string, background: string) {
  if (color.startsWith("#")) return color;
  const [r,g,b,a=1]=colorParts(color);
  const base=colorParts(background);
  return "#" + [r,g,b].map((v,i)=>Math.round(v*a+base[i]*(1-a)).toString(16).padStart(2,"0")).join("");
}
function luminosity(color: string) {
  return colorParts(color).slice(0,3).map(x=>x/255).reduce((sum,x,i)=>sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0);
}
export function themeContrast(a: string, b: string) {
  const l=luminosity(a), r=luminosity(b);
  return (Math.max(l,r)+.05)/(Math.min(l,r)+.05);
}
export function safeBundleInk(color: string, background: string, fallback: string) {
  return themeContrast(color,background)>=4.5 ? color : fallback;
}
export function numericFont(family: ThemeFamily) {
  return family === "playground" || family === "mixtape" ? "HCAnton" : "HCOswald";
}
