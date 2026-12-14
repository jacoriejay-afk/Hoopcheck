# Build 25 glass compositor check

- Keep live iOS glass in the persistent dock and primary navigation header, plus the existing fixed iOS sheet backing when permitted. Navigation-shaped UI is not an opt-in. New live glass requires an explicit fixed region and an update to the compositor-budget test.
- Moving list content, menus, camera/video controls and other overlays use the existing theme surface instead of sampling what's behind them. The guest Welcome pane and iOS Appearance sample can show their own backdrop without live blur. Existing Android fallback colors and the guest scrim stay intact.
- System Reduce Transparency and the Solid material prevent live sampling; reduced motion disables the optional reflection. Test the text and controls as well as the effect.

Verify on an existing approved iOS device (one Liquid Glass-capable and one fallback if available) and Android device. Compare the same home, Feed, group, message, and media scroll paths before and after using the same release configuration and data. Check changing Automatic/Clear/Tinted/Solid, Reduce Transparency while running, Reduce Motion, a modal opening over a long list, and the camera with a bright scene. Record frame pacing, dropped frames, and devices actually used. Source tests, TypeScript, and browser screenshots do not establish GPU savings or a frame-rate target.
