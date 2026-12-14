import { BrandMomentMark, type BrandMomentProps } from "./BrandMomentMark";

/* Expo Web keeps the original art without a native or remote player. */
export function BrandMoment({ size = 44 }: BrandMomentProps) {
  return <BrandMomentMark size={size} />;
}
