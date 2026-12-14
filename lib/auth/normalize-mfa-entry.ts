// Preserve the six ASCII digits expected by TOTP verification, including Arabic RTL keyboards.
export function normalizeMfaEntry(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, digit =>
    String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660))
  ).replace(/\D/g, "").slice(0, 6);
}
