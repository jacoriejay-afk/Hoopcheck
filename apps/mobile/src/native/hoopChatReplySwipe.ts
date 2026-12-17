export const REPLY_SWIPE_THRESHOLD = 48;
const REPLY_SWIPE_MAX_OFFSET = 30;

export function replySwipeDisplacement(translationX: number, direction: "ltr" | "rtl"): number {
  "worklet";
  const sign = direction === "rtl" ? -1 : 1;
  const distance = Math.min(REPLY_SWIPE_MAX_OFFSET, Math.max(0, translationX * sign * 0.55));
  return distance === 0 ? 0 : distance * sign;
}
