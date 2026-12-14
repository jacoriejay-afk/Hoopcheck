# Workstream E: cold-start handoff

Baseline: `b8137f21cf57c6a8560d53e9ff6d282896a0f335` (`perf/alive-fast-b`).

- The first native root layout requests OS splash dismissal immediately. The existing 1.5-second watchdog is cleared only after Expo's hide call completes; if the first call fails or stalls, the other trigger can make one more attempt. Web does not initialize the native splash bridge or start its timer.
- The signed-in, signed-out, pending-signup, app-lock, MFA, font and session recovery paths keep their existing gates. The navigator still mounts while fonts load. The startup artwork is decorative only; its MP4 can open only during cancellable idle time after the static poster settles, with no forced decoding deadline. A busy or unsupported runtime keeps the poster; no minimum display time was added.
- Installed Expo SDK54 configuration introspection (no native compile) returned Android `newArchEnabled=true` and `hermesEnabled=true`, and iOS `newArchEnabled=true` and `expo.jsEngine=hermes`. No app, dependency, or build configuration changes were needed.

## What remains for device acceptance

Compare the accepted before/after candidate on the same physical iOS and Android devices after the next separately approved compatible build. Use the same settings and account, completely close the app, then record icon tap → first in-app paint → first usable signed-in Home (or signed-out Welcome). Repeat using the same network conditions, then once with slow/offline connectivity. On the same devices, validate Reduced Motion, backgrounding during startup, Face ID/fingerprint and MFA before private access, and a failed session read followed by Retry. The JS fixture is not evidence of native frame timings, Hermes runtime identity in an installed binary, or touch/biometric delivery.

## Stacked export measurement

On the same local Expo SDK and synthetic configuration, the production-mode Android Hermes bytecode was 11,265,274 bytes at the B baseline and 11,298,172 bytes after the D/C/E/F/G stack (+32,898 bytes, +0.29%). This counts the entry bytecode, not APK/native module weight or a download size. The aggregate delta cannot be attributed to E alone. No cold-start latency claim is inferred from bytes.
