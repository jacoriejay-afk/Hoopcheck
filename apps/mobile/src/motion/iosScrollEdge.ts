// The iOS spec uses one continuous driver, not a state toggle or a spring.
export const IOS_HEADER_COLLAPSE_DISTANCE=52;
export const IOS_HEADER_COLLAPSED_MARK_SCALE=.82;
export function iosScrollEdgeProgress(offset:number):number{
  "worklet";
  if(!Number.isFinite(offset))return 0;
  return Math.min(1,Math.max(0,offset/IOS_HEADER_COLLAPSE_DISTANCE));
}
