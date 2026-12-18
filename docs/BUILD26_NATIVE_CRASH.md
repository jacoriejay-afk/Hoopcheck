# Build 26 iOS native incident

Incident A361CF11-F341-422A-A05E-8878EBE6D2D8, 0.2.0 (26).
The supplied report shows EXC_BAD_ACCESS at 0x42 on Hermes JS thread and simultaneous TurboModuleConvertUtils::convertNSExceptionToJSError on the native invoker queue. React Native 0.81.5 contains this unsafe path. Upstream https://github.com/react/react-native/pull/56265 rethrows the original native exception instead of converting on the background queue. The local adaptation retains the synchronous 0.81.5 branch. Logging identifies module, method and exception name only, not argument values or exception reason. This is a diagnostic/heap-corruption correction, not proof the initial exception is fixed.

Release gates: verify prebuild source property and actual iOS source compilation, obtain original exception module and selector from device console or crash diagnostics, repair triggering operation, repeat the recording/editor sequence on physical iPhone, confirm camera-to-feed publication and draft recovery. Build 26 remains NO-GO; no OTA, submission or public release as part of this PR.
