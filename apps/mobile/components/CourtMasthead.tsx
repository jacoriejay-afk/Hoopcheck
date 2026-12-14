import type { ReactNode } from "react";
import { GlassSurface } from "./GlassSurface";
import { courtChrome } from "../src/native/courtChrome";

/** The same Orange Glass surface used by the bottom navigation. */
export function CourtMasthead({ children }: { children: ReactNode }) {
  return <GlassSurface testID="court-masthead" navigation branded court style={{paddingHorizontal:10}}>
    {children}
  </GlassSurface>;
}

export const courtMastheadInk = courtChrome.ink;
