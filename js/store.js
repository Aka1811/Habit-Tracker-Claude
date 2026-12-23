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
    items: the to-dos. 'habit' = one that repeats, 'todo' = one that doesn't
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
    reminders: [{ id, emoji, title, url?, doneOn }]    // the Reminders tab
    hacks: [{ id, text, when }]               // productivity hacks, in the Journal
    extras: [{ id, text, date }]              // things you did beyond the plan
  The plan and results copy titles, so editing or deleting a habit later
  never changes a locked plan or rewrites history.
*/

import { loadState, saveState } from './storage.js';
import { todayKey, addDays, weekday } from './dates.js';

const listeners = new Set();
// Loaded at the very end of this file, once every constant it needs exists
let state;

function freshState() {
  // theme: 'time' (light 07–17, dark 17–07), 'system', 'light' or 'dark'
  return {
    version: 1, items: [], days: {}, notes: {}, quotes: [],
    reminders: starterCards(),
    hacks: [],
    extras: [],
    settings: {
      theme: 'time', themeV: 2, startedOn: todayKey(),
      remindersSeeded: true,
    },
  };
}

// To-dos without a day (from a short-lived "Later" list) go onto the next day
// that isn't planned yet, so they can't disappear.
function withDates(items, days) {
  let key = todayKey();
  while (days[key]?.planned || days[key]?.finished) key = addDays(key, 1);
  return items.map(i => (i.type === 'todo' && !i.date ? { ...i, date: key } : i));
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
    items: withDates(Array.isArray(saved.items) ? saved.items : [], saved.days ?? {}),
    days: saved.days && typeof saved.days === 'object' ? saved.days : {},
    notes: saved.notes && typeof saved.notes === 'object' ? saved.notes : {},
    quotes: Array.isArray(saved.quotes) ? saved.quotes : [],
    // Saves from before this list existed get the starter cards once
    reminders: Array.isArray(saved.reminders) ? saved.reminders : saved.settings?.remindersSeeded ? [] : starterCards(),
    hacks: Array.isArray(saved.hacks) ? saved.hacks : [],
    extras: Array.isArray(saved.extras) ? saved.extras : [],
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

const isCompleted = key => !!state.days[key]?.finished && !state.days[key].skipped;

/*
  A streak = days in a row where you clicked "Finish day". It doesn't matter
  how much of the list got done. Skipping a day, or never finishing it, ends
  the streak; today only counts once it's finished, but doesn't break it.
*/
export function streaks() {
  const today = todayKey();

  let current = 0;
  let key = isCompleted(today) ? today : addDays(today, -1);
  for (; isCompleted(key); key = addDays(key, -1)) current++;

  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of Object.keys(state.days).filter(isCompleted).sort()) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return { current, best };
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

  Small cards you scroll through, so you remember something by coming across it
  ("dentist check-up"). No schedule, no alarms.

  Each card: { id, emoji, title, url?, doneOn }
    doneOn = the day you ticked it off, or null
  Old saves have extra timer fields in here (every, at, last…). They are left
  alone and simply not used any more.
*/

export const STARTER_CARDS = [
  ['🦷', 'Dentist check-up'],
  ['🚗', 'Clean the car interior'],
  ['🕸️', 'Get the cobwebs out of the corners'],
  ['📺', 'Watch that video you saved in Watch later'],
  ['🩺', 'Yearly check-up at the doctor'],
  ['👓', 'Get your eyes checked'],
  ['💇', 'Book a haircut'],
  ['🪥', 'Get a new toothbrush'],
  ['🧊', 'Defrost the freezer'],
  ['🪟', 'Wash the windows and curtains'],
  ['🛏️', 'Wash the pillows and blankets'],
  ['👕', 'Give away clothes you don’t wear'],
  ['🎁', 'Think of a gift for the next birthday'],
  ['💾', 'Save your phone photos somewhere safe'],
  ['💳', 'Cancel subscriptions you don’t use'],
  ['🔑', 'Change your old passwords'],
  ['🛞', 'Check the tire pressure'],
  ['👵', 'Visit your grandparents'],
];

// Suggestions that earlier versions put in by themselves ("Drink some water"…).
// They don't fit here any more, so they wait under "Old suggestions" at
// the bottom. Nothing is deleted, and anything you wrote yourself is not affected.
const OLD_SUGGESTIONS = new Set(`
Drink some water|Look away from the screen for 20 seconds|Stand up and stretch|Check your posture, drop your shoulders
Open a window and air out the room|Take three slow, deep breaths|Take your vitamins|Step outside for some daylight
Five-minute tidy-up|Finish your day and plan tomorrow|Go for a 10-minute walk|Read a few pages of a book
Call someone you haven’t talked to in a while|Do 10 push-ups|Put on one song and do nothing else
Throw out three things you don’t need|Cook something you’ve never made|Leave your phone in another room for an hour
Write down what’s on your mind|Spend 15 minutes learning something new|Get tomorrow’s clothes ready
Clean up old photos on your phone|Start the thing you’re avoiding, just for 5 minutes|Plan something fun for the weekend
Charge your headphones|Water the plants|Change the bed sheets|Wash your water bottle|Clean your phone screen|Cut your nails
Call your family|Check the fridge for old food|Empty the small trash cans|Clean out your bag|Delete photos you don’t need
Check subscriptions you don’t use`.trim().split(/[|\n]/));

const makeCard = ({ emoji, title, url = null }) =>
  ({ id: uid(), emoji: emoji || '📌', title: title.trim(), ...(url ? { url } : {}), doneOn: null, createdAt: Date.now() });
function starterCards() { return STARTER_CARDS.map(([emoji, title]) => makeCard({ emoji, title })); }

export const cards = () => state.reminders;
export const getCard = id => state.reminders.find(r => r.id === id);

// 'now' (showing), 'done' (ticked off) or 'old' (a suggestion from an earlier version).
// Every card made here has a doneOn, so only entries from before can be 'old'.
export function cardStatus(card) {
  if (card.doneOn) return 'done';
  return card.doneOn === undefined && OLD_SUGGESTIONS.has(card.title) ? 'old' : 'now';
}

export function addCard(data) {
  const card = makeCard(data);
  state.reminders.push(card);
  commit();
  return card;
}

export function updateCard(id, patch) {
  const card = getCard(id);
  if (!card) return;
  Object.assign(card, patch);
  commit();
}

// Tick a card off, or bring it back (doneOn = null). Returns a function that undoes it.
export function setCardDone(id, doneOn = todayKey()) {
  const card = getCard(id);
  if (!card) return null;
  const before = card.doneOn ?? null;
  updateCard(id, { doneOn });
  return () => updateCard(id, { doneOn: before });
}

export function deleteCard(id) {
  state.reminders = state.reminders.filter(r => r.id !== id);
  commit();
}

export const missingStarterCards = () =>
  STARTER_CARDS.filter(([, title]) => !state.reminders.some(r => sameText(r.title, title)));

export function addStarterCards() {
  const missing = missingStarterCards();
  missing.forEach(([emoji, title]) => state.reminders.push(makeCard({ emoji, title })));
  commit();
  return missing.length;
}

/* ---------- Hacks ----------
  Productivity tricks you write down for the day you get stuck.
  { id, text, when, createdAt }   when = "helps when…" (optional)
*/

export const hacks = () => state.hacks;
export const getHack = id => state.hacks.find(h => h.id === id);

export function addHack({ text, when = '' }) {
  const hack = { id: uid(), text: text.trim(), when: when.trim(), createdAt: Date.now() };
  state.hacks.push(hack);
  commit();
  return hack;
}

export function updateHack(id, patch) {
  const hack = getHack(id);
  if (!hack) return;
  Object.assign(hack, patch);
  commit();
}

export function deleteHack(id) {
  state.hacks = state.hacks.filter(h => h.id !== id);
  commit();
}

/* ---------- Extra ----------
  Things you did that weren't on the plan: { id, text, date, createdAt }.
  Kept apart from the day records, so they never change a plan or its results.
*/

export const extras = () =>
  [...state.extras].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
export const extrasOn = key => state.extras.filter(x => x.date === key);
export const getExtra = id => state.extras.find(x => x.id === id);

export function addExtra(text, date = todayKey()) {
  const extra = { id: uid(), text: text.trim(), date, createdAt: Date.now() };
  state.extras.push(extra);
  commit();
  return extra;
}

export function updateExtra(id, patch) {
  const extra = getExtra(id);
  if (!extra) return;
  Object.assign(extra, patch);
  commit();
}

export function deleteExtra(id) {
  state.extras = state.extras.filter(x => x.id !== id);
  commit();
}

// Already on that day's to-do list?
export const hasTodo = (title, key) => planFor(key).some(p => sameText(p.title, title));

// A random quote, never the same one twice in a row (if there's a choice)
export function randomQuote(excludeId) {
  const pool = state.quotes.length > 1 ? state.quotes.filter(q => q.id !== excludeId) : state.quotes;
  return pool[Math.floor(Math.random() * pool.length)] ?? null;
}

/* ---------- Backup ---------- */

export const exportJSON = () => JSON.stringify(state, null, 2);

const DAY_MS = 864e5;
const BACKUP_DAYS = 10;
const hasHistory = () => Object.values(state.days).some(d => d.finished) || noteDays().length > 0 || state.hacks.length > 0 || state.extras.length > 0;

// Time for the "back up your data" card (every 10 days)? Only once there's something worth saving.
export function backupDue(at = Date.now()) {
  const s = state.settings;
  if (!hasHistory()) return false;
  if (s.backupSnoozeUntil && at < s.backupSnoozeUntil) return false;
  const since = s.lastBackupAt ?? new Date(`${s.startedOn}T00:00`).getTime();
  return at - since >= BACKUP_DAYS * DAY_MS;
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

  state = { version: 1, items: [...habitList, ...todos], days, notes, quotes, reminders: state.reminders, hacks: state.hacks, extras: state.extras, settings: { ...state.settings, startedOn: start } };
  // Today is already planned and locked, so you land on the read-only list
  state.days[today] = { planned: true, plan: itemsFor(today).map(snapshot), finished: false, results: [], carried: [] };
  commit();
}

/* ---------- Load the saved data ----------
   Last line on purpose: migrate() may build the starter cards, which
   needs constants defined further up (a `const` can't be used before its line runs). */
state = migrate(loadState());
