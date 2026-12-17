/** Small phone-number helpers shared by the tools, the webhook and the UI. */

/** E.164 digits only, no "+" (WhatsApp expects this form for `to`). */
export function normalizePhone(input: string): string {
  return input.replace(/[^\d]/g, "");
}

export function isValidPhone(input: string): boolean {
  const digits = normalizePhone(input);
  return digits.length >= 8 && digits.length <= 15;
}

/** "+234 803 555 0142" for display; deliberately simple, no country database. */
export function formatPhone(input: string): string {
  const digits = normalizePhone(input);
  if (digits.length === 13 && digits.startsWith("234")) {
    return `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `+234 ${digits.slice(1, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 12 && digits.startsWith("1")) {
    return `+${digits[0]} (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return `+${digits.replace(/(\d{3})(?=\d)/g, "$1 ").trim()}`;
}

/** "AO" for Amara Okonkwo — used by the chat list avatars. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
