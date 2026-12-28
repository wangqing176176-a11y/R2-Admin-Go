// Shared by the React verification component and the standalone registration page.
export const EMAIL_CODE_LENGTH = 8;
export const EMAIL_CODE_MAX_LENGTH = EMAIL_CODE_LENGTH;

export function normalizeVerificationCode(value, limit) {
  return String(value ?? "").replace(/[０-９]/g, digit => String(digit.charCodeAt(0) - 0xff10)).replace(/[^0-9]/g, "").slice(0, limit);
}

export function pasteVerificationCode(value, pasted, start, end, length, limit) {
  const digits = normalizeVerificationCode(pasted, limit);
  if (!digits) return { value, cursor: start };
  // A complete copied code replaces the field even when a digit was selected.
  if (digits.length >= length) return { value: digits, cursor: digits.length };
  const next = (value.slice(0, start) + digits + value.slice(end)).slice(0, limit);
  return { value: next, cursor: Math.min(start + digits.length, next.length) };
}

export function verificationSlotSelection(index, valueLength) {
  const start = Math.min(Math.max(index, 0), valueLength);
  return { start, end: Math.min(start + 1, valueLength) };
}

export function verificationSlotAt(slots, x) {
  let nearest = 0;
  let distance = Infinity;
  Array.from(slots).forEach((slot, index) => {
    const rect = slot.getBoundingClientRect();
    const delta = Math.abs(x - (rect.left + rect.width / 2));
    if (delta < distance) { distance = delta; nearest = index; }
  });
  return nearest;
}
