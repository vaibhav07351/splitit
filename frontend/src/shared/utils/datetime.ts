const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** A date (YYYY-MM-DD, read as local midnight) or a full ISO time; null when unreadable. */
function toDate(value: string): Date | null {
  const d = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "20 Dec" for a date (YYYY-MM-DD or a full ISO time), in the phone's time zone. */
export function formatDay(value: string): string {
  const d = toDate(value);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : '';
}

/** "19 Dec 2026" for a date (YYYY-MM-DD or a full ISO time), in the phone's time zone. */
export function formatFullDay(value: string): string {
  const d = toDate(value);
  return d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '';
}

/** A YYYY-MM-DD day as a local-midnight Date (null when unreadable). */
export function dayToDate(day: string): Date | null {
  return day.length === 10 ? toDate(day) : null;
}

/** "December 2026" for a month (YYYY-MM). */
export function formatMonthYear(month: string): string {
  const [year = '', m] = month.split('-');
  return `${LONG_MONTHS[Number(m) - 1] ?? ''} ${year}`;
}

/** "Dec" for a date (YYYY-MM-DD or a full ISO time), in the phone's time zone. */
export function formatMonth(value: string): string {
  const d = toDate(value);
  return d ? (MONTHS[d.getMonth()] ?? '') : '';
}

/** The phone-local calendar day of a date or ISO time, as YYYY-MM-DD ('' when unreadable). */
export function localDay(value: string): string {
  const d = toDate(value);
  if (!d) {
    return '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days from one YYYY-MM-DD day to another (0 for the same day, or when unreadable). */
export function daysBetween(first: string, last: string): number {
  const [from, to] = [dayToDate(first), dayToDate(last)];
  // Rounded, because a day is 23 or 25 hours where clocks change.
  return from && to ? Math.round((to.getTime() - from.getTime()) / DAY_MS) : 0;
}

/** The same time of day on another day (YYYY-MM-DD), as an ISO time. */
export function moveToDay(iso: string, day: string): string {
  const time = toDate(iso);
  const date = dayToDate(day);
  if (!time || !date) {
    return iso;
  }
  date.setHours(time.getHours(), time.getMinutes(), time.getSeconds());
  return date.toISOString();
}

/** "20 Dec", "19 to 20 Dec", "30 Dec to 2 Jan", "From 19 Dec", or "" when there are no dates. */
export function formatDateRange(start: string | null, end: string | null): string {
  if (start && end && start === end) {
    return formatDay(start);
  }
  if (start && end) {
    const [s, e] = [formatDay(start), formatDay(end)];
    const sameMonth = start.slice(0, 7) === end.slice(0, 7);
    return sameMonth ? `${s.split(' ')[0]} to ${e}` : `${s} to ${e}`;
  }
  if (start) {
    return `From ${formatDay(start)}`;
  }
  return end ? `Until ${formatDay(end)}` : '';
}

/** "1:34 pm" in the phone's time zone. */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}
