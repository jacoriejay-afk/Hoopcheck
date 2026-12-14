import { createContext, useContext } from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import { supportsHoopCheckDisplay } from "../src/native/brandGlyphs";
import { useEditorialType } from "../src/editorialType";
import { useEntryTheme } from "../src/theme";

export const BrandFontReady = createContext(false);
export function BrandHeading({ children, style, size = "section", tone, ...props }: Omit<TextProps, "children"> & {
  children: string;
  size?: "hero" | "page" | "section" | "label" | "navigation";
  tone?: string;
}) {
  const ready = useContext(BrandFontReady);
  const theme = useEntryTheme();
  const editorial=useEditorialType();
  const sizes = theme.type.brandHeading;
  const fontSize = sizes[size];
  const branded = ready && supportsHoopCheckDisplay(children);
  const type: TextStyle = branded ? {
    fontFamily: theme.type.navigationTitle.fontFamily,
    fontSize,
    lineHeight: Math.ceil(fontSize * 1.17),
    letterSpacing: size === "hero" ? .2 : .55,
    textTransform: "uppercase",
  } : {
    ...editorial("section",children),
    fontSize: size === "label" ? fontSize : fontSize - 1,
    lineHeight: Math.ceil(fontSize * 1.22),
  };
  return <Text {...props} style={[{ color: tone ?? theme.foreground }, type, style]}>{children}</Text>;
}
