/*
  Date helpers.

  We store days as local "YYYY-MM-DD" strings ("day keys") instead of timestamps.
  Why: timestamps are UTC, so something done at 11pm in Belgrade can land on the
  *next* day. Day keys are always the day you actually see on your calendar, and
  they sort correctly as plain strings ("2026-12-09" < "2026-12-19").
*/

const pad = n => String(n).padStart(2, '0');

export function toKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// new Date("2026-12-19") would be parsed as UTC midnight, so we build it by hand.
export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// The clock "today" is read from. Tests swap it with setClock() to pretend
// it's a certain day; the app itself never changes it.
let clock = () => new Date();
export const now = () => clock();
export function setClock(fn) { clock = fn ?? (() => new Date()); }

export const todayKey = () => toKey(clock());

export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

// 0 = Sunday … 6 = Saturday (same as Date.getDay)
export const weekday = key => fromKey(key).getDay();

// Monday-first index (0 = Monday … 6 = Sunday), used for calendar rows
export const mondayIndex = key => (weekday(key) + 6) % 7;

// Order the weekday pickers show: Monday first
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function formatLong(key) {
  return fromKey(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

export function formatShort(key) {
  return fromKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatMonth(year, month) {
  return new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

// "Today", "Yesterday", "Tomorrow" or the weekday name
export function relativeDay(key) {
  const t = todayKey();
  if (key === t) return 'Today';
  if (key === addDays(t, -1)) return 'Yesterday';
  if (key === addDays(t, 1)) return 'Tomorrow';
  return fromKey(key).toLocaleDateString(undefined, { weekday: 'long' });
}

// A month as a flat array for a 7-column grid: null = empty cell before the 1st
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7; // Monday-first
  const cells = Array(blanks).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(toKey(new Date(year, month, d)));
  return cells;
}

// Human text for a habit's repeat days
export function scheduleText(days) {
  const set = [...days].sort();
  const s = set.join();
  if (set.length === 7) return 'Every day';
  if (s === '1,2,3,4,5') return 'Weekdays';
  if (s === '0,6') return 'Weekends';
  if (!set.length) return 'Never';
  return WEEK_ORDER.filter(d => set.includes(d)).map(d => DAY_SHORT[d]).join(', ');
}
