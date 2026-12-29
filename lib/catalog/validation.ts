import { normalizeIsbn } from "./isbn.ts";
import { copyConditions, isAccessionNumber, type BookFields, type CopyFields } from "./types.ts";

export const bookInputs = [
  { name: "title", label: "Title", limit: 240 },
  { name: "author", label: "Author", limit: 200 },
  { name: "publisher", label: "Publisher", limit: 160 },
  { name: "editionLabel", label: "Edition", limit: 80 },
  { name: "publicationYear", label: "Publication year", limit: 4 },
] as const;

export function normalizeBook(book: BookFields): BookFields {
  if (!book.title || bookInputs.some(({ name, limit }) => book[name].length > limit)) {
    throw new Error("Enter a title and keep the edition details within the displayed limits.");
  }
  const isbn = book.isbn ? (book.isbn.length <= 32 ? normalizeIsbn(book.isbn) : null) : "";
  if (isbn === null) throw new Error("Enter a valid ISBN or leave it blank.");
  const { publicationYear } = book;
  if (publicationYear && (!/^\d{1,4}$/.test(publicationYear) ||
    Number(publicationYear) < 1 || Number(publicationYear) > new Date().getFullYear() + 1)) {
    throw new Error("Enter a valid publication year.");
  }
  return { ...book, isbn, publicationYear: publicationYear ? String(Number(publicationYear)) : "" };
}

export function validCopy({ accession, shelf, condition }: CopyFields) {
  return isAccessionNumber(accession) && Boolean(shelf) && shelf.length <= 80 &&
    copyConditions.some((option) => option === condition);
}
