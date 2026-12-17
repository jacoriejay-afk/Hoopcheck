import { supportsAsphaltDisplay, supportsEditorialType } from "./editorialGlyphs.ts";

export type AppTextFont = "HCArchivo" | "HCArchivoSemi" | "HCOswald";

/** Only apply bundled fonts to a single supported run. Native fallback retains
 * shaping for long names, mixed alphabets, symbols, and right-to-left text. */
export function appTextFont(
  ready: boolean,
  text: string | null,
  options: { inherited?: boolean; explicit?: boolean; italic?: boolean; heading?: boolean; weight?: string | number },
): AppTextFont | null {
  if (!ready || options.inherited || options.explicit || options.italic || !text?.trim() ) return null;
  if (options.heading && supportsAsphaltDisplay(text)) return "HCOswald";
  if (!supportsEditorialType(text)) return null;
  const weight = options.weight === "bold" ? 700 : Number(options.weight ?? 400);
  if (weight >= 800 || (weight > 0 && weight < 400)) return null;
  return weight >= 500 ? "HCArchivoSemi" : "HCArchivo";
}
