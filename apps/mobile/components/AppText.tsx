import { Children, createContext, forwardRef, useContext, type ComponentRef } from "react";
import { StyleSheet, Text, type TextProps } from "react-native";
import { EditorialFontReady } from "../src/editorialType";
import { appTextFont } from "../src/native/appTextFont";

const WithinAppText = createContext(false);
const systemFontAliases = new Set(["System", "sans-serif", "system-ui"]);

/**
 * Default mobile type without resetting individual screen styles or text
 * scaling. Explicit brand/metric styles, nested inline runs and unsupported
 * characters stay with their intentional type or native fallback.
 */
export const AppText = forwardRef<ComponentRef<typeof Text>, TextProps>(function AppText({ style, children, ...props }, ref) {
  const ready = useContext(EditorialFontReady);
  const inherited = useContext(WithinAppText);
  const parts = Children.toArray(children);
  const run = parts.every(part => typeof part === "string" || typeof part === "number") ? parts.join("") : null;
  const declared = StyleSheet.flatten(style);
  const heading = props.accessibilityRole === "header" || props.role === "heading";
  const font = appTextFont(ready, run, {
    inherited,
    explicit: Boolean(declared?.fontFamily && !(heading && systemFontAliases.has(declared.fontFamily))),
    italic: declared?.fontStyle === "italic",
    heading,
    weight: declared?.fontWeight,
  });
  return <WithinAppText.Provider value>
    <Text ref={ref} {...props} style={font ? [style, { fontFamily: font, fontWeight: "normal" }] : style}>{children}</Text>
  </WithinAppText.Provider>;
});
