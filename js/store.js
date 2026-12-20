/*
  Store: the app's data and every rule about it.

  Views never change data directly. They call an action here (addItem,
  lockPlan, finishDay…). Each action changes `state`, saves it, and tells
  everyone who subscribed that something changed, so the screen can redraw.
  One place for the rules = one place to look when something is wrong.

  The daily cycle:
    1. Plan a day (editable)  -> lockPlan()   the list is frozen
    2. Live the day (list is read-only)
    3. Finish day             -> finishDay()  swipe results + optional reasons
    4. Plan the next day, and around again.

  Shape of the data:
    items: the templates
      { id, type: 'habit', title, days: [0-6], createdAt: dayKey, order }
      { id, type: 'todo',  title, date: dayKey, order, carriedFrom? }
    days: the records, keyed by day
      '2026-12-19': {
        planned: true,
        plan: [{ itemId, title, type }],      // frozen copy made by lockPlan
        finished: true, finishedAt, skipped?,
        results: [{ itemId, title, type, status: 'done' | 'missed', reason? }],
        carried: [itemId], carriedTo,         // to-dos moved to the next day
        rating: 1-5                           // "how was your day?"
      }
    notes:  { '2026-12-19': 'free text' }     // one journal note per day
    quotes: [{ id, text, author }]
  The plan and results copy titles, so editing or deleting a habit later
  never changes a locked plan or rewrites history.
*/

import { loadState, saveState } from './storage.js';
import { todayKey, addDays, weekday, toKey } from './dates.js';

const listeners = new Set();
// Loaded at the very end of this file, once every constant it needs exists
let state;

function freshState() {
  // theme: 'time' (light 07–17, dark 17–07), 'system', 'light' or 'dark'
  return {
    version: 1, items: [], days: {}, notes: {}, quotes: [],
    reminders: suggestedReminders(),
    settings: {
      theme: 'time', themeV: 2, startedOn: todayKey(),
      remindFrom: '08:00', remindTo: '22:00', // interval reminders only nudge inside these hours
      notify: false, // system notifications, once you allow them
      remindersSeeded: true,
    },
  };
}

// Fills in anything missing, so older or hand-edited saves still load.
function migrate(saved) {
  const base = freshState();
  if (!saved || typeof saved !== 'object') return base;
  const settings = { ...base.settings, ...saved.settings };
  // Saves from before the time-based theme existed: the old default ("system") becomes "time"
  if (saved.settings?.themeV !== 2) { // look at the saved value: the defaults already say 2
    if (settings.theme === 'system') settings.theme = 'time';
    settings.themeV = 2;
  }
  return {
    ...base,
    ...saved,
    items: Array.isArray(saved.items) ? saved.items : [],
    days: saved.days && typeof saved.days === 'object' ? saved.days : {},
    notes: saved.notes && typeof saved.notes === 'object' ? saved.notes : {},
    quotes: Array.isArray(saved.quotes) ? saved.quotes : [],
    // Saves from before reminders existed get the 10 suggestions once
    reminders: Array.isArray(saved.reminders) ? saved.reminders : saved.settings?.remindersSeeded ? [] : suggestedReminders(),
    settings: { ...settings, remindersSeeded: true },
  };
}

/* ---------- Subscribing ---------- */

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// quiet: save without redrawing the screen. Used while typing a note, where
// a redraw would throw away the cursor position and the keyboard.
// saved: false when the browser refused to save (storage full), so the app can warn
function commit({ quiet = false } = {}) {
  const saved = saveState(state);
  listeners.forEach(fn => fn({ quiet, saved }));
}

const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
const nextOrder = () => state.items.reduce((max, i) => Math.max(max, i.order ?? 0), 0) + 1;
const snapshot = item => ({ itemId: item.id, title: item.title, type: item.type });

/* ---------- Reading (selectors) ---------- */

export const getState = () => state;
export const getSettings = () => state.settings;
export const getItem = id => state.items.find(i => i.id === id);
export const getDay = key => state.days[key];
export const habits = () => state.items.filter(i => i.type === 'habit').sort(byOrder);
export const isPlanned = key => !!state.days[key]?.planned;
export const isFinished = key => !!state.days[key]?.finished;

