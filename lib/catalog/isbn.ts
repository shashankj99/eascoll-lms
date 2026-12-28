function checkDigit(prefix: string) {
  const sum = Array.from(prefix).reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3),
    0,
  );
  return String((10 - sum % 10) % 10);
}

export function isPublisherIsbn(value: string) {
  return /^(978\d|979[1-9])\d{9}$/.test(value) &&
    checkDigit(value.slice(0, 12)) === value[12];
}

export function normalizeIsbn(value: string): string | null {
  const compact = value.replace(/[\s-]/g, "").toUpperCase();
  if (isPublisherIsbn(compact)) return compact;
  if (!/^\d{9}[\dX]$/.test(compact)) return null;
  const sum = Array.from(compact).reduce(
    (total, digit, index) => total + (digit === "X" ? 10 : Number(digit)) * (10 - index),
    0,
  );
  if (sum % 11 !== 0) return null;
  const prefix = "978" + compact.slice(0, 9);
  return prefix + checkDigit(prefix);
}
