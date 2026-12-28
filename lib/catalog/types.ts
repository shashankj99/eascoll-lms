export const catalogPath = "/workspace/catalog";
export const maxCopies = 20;
export const maxDepartments = 30;
export const copyConditions = ["good", "fair", "poor"] as const;

export function isAccessionNumber(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$/.test(value);
}

export type Department = { id: number; name: string };
export type BookFields = {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  editionLabel: string;
  publicationYear: string;
};
export type IntakeEdition = BookFields & { id: number };
export type CopyFields = { accession: string; shelf: string; condition: string };

export type LookupResult =
  | { kind: "existing"; edition: IntakeEdition }
  | { kind: "suggestion"; book: BookFields }
  | { kind: "message"; message: string };
