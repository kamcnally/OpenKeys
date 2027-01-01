/** Days a child played in kid mode (local dates, YYYY-MM-DD), for the grown-ups panel. */
export const KID_DAYS_KEY = 'kidDays';

/** How many recent days are kept. */
const KEEP = 60;

/** A date as YYYY-MM-DD in local time (a day starts at the child's midnight, not UTC's). */
export function localDay(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The list with this day added once, newest last, trimmed to the last 60 days played. */
export function addDay(days: readonly string[], day: string): string[] {
  if (days.includes(day)) return [...days];
  return [...days, day].sort().slice(-KEEP);
}

/** Days played in the `count` days ending today (today included). */
export function daysPlayedIn(days: readonly string[], count: number, today: Date = new Date()): number {
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1));
  const first = localDay(from);
  const last = localDay(today);
  return days.filter((d) => d >= first && d <= last).length;
}
