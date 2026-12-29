export type CsvCell = string | number | null;

function cellText(value: CsvCell) {
  if (value === null) return "";
  if (typeof value === "number") return String(value);

  const sample = value.normalize("NFKC");
  const dangerous = /^[\t\r\n]/.test(sample) || /^[\s\u0000-\u001f]*[=+\-@]/.test(sample);
  const text = dangerous ? "'" + value : value;
  return '"' + text.replace(/"/g, '""') + '"';
}

export function makeCsv(headers: string[], rows: CsvCell[][]) {
  return [headers, ...rows].map((row) => row.map(cellText).join(",")).join("\r\n") + "\r\n";
}