export function isDue(item, key) {
  if (item.type === 'todo') return item.date === key;
  return item.days.includes(weekday(key)) && (item.createdAt ?? '0000-00-00') <= key;
}

// The live list while you're still planning a day (editable)
export const itemsFor = key => state.items.filter(i => isDue(i, key)).sort(byOrder);

// What a day is about: the frozen plan once locked, otherwise the live list
export function planFor(key) {
  const rec = state.days[key];
  return rec?.planned ? rec.plan : itemsFor(key).map(snapshot);
}

// The day you're working on: today, or tomorrow once today is finished
export const activeDay = () => (isFinished(todayKey()) ? addDays(todayKey(), 1) : todayKey());

// { done, total, finished, skipped } for any day
export function dayStats(key) {
  const rec = state.days[key];
  if (rec?.finished) {
    const done = rec.results.filter(r => r.status === 'done').length;
    return { done, total: rec.results.length, finished: true, skipped: !!rec.skipped };
  }
  return { done: 0, total: planFor(key).length, finished: false, skipped: false };
}

// 0–4 shade for the heatmap / calendar (0 = nothing recorded)
export function dayLevel(key) {
  const s = dayStats(key);
  if (!s.finished || s.skipped || !s.total || !s.done) return 0;
  const p = s.done / s.total;
  return p === 1 ? 4 : p >= 0.66 ? 3 : p >= 0.33 ? 2 : 1;
}

// Past days (up to a week back) that had plans but were never finished
export function pendingDays() {
  const today = todayKey();
  const out = [];
  for (let i = 1; i <= 7; i++) {
    const key = addDays(today, -i);
    if (key < state.settings.startedOn) break;
    if (state.days[key]?.finished) continue;
    if (planFor(key).length) out.push(key);
  }
  return out.reverse(); // oldest first
}

// 'perfect' | 'partial' | 'skipped' | 'open' (not finished) | 'rest' (nothing planned)
function outcome(key) {
  const rec = state.days[key];
  if (rec?.finished) {
    if (rec.skipped) return 'skipped';
    if (!rec.results.length) return 'rest';
    return rec.results.every(r => r.status === 'done') ? 'perfect' : 'partial';
  }
  return planFor(key).length ? 'open' : 'rest';
}

// A streak = days in a row where you did everything. Rest days don't break it.
export function streaks() {
  const today = todayKey();
  const start = state.settings.startedOn;

  let current = 0;
  let key = outcome(today) === 'perfect' ? today : addDays(today, -1);
  while (key >= start) {
    const o = outcome(key);
    if (o === 'perfect') current++;
    else if (o !== 'rest') break;
    key = addDays(key, -1);
  }

  let best = 0;
  let run = 0;
  for (let k = start; k <= today; k = addDays(k, 1)) {
    const o = outcome(k);
    if (o === 'perfect') best = Math.max(best, ++run);
    else if (o === 'rest' || (k === today && o === 'open')) continue;
    else run = 0;
  }
  return { current, best: Math.max(best, current) };
}

// Share of planned things done over the last `n` finished days
export function completionRate(n = 30) {
  let done = 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const s = dayStats(addDays(todayKey(), -i));
    if (s.finished && !s.skipped) { done += s.done; total += s.total; }
  }
  return total ? done / total : null;
}

