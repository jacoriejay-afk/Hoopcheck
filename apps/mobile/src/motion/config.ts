import { Easing, ReduceMotion } from "react-native-reanimated";

// Transform/opacity only. All animated surfaces share the same UI-thread policy.
export const motion = {
  screenTransition: 240,
  entryTransition: 240,
  pressFeedback: 55,
  tabSettle: 200,
  tabGlyphSettle: 130,
  tabIconPress: 0.97,
  dockHoldScale: 0.94, // A slightly stronger, bounded Quick Court hold response.
  menuReveal: 140,
  progress: 180,
  fade: 140,
  shortFade: 80,
  logo: 500,
  splashDeadline: 1500,
  skeletonDelay: 300,
  shimmer: 1100,
  loadingOrbit: 1200,
  shimmerWidth: 64,
  stagger: 16,
  maxStagger: 5,
  searchDelay: 150,
  spring: { damping: 22, stiffness: 260, mass: 0.8, reduceMotion: ReduceMotion.System },
  easeOut: Easing.bezier(0.23, 1, 0.32, 1),
  timing: { duration: 160, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System },
} as const;
