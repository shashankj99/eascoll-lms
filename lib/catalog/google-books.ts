import "server-only";
import { normalizeIsbn } from "./isbn";
import type { BookFields } from "./types";

type VolumeInfo = {
  industryIdentifiers?: { identifier?: unknown }[];
  title?: unknown;
  authors?: unknown[];
  publisher?: unknown;
  publishedDate?: unknown;
};

function metadataText(value: unknown, limit: number) {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

export async function suggestBook(isbn: string, apiKey: string): Promise<BookFields | null> {
  const url = new URL("https://www.googleapis.com/books/v1/volumes");
  url.searchParams.set("q", "isbn:" + isbn);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("maxResults", "5");
  url.searchParams.set("fields", "items(volumeInfo(title,authors,publisher,publishedDate,industryIdentifiers))");
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error("Book lookup failed.");

  const { items } = await response.json() as { items?: { volumeInfo?: VolumeInfo }[] };
  const info = items?.map((item) => item.volumeInfo).find((volume) =>
    volume?.industryIdentifiers?.some(({ identifier }) =>
      typeof identifier === "string" && identifier.length <= 32 && normalizeIsbn(identifier) === isbn,
    ),
  );
  const title = metadataText(info?.title, 240);
  if (!info || !title) return null;
  const authors = Array.isArray(info.authors)
    ? info.authors.slice(0, 15).filter((name): name is string => typeof name === "string").join(", ")
    : "";
  const year = metadataText(info.publishedDate, 24).match(/^\d{4}(?=-|$)/)?.[0] ?? "";

  return {
    isbn,
    title,
    author: metadataText(authors, 200),
    publisher: metadataText(info.publisher, 160),
    editionLabel: "",
    publicationYear: Number(year) > 0 && Number(year) <= new Date().getFullYear() + 1 ? year : "",
  };
}
