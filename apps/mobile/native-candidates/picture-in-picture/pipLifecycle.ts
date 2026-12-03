// Background playback is allowed only after a confirmed native PiP start.
export function officialPipPlaybackAllowed(permitted: boolean, foreground: boolean, confirmedFloating: boolean): boolean {
  return permitted && (foreground || confirmedFloating);
}
export function officialPipBackgroundAllowed(permitted: boolean, confirmedFloating: boolean): boolean {
  return permitted && confirmedFloating;
}
