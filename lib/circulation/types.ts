export const circulationPath = "/workspace/library";
export const myLoansPath = "/workspace/loans";
export type Mode = "checkout" | "return";

type Copy = { accession: string; title: string; shelf: string };

export type Preview = Copy & ({
  mode: "checkout";
  borrowerId: string;
  borrowerEmail: string;
  borrowerName: string;
  dueOn: string;
  requestId: string;
} | {
  mode: "return";
  loanId: number;
  borrowerName: string;
  dueOn: string;
});

export type CirculationState =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  | { kind: "preview"; preview: Preview }
  | { kind: "saved"; message: string; accession: string };