// Most common reasons for missed things over the last `n` days: [{ reason, count }]
export function topReasons(n = 30, limit = 5) {
  const counts = new Map();
  for (let i = 0; i < n; i++) {
    for (const r of state.days[addDays(todayKey(), -i)]?.results ?? []) {
      if (r.status !== 'missed' || !r.reason) continue;
      const label = r.reason.trim();
      const key = label.toLowerCase();
      const entry = counts.get(key) ?? { reason: label, count: 0 };
      entry.count++;
      counts.set(key, entry);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

// How many times in a row this habit was done on the days it was due
export function habitStreak(habit) {
  const today = todayKey();
  const start = habit.createdAt ?? state.settings.startedOn;
  let n = 0;
  for (let key = today, guard = 0; key >= start && guard < 36500; key = addDays(key, -1), guard++) {
    if (!habit.days.includes(weekday(key))) continue;
    const rec = state.days[key];
    if (!rec?.finished) {
      if (key === today) continue; // today isn't over yet
      break;
    }
    const r = rec.results.find(r => r.itemId === habit.id);
    if (!r) { if (rec.skipped) break; continue; }
    if (r.status !== 'done') break;
    n++;
  }
  return n;
}

/* ---------- Changing (actions) ---------- */

function ensureDay(key) {
  return (state.days[key] ??= { finished: false, results: [], carried: [] });
}

// Put an item into a day that's already locked (used when to-dos roll over)
function addToLockedPlan(key, item) {
  const rec = state.days[key];
  if (rec?.planned && !rec.plan.some(p => p.itemId === item.id)) rec.plan.push(snapshot(item));
}

export function addItem(data) {
  const item = { id: uid(), order: nextOrder(), ...data };
  if (item.type === 'habit') {
    item.days = [...item.days].sort();
    item.createdAt ??= todayKey();
  }
  state.items.push(item);
  commit();
  return item;
}

export function updateItem(id, patch) {
  const item = getItem(id);
  if (!item) return;
  Object.assign(item, patch);
  if (item.type === 'habit') item.days = [...item.days].sort();
  commit();
}

export function deleteItem(id) {
  state.items = state.items.filter(i => i.id !== id);
  commit();
}

// Gives the listed items the same order "slots" they already had, rearranged.
// That way reordering one list never disturbs items that aren't shown in it.
export function reorder(ids) {
  const items = ids.map(getItem).filter(Boolean);
  const slots = items.map(i => i.order ?? 0).sort((a, b) => a - b);
  items.forEach((item, i) => (item.order = slots[i]));
  commit();
}

// Freeze a day's list. From now on that day shows exactly this, read-only.
export function lockPlan(key) {
  const day = ensureDay(key);
  day.plan = itemsFor(key).map(snapshot);
  day.planned = true;
  commit();
}

export function unlockPlan(key) {
  const day = state.days[key];
  if (!day || day.finished) return;
  day.planned = false;
  delete day.plan;
  commit();
}

// statuses: { [itemId]: 'done' | 'missed' }, reasons: { [itemId]: 'text' }
export function finishDay(key, statuses = {}, reasons = {}) {
  const day = ensureDay(key);
  const today = todayKey();
  const next = addDays(key, 1);
  const carryTo = next > today ? next : today;

  day.results = planFor(key).map(p => {
    const status = statuses[p.itemId] ?? 'missed';
    const r = { ...p, status };
    if (status === 'missed' && reasons[p.itemId]) r.reason = reasons[p.itemId];
    return r;
  });

  // Unfinished to-dos roll over to the next day; habits just count as missed.
  day.carried = [];
  for (const r of day.results) {
    const item = getItem(r.itemId);
    if (r.type === 'todo' && r.status === 'missed' && item) {
      item.date = carryTo;
      item.carriedFrom ??= key;
      day.carried.push(item.id);
      addToLockedPlan(carryTo, item);
    }
  }
  day.carriedTo = carryTo;
  if (!day.planned) { day.planned = true; day.plan = day.results.map(snapshot2); }
  day.finished = true;
  day.finishedAt = Date.now();
  delete day.skipped;
  commit();
  return day;
}
const snapshot2 = r => ({ itemId: r.itemId, title: r.title, type: r.type });

// Undo a finish: the day goes back to its locked plan and rolled-over to-dos return.
export function reopenDay(key) {
  const day = state.days[key];
  if (!day) return;
  const target = day.carriedTo && state.days[day.carriedTo];
  for (const id of day.carried ?? []) {
    const item = getItem(id);
    if (!item) continue;
    item.date = key;
    if (item.carriedFrom === key) delete item.carriedFrom;
    if (target?.plan && !target.finished) target.plan = target.plan.filter(p => p.itemId !== id);
  }
  Object.assign(day, { finished: false, results: [], carried: [] });
  delete day.skipped;
  delete day.finishedAt;
  delete day.carriedTo;
  commit();
}

// Close forgotten days without reviewing them. Their to-dos move to today.
export function skipDays(keys) {
  const today = todayKey();
  for (const key of keys) {
    const day = ensureDay(key);
    const carried = [];
    for (const p of planFor(key)) {
      const item = getItem(p.itemId);
      if (p.type === 'todo' && item && item.date === key) {
        item.date = today;
        item.carriedFrom ??= key;
        carried.push(item.id);
        addToLockedPlan(today, item);
      }
    }
    Object.assign(day, { finished: true, skipped: true, results: [], carried, carriedTo: today });
  }
  commit();
}

// Change a result after the fact (from the History screen)
export function setResult(key, itemId, status) {
  const r = state.days[key]?.results.find(r => r.itemId === itemId);
  if (!r) return;
  r.status = status;
  commit();
}

export function setTheme(theme) {
  state.settings.theme = theme;
  commit();
}

/* ---------- Day rating ---------- */

export const getRating = key => state.days[key]?.rating ?? null;

// Tapping the rating you already picked clears it
export function setRating(key, n) {
  const day = ensureDay(key);
  if (day.rating === n) delete day.rating;
  else day.rating = n;
  commit();
}

/* ---------- Notes ---------- */

export const getNote = key => state.notes[key] ?? '';

export function setNote(key, text) {
  if (text.trim()) state.notes[key] = text;
  else delete state.notes[key];
  commit({ quiet: true });
}

// Days that have a note, newest first
export const noteDays = () => Object.keys(state.notes).filter(k => state.notes[k].trim()).sort().reverse();

/* ---------- Quotes ---------- */

export const quotes = () => state.quotes;
export const getQuote = id => state.quotes.find(q => q.id === id);

export function addQuote({ text, author = '' }) {
  const quote = { id: uid(), text: text.trim(), author: author.trim() };
  state.quotes.push(quote);
  commit();
  return quote;
}

export function updateQuote(id, patch) {
  const q = getQuote(id);
  if (!q) return;
  Object.assign(q, patch);
  commit();
}

export function deleteQuote(id) {
  state.quotes = state.quotes.filter(q => q.id !== id);
  commit();
}

// Optional starter set, offered on the Quotes tab: [text, author]
export const STARTER_QUOTES = [
  ['Small steps every day add up to big results.', ''],
  ['Done is better than perfect.', ''],
  ["You don't have to be great to start, but you have to start to be great.", ''],
  ['Discipline is choosing between what you want now and what you want most.', ''],
  ['The best time to plant a tree was 20 years ago. The second best time is now.', 'Proverb'],
];

const sameText = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The starter quotes you don't have yet
export const missingStarterQuotes = () =>
  STARTER_QUOTES.filter(([text]) => !state.quotes.some(q => sameText(q.text, text)));

// Adds only the missing ones, so pressing it twice never makes duplicates
export function addStarterQuotes() {
  const missing = missingStarterQuotes();
  missing.forEach(([text, author]) => state.quotes.push({ id: uid(), text, author }));
  commit();
  return missing.length;
}

/* ---------- Reminders ----------

  Small nudges for things you forget. Two kinds:
    kind 'every': every N minutes, but only inside your reminder hours
                  (settings.remindFrom → remindTo), counted from the last time you tapped Done
    kind 'daily': once a day at a set time ("at": "HH:MM")
  Each reminder: { id, emoji, title, kind, every, at, on, last, snooze, notified, createdAt }
    last     = when you last tapped Done (ms)
    snooze   = "Later" was tapped: due again at this time (ms)
    notified = the due time we already pinged you for, so each one pings only once
*/

const MIN = 60_000;

// The 10 built-in suggestions. `on` = switched on from the start.
export const SUGGESTED_REMINDERS = [
  { emoji: '💧', title: 'Drink some water', kind: 'every', every: 60, on: true },
  { emoji: '👀', title: 'Look away from the screen for 20 seconds', kind: 'every', every: 45, on: true },
  { emoji: '🧍', title: 'Stand up and stretch', kind: 'every', every: 90, on: true },
  { emoji: '🪑', title: 'Check your posture, drop your shoulders', kind: 'every', every: 120, on: false },
  { emoji: '🪟', title: 'Open a window and air out the room', kind: 'every', every: 180, on: true },
  { emoji: '🌬️', title: 'Take three slow, deep breaths', kind: 'every', every: 240, on: false },
  { emoji: '💊', title: 'Take your vitamins', kind: 'daily', at: '09:00', on: false },
  { emoji: '☀️', title: 'Step outside for some daylight', kind: 'daily', at: '13:00', on: false },
  { emoji: '🧹', title: 'Five-minute tidy-up', kind: 'daily', at: '19:00', on: false },
  { emoji: '📝', title: 'Finish your day and plan tomorrow', kind: 'daily', at: '20:30', on: true },
];

function makeReminder(r) {
  return {
    id: uid(), emoji: r.emoji || '🔔', title: r.title, kind: r.kind,
    every: r.every ?? 60, at: r.at ?? '09:00', on: r.on ?? true,
    last: null, snooze: null, notified: null, createdAt: Date.now(),
  };
}
function suggestedReminders() { return SUGGESTED_REMINDERS.map(makeReminder); }

export const reminders = () => state.reminders;
export const getReminder = id => state.reminders.find(r => r.id === id);

// Today's date at "HH:MM", as ms. `base` picks the day.
function atTime(base, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}
const nextDayAt = (t, hhmm) => { const d = new Date(t); d.setDate(d.getDate() + 1); return atTime(d, hhmm); };

// Interval reminders only count inside reminder hours. A time outside them
// moves to the start of the next window plus one interval, so the morning
// doesn't begin with every reminder going off at once.
function intoWindow(t, everyMin) {
  const { remindFrom: from, remindTo: to } = state.settings;
  const start = atTime(t, from);
  const end = atTime(t, to);
  if (t < start) return start + everyMin * MIN;
  if (t >= end) return nextDayAt(t, from) + everyMin * MIN;
  return t;
}

/*
  When is this reminder next due? Returns { at, span } in ms:
  `at` can be in the past (it's due now), `span` is the full cycle length,
  used to draw how far along the ring is. Null when switched off.
*/
export function nextDue(r, now = Date.now()) {
  if (!r.on) return null;
  if (r.kind === 'daily') {
    const span = 24 * 60 * MIN;
    if (r.snooze) return { at: r.snooze, span };
    let occ = atTime(now, r.at); // today's time
    if (occ > now) occ = atTime(now - span, r.at); // not yet: the last one was yesterday's
    const doneThatDay = r.last && toKey(new Date(r.last)) === toKey(new Date(occ));
    if (!doneThatDay && occ >= r.createdAt) return { at: occ, span }; // due (still open)
    const next = occ > now ? occ : nextDayAt(occ, r.at);
    return { at: next, span };
  }
  const span = r.every * MIN;
  if (r.snooze) return { at: r.snooze, span };
  const base = Math.max(r.last ?? 0, r.createdAt);
  let at = intoWindow(base + span, r.every);
  // Missed it and the reminder hours ended? Don't nag at night: start fresh tomorrow.
  if (at <= now && intoWindow(now, r.every) !== now) at = intoWindow(now, r.every);
  return { at, span };
}

export const reminderIsDue = (r, now = Date.now()) => { const n = nextDue(r, now); return !!n && n.at <= now; };

// Due reminders, the longest-waiting first
export const dueReminders = (now = Date.now()) =>
  state.reminders.filter(r => reminderIsDue(r, now)).sort((a, b) => nextDue(a, now).at - nextDue(b, now).at);

// Done / Later save quietly (no full redraw) so tapping a nudge never
// disturbs what you're doing on another screen. The reminder engine redraws
// what's needed.
export function doneReminder(id) {
  const r = getReminder(id);
  if (!r) return;
  r.last = Date.now();
  r.snooze = null;
  commit({ quiet: true });
}

export function snoozeReminder(id, minutes = 15) {
  const r = getReminder(id);
  if (!r) return;
  r.snooze = Date.now() + minutes * MIN;
  commit({ quiet: true });
}

// For Undo after Done / Later: copy the timing fields, and put them back
export function reminderTiming(id) {
  const r = getReminder(id);
  return r ? { last: r.last, snooze: r.snooze, notified: r.notified } : null;
}

export function restoreReminderTiming(id, timing) {
  const r = getReminder(id);
  if (!r || !timing) return;
  Object.assign(r, timing);
  commit({ quiet: true });
}

export function markNotified(id, at) {
  const r = getReminder(id);
  if (r) { r.notified = at; commit({ quiet: true }); }
}

export function toggleReminder(id) {
  const r = getReminder(id);
  if (!r) return;
  r.on = !r.on;
  r.snooze = null;
  if (r.on) r.last = Date.now(); // switching on starts a fresh cycle (no instant nudge)
  commit();
}

export function addReminder(data) {
  const r = makeReminder(data);
  state.reminders.push(r);
  commit();
  return r;
}

export function updateReminder(id, patch) {
  const r = getReminder(id);
  if (!r) return;
  const timingChanged = ['kind', 'every', 'at'].some(k => k in patch && patch[k] !== r[k]);
  Object.assign(r, patch);
  if (timingChanged) { r.last = Date.now(); r.snooze = null; }
  commit();
}

export function deleteReminder(id) {
  state.reminders = state.reminders.filter(r => r.id !== id);
  commit();
}

export function setRemindHours(from, to) {
  if (!from || !to || to <= from) return false;
  Object.assign(state.settings, { remindFrom: from, remindTo: to });
  commit();
  return true;
}

export function setNotify(on) {
  state.settings.notify = on;
  commit();
}

export const missingSuggestedReminders = () =>
  SUGGESTED_REMINDERS.filter(s => !state.reminders.some(r => sameText(r.title, s.title)));

export function addSuggestedReminders() {
  const missing = missingSuggestedReminders();
  missing.forEach(s => state.reminders.push(makeReminder(s)));
  commit();
  return missing.length;
}

// A random quote, never the same one twice in a row (if there's a choice)
export function randomQuote(excludeId) {
  const pool = state.quotes.length > 1 ? state.quotes.filter(q => q.id !== excludeId) : state.quotes;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/* ---------- Backup ---------- */

export const exportJSON = () => JSON.stringify(state, null, 2);

const DAY_MS = 864e5;
const hasHistory = () => Object.values(state.days).some(d => d.finished) || noteDays().length > 0;

// Time for the weekly "back up your data" card? Only once there's something worth saving.
export function backupDue(at = Date.now()) {
  const s = state.settings;
  if (!hasHistory()) return false;
  if (s.backupSnoozeUntil && at < s.backupSnoozeUntil) return false;
  const since = s.lastBackupAt ?? new Date(`${s.startedOn}T00:00`).getTime();
  return at - since >= 7 * DAY_MS;
}

// where: 'folder' | 'download' | 'share'
export function markBackedUp(where, at = Date.now()) {
  Object.assign(state.settings, { lastBackupAt: at, lastBackupWhere: where });
  delete state.settings.backupSnoozeUntil;
  commit();
}

export function snoozeBackup(days = 3, at = Date.now()) {
  state.settings.backupSnoozeUntil = at + days * DAY_MS;
  commit();
}

// The weekly review card on Today: shown once per week until you open or dismiss it
// quiet: called while the review is being drawn, so don't trigger another redraw
export function markWeekSeen(weekStart) {
  state.settings.weekSeen = weekStart;
  commit({ quiet: true });
}

export function importJSON(text) {
  const parsed = JSON.parse(text); // throws on bad JSON: the caller shows the error
  if (!parsed || !Array.isArray(parsed.items)) throw new Error('This file is not a Habit Tracker backup.');
  // Backup bookkeeping belongs to this device, not to the file
  const keep = pick(state.settings, ['lastBackupAt', 'lastBackupWhere', 'backupSnoozeUntil']);
  state = migrate(parsed);
  Object.assign(state.settings, keep);
  commit();
}

const pick = (obj, keys) => Object.fromEntries(keys.filter(k => obj[k] != null).map(k => [k, obj[k]]));

export function resetAll() {
  const theme = state.settings.theme;
  state = freshState();
  state.settings.theme = theme;
  commit();
}

// Fills the app with ten weeks of believable example history.
export function loadSample() {
  const today = todayKey();
  const start = addDays(today, -70);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const every = [0, 1, 2, 3, 4, 5, 6];
  const sampleReasons = ['No time', 'Too tired', 'Forgot', 'Plans changed', '', ''];

  const habitList = [
    ['Drink 2 liters of water', every],
    ['Read 20 pages', every],
    ['Workout', [1, 3, 5]],
    ['Meditate for 10 minutes', [1, 2, 3, 4, 5]],
    ['Practice coding for an hour', [1, 2, 3, 4, 5, 6]],
    ['No phone after 11 pm', every],
  ].map(([title, days], i) => ({ id: uid(), type: 'habit', title, days, createdAt: start, order: i + 1 }));

  const todos = [
    ['Finish the CSS grid tutorial', today],
    ['Buy groceries', today],
    ['Clean the desk', addDays(today, 1)],
    ['Pay the phone bill', addDays(today, 1)],
  ].map(([title, date], i) => ({ id: uid(), type: 'todo', title, date, order: habitList.length + i + 1 }));

  const days = {};
  for (let key = start, i = 0; key < today; key = addDays(key, 1), i++) {
    const due = habitList.filter(h => h.days.includes(weekday(key)));
    const chance = i > 64 ? 1 : 0.5 + 0.4 * (i / 70); // habits get easier over time
    // A few believable patterns for the weekly review to find:
    // reading slips on tired weekdays, and workout days feel better
    const weekdayNow = ![0, 6].includes(weekday(key));
    const results = due.map(h => {
      const reading = h.title === 'Read 20 pages' && weekdayNow;
      const p = reading ? chance - 0.25 : chance;
      const r = { itemId: h.id, title: h.title, type: 'habit', status: rand() < p ? 'done' : 'missed' };
      const reason = reading && rand() < 0.75 ? 'Too tired' : sampleReasons[Math.floor(rand() * sampleReasons.length)];
      if (r.status === 'missed' && reason) r.reason = reason;
      return r;
    });
    // Better days (more done) tend to get better ratings, with some noise
    const doneShare = results.filter(r => r.status === 'done').length / Math.max(1, results.length);
    const workedOut = results.some(r => r.title === 'Workout' && r.status === 'done');
    const rating = Math.max(1, Math.min(5, Math.round(1.3 + doneShare * 3 + (workedOut ? 0.6 : 0) + (rand() - 0.5) * 1.6)));
    days[key] = { planned: true, plan: results.map(snapshot2), finished: true, finishedAt: Date.now(), carried: [], results, rating };
  }

  const notes = {
    [addDays(today, -1)]: 'Good day overall. Finally got the habit list working the way I want.\nTomorrow: start earlier.',
    [addDays(today, -3)]: 'Tired after work, skipped reading. Going to bed earlier tonight.',
    [addDays(today, -6)]: 'Long walk in the evening, felt great.',
    [addDays(today, -12)]: 'Started learning CSS grid. Confusing at first but it clicked.',
  };

  const quotes = STARTER_QUOTES.map(([text, author]) => ({ id: uid(), text, author }));

  state = { version: 1, items: [...habitList, ...todos], days, notes, quotes, reminders: state.reminders, settings: { ...state.settings, startedOn: start } };
  // Today is already planned and locked, so you land on the read-only list
  state.days[today] = { planned: true, plan: itemsFor(today).map(snapshot), finished: false, results: [], carried: [] };
  commit();
}

/* ---------- Load the saved data ----------
   Last line on purpose: migrate() may build the suggested reminders, which
   needs constants defined further up (a `const` can't be used before its line runs). */
state = migrate(loadState());
