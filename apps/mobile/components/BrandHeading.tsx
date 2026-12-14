import { createContext, useContext } from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import { supportsHoopCheckDisplay } from "../src/native/brandGlyphs";
import { supportsEditorialType } from "../src/native/editorialGlyphs";
import { useEditorialType } from "../src/editorialType";
import { useEntryTheme } from "../src/theme";

type HeadingSize = "hero" | "page" | "section" | "label" | "navigation";

export const BrandFontReady = createContext(false);
export function BrandHeading({ children, style, size = "section", tone, ...props }: Omit<TextProps, "children"> & {
  children: string;
  size?: HeadingSize;
  tone?: string;
}) {
  const ready = useContext(BrandFontReady);
  const theme = useEntryTheme();
  const editorial = useEditorialType();
  const fontSize = theme.type.brandHeading[size];
  const isDisplay = size === "hero" || size === "page";
  const supportsBarlow = supportsEditorialType(children);
  // Save the angular house lettering for the first reading level. Condensed
  // bold labels sections; semibold keeps working titles and controls quieter.
  const type: TextStyle = isDisplay && ready && supportsHoopCheckDisplay(children) ? {
    fontFamily: theme.type.display.fontFamily,
    fontSize,
    lineHeight: Math.ceil(fontSize * 1.17),
    letterSpacing: size === "hero" ? .2 : .45,
    textTransform: "uppercase",
  } : {
    ...editorial(size === "label" ? "label" : size === "navigation" ? "action" : "section", children),
    fontSize,
    lineHeight: Math.ceil(fontSize * (supportsBarlow ? 1.22 : 1.34)),
    letterSpacing: supportsBarlow ? (size === "section" ? .35 : .16) : 0,
    writingDirection: "auto",
  };
  return <Text {...props} style={[{ color: tone ?? theme.foreground }, type, style]}>{children}</Text>;
}
