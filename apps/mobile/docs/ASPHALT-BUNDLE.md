# Tip-Off Mobile Appearance
Tip-Off replaces the earlier Asphalt draft. The app ships Light and Dark only while preserving existing Light/Dark setting keys. An old Alternate, Midnight, or System value falls back to Dark. Other device preferences and account controls do not change.

- Home uses the original HoopCheck wordmark, HoopCheck Display, and Barlow. System type handles missing glyphs and mixed-script runs. The mockup's fictional review score is not shown in the app.
- On iOS the floating dock separates Profile from the primary tabs. The Home header and dock sample scrolling content behind them. Supported iOS uses the native clear material by default with no opaque paint above it; an explicit tinted setting stays regular. Reduce Transparency and the Solid setting keep a solid material. In-flow headers do not claim scroll-through. On Android, the dock is anchored with labeled destinations, an active capsule, and touch ripples. The camera, search, profile and membership access rules do not change.
- iOS press compression and release springs are on the tab visuals, never the glass or hitboxes. Selection haptics follow the user's haptics setting. Reduced Motion removes the spring and glyph transition while preserving pressed/selected feedback. Native drill-in stack transitions and edge-back gestures are retained.
- The mobile web rendering approximates the iOS material for local comparison only.

Still requires physical iPhone and Android acceptance for native compositing, motion, touch, accessibility and safe areas. This is source only: no merge, build, deployment, or OTA.
