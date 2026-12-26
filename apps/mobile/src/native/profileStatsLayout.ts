/** Keep complete account-stat labels readable at narrow widths and large system type.
 * Available width is the actual content width after horizontal safe areas and padding.
 */
export function profileStatsLayout(availableWidth: number, fontScale: number) {
  const effective = Math.max(0,availableWidth)/Math.max(1,fontScale);
  return effective < 190 ? {columns:1,basis:"100%"} as const :
    effective < 320 ? {columns:2,basis:"50%"} as const :
    {columns:4,basis:"25%"} as const;
}
