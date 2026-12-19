import { createContext } from "react";

/** On native startup, do not paint the signed-out landing while the root resolves the session. */
export const StartupWelcomeContext = createContext(true);
