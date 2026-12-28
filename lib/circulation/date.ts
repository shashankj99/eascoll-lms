const collegeDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function currentCollegeDate(timestamp = Date.now()) {
  const parts = collegeDate.formatToParts(timestamp);
  return ["year", "month", "day"].map((kind) => parts.find(({ type }) => type === kind)?.value).join("-");
}

const dayMs = 86_400_000;

export function addCalendarDays(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * dayMs).toISOString().slice(0, 10);
}

export function calendarDaysBetween(start: string, end: string) {
  return (Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / dayMs;
}

export function isCalendarDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const time = new Date(date + "T00:00:00Z");
  return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 10) === date;
}
