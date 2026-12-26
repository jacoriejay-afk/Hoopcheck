// Register ordinary Expo Router exactly as before unless the independently
// pinned isolated review configuration is explicitly valid on iOS.
import { nativeEnvironment, reviewEntryAvailable, selectPinnedReviewEnvironment } from "./src/lib/runtimeEnvironment.ts";
function startOrdinary() {
  nativeEnvironment();
  require("expo-router/entry");
}
if (!reviewEntryAvailable()) {
  startOrdinary();
} else {
  const { Platform, View, Text, Pressable } = require("react-native");
  if (Platform.OS !== "ios") {
    startOrdinary();
  } else {
    const React = require("react");
    const { registerRootComponent } = require("expo");
    const { createElement: h, useRef, useState } = React;
    function EntryChoice() {
      const started = useRef(false);
      const [root, setRoot] = useState(null);
      const [failed, setFailed] = useState(false);
      const choose = (review) => {
        if (started.current) return;
        started.current = true;
        try {
          if (review) selectPinnedReviewEnvironment();
          nativeEnvironment(); // seal before importing Router or any route module
          const { ExpoRoot } = require("expo-router");
          const context = require.context("./app", true, /^(?:\.\/)(?!(?:(?:.*\+api)|(?:\+html))\.[tj]sx?$).+\.[tj]sx?$/);
          setRoot(h(ExpoRoot, { context }));
        } catch {
          // Explicit failed selection never falls back to the ordinary context.
          setFailed(true);
        }
      };
      if (root) return root;
      const buttonStyle={padding:16,borderRadius:10,backgroundColor:"#182433",marginTop:12};
      return h(View,{style:{flex:1,justifyContent:"center",padding:24,backgroundColor:"#ffffff"}},
        h(Text,{accessibilityRole:"header",style:{fontSize:27,fontWeight:"700",color:"#182433"}},"HoopCheck"),
        h(Text,{style:{fontSize:16,color:"#182433",marginTop:10}},failed?"The selected environment could not start. Close and reopen the app.":"Continue normally, or select the isolated App Review environment. Review access requires the enrolled account and normal sign-in and verification."),
        failed?null:h(Pressable,{accessibilityRole:"button",style:buttonStyle,onPress:()=>choose(false)},h(Text,{style:{color:"#ffffff",fontWeight:"600"}},"Continue to HoopCheck")),
        failed?null:h(Pressable,{accessibilityRole:"button",style:buttonStyle,onPress:()=>choose(true)},h(Text,{style:{color:"#ffffff",fontWeight:"600"}},"App Review — isolated")));
    }
    registerRootComponent(EntryChoice);
  }
}
