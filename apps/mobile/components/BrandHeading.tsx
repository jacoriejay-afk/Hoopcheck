import { createContext, useContext } from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import { supportsHoopCheckDisplay, supportsEditorialType } from "../src/native/editorialGlyphs";
import { EditorialFontReady, useEditorialType } from "../src/editorialType";
import { useEntryTheme } from "../src/theme";

type HeadingSize = "hero" | "page" | "section" | "label" | "navigation";

export const BrandFontReady = createContext(false);
export function BrandHeading({ children, style, size = "section", tone, ...props }: Omit<TextProps, "children"> & {
  children: string;
  size?: HeadingSize;
  tone?: string;
}) {
  const ready = useContext(EditorialFontReady);
  const theme = useEntryTheme();
  const editorial = useEditorialType();
  const fontSize = theme.type.brandHeading[size];
  const isDisplay = size !== "label";
  const supportsBody = supportsEditorialType(children);
  // Brand display for supported headings; Barlow and native type handle the rest.
  const type: TextStyle = isDisplay && ready && supportsHoopCheckDisplay(children.toLocaleUpperCase()) ? {
    fontFamily: "HoopCheckDisplay",
    fontSize,
    lineHeight: Math.ceil(fontSize * 1.17),
    letterSpacing: size === "hero" ? .2 : .45,
    textTransform: "uppercase",
  } : {
    ...editorial(size === "label" ? "label" : "action", children),
    fontSize,
    lineHeight: Math.ceil(fontSize * (supportsBody ? 1.22 : 1.34)),
    letterSpacing: supportsBody ? (size === "section" ? .35 : .16) : 0,
    writingDirection: "auto",
  };
  return <Text {...props} style={[{ color: tone ?? theme.foreground }, type, style]}>{children}</Text>;
}
