// The supplied TTF contains Basic Latin letters, digits, and space only.
// Platforms can fill in normal punctuation; don't mix display and fallback alphabets.
export function supportsHoopCheckDisplay(value: string): boolean {
  return /[A-Za-z0-9]/.test(value) && /^[A-Za-z0-9 .,:!?&'’‘“”"()\-–—/]+$/.test(value);
}
