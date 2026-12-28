export type FineEntryKind = "payment" | "waiver";

export function parsePaymentAmount(value: string) {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole + fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function canApplyFineEntry(kind: FineEntryKind, amountMinor: number, remainingMinor: number) {
  return Number.isSafeInteger(amountMinor) && amountMinor > 0 &&
    (kind === "waiver" ? amountMinor === remainingMinor : amountMinor <= remainingMinor);
}

export function fineLoanId(value: string) {
  const id = Number(value);
  return /^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(id) ? id : null;
}
