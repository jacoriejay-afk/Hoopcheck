export function feedPhotoStep(x: number, y: number, rtl: boolean): -1 | 0 | 1 {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) < 44 || Math.abs(x) <= Math.abs(y) * 1.25) return 0;
  return (rtl ? x > 0 : x < 0) ? 1 : -1;
}

export function stepFeedPhoto(index: number, step: number, count: number): number {
  return Math.max(0, Math.min(count - 1, index + Math.sign(step)));
}
