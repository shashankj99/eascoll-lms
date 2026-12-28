import type { calculateFine, LoanPolicy } from "./policy";

export const circulationPath = "/workspace/library";
export const myLoansPath = "/workspace/loans";
export type Mode = "checkout" | "return";
export type MemberRole = "teacher" | "student";
export type LookupKind = "accession" | "borrower";
export type LookupOption = { value: string; label: string; detail?: string };

export function isMemberNumber(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,59}$/.test(value);
}

type Copy = { accession: string; title: string; shelf: string };

export type Preview = Copy & ({
  mode: "checkout";
  borrowerId: string;
  memberNumber: string;
  borrowerName: string;
  dueOn: string;
  requestId: string;
  policy: LoanPolicy;
} | {
  mode: "return";
  loanId: number;
  borrowerName: string;
  memberNumber: string | null;
  dueOn: string;
  fine: ReturnType<typeof calculateFine>;
});

export type CirculationState =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "preview"; preview: Preview }
  | { kind: "saved"; message: string; accession: string };
