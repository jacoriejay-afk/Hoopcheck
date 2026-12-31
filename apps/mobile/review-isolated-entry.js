// Isolated auth only. Resolve the pinned context before loading UI.
require("react-native-url-polyfill/auto");
const { nativeEnvironment } = require("./src/lib/runtimeEnvironment");
if (nativeEnvironment().mode !== "apple-review") throw Error("Isolated review unavailable");
const { registerRootComponent } = require("expo");
registerRootComponent(require("./review-isolated-sign-in").default);
