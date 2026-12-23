/*
  A simulated person using the app day after day, on the fake clock.

  Used by the long-use test (tests/longrun.test.js) and by the page you can
  watch (tests/simulation.html). Every day it plans, locks, sometimes unlocks
  to add something, finishes, sometimes undoes the finish, rates the day,
  writes notes, forgets the app for a few days, and changes habits. After
  every day it checks that nothing got lost; a broken rule throws an error.

  Only ever run it with globalThis.__HT_TEST__ set, so it works on in-memory
  data and never on your real data.
*/
import * as store from '../js/store.js';
import { setClock, addDays, fromKey, todayKey, weekday } from '../js/dates.js';

const TODOS = [
  'Buy groceries', 'Reply to emails', 'Call mom', 'Pay the electricity bill', 'Clean the kitchen',
  'Go to the post office', 'Finish the report', 'Book a dentist appointment', 'Water the plants',
  'Do the laundry', 'Plan the weekend', 'Fix the bike', 'Back up the laptop', 'Take out the trash',
  "Prepare tomorrow's lunch", 'Return the library book', 'Clean the desk', 'Send the invoice',
];
const NEW_HABITS = [
  ['Meditate for 10 minutes', [1, 2, 3, 4, 5]], ['No phone after 11 pm', [0, 1, 2, 3, 4, 5, 6]],
  ['Stretch in the morning', [0, 1, 2, 3, 4, 5, 6]], ['Practice Spanish', [1, 2, 3, 4, 5]],
  ['Walk 8,000 steps', [0, 1, 2, 3, 4, 5, 6]], ['Journal before bed', [0, 2, 4, 6]],
];
const REASONS = ['No time', 'Too tired', 'Forgot', 'Plans changed', "Didn't feel like it", 'Sick', ''];
const NOTES = [
  'Pretty normal day. Went for a walk after work and cooked dinner.',
  'Tired today, slept badly. Still got the important things done.',
  'Great workout this morning, felt energetic all day.',
  'Busy at work. Skipped reading, will catch up tomorrow.',
  'Saw friends in the evening, really needed that.',
  'Rainy and slow. Stayed in and cleaned the flat.',
  'Productive! Finished the report and still had time to relax.',
  'Bit stressed about the week ahead. Planning helped.',
];

const at = (key, h) => { const d = fromKey(key); d.setHours(h, 0, 0, 0); return d; };

function fail(msg) { throw new Error(msg); }

// Things that must always be true, whatever happened before
export function checkInvariants(day) {
  const s = store.getState();
  const tk = todayKey();
  for (const item of s.items) {
    if (item.type !== 'todo' || item.date >= tk) continue;
    // A to-do from a past day must belong to a closed day: none silently left behind
    if (!s.days[item.date]?.finished) fail(`${day}: to-do "${item.title}" stuck on unfinished ${item.date}`);
  }
  for (const [key, rec] of Object.entries(s.days)) {
    if (!rec.finished) continue;
    if (!Array.isArray(rec.results)) fail(`${key} has no results`);
    if (!rec.skipped && rec.results.length !== rec.plan.length) fail(`${key}: a planned thing has no result`);
  }
  if (store.pendingDays().length > 7) fail(`${day}: more than a week of forgotten days`);
}

/*
  start, end: day keys. Lives every day from start up to (not including) end,
  then plans `end` and leaves it open, like a normal morning.
  onDay(info): called after each day (may be async, e.g. to update a screen).
*/
export async function simulate({ start, end, seed = 42, onDay } = {}) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pick = arr => arr[Math.floor(rand() * arr.length)];

  let k = start;
  setClock(() => at(k, 8));
  store.resetAll(); // starts on the fake "today"
  for (const [title, days] of [['Drink 2 liters of water', [0, 1, 2, 3, 4, 5, 6]], ['Read 20 pages', [0, 1, 2, 3, 4, 5, 6]], ['Workout', [1, 3, 5]]]) {
    store.addItem({ type: 'habit', title, days });
  }
  store.addStarterQuotes();

  const stats = { days: 0, finished: 0, away: 0, undos: 0, unlocks: 0, skipped: 0, notes: 0, total: 0 };
  for (let d = start; d < end; d = addDays(d, 1)) stats.total++;
  let newHabit = 0;

  while (k < end) {
    setClock(() => at(k, 8));

    // Sometimes the app isn't opened for a few days
    if (rand() < 0.03 && addDays(k, 5) < end) {
      const gap = 1 + Math.floor(rand() * 4);
      stats.away += gap;
      k = addDays(k, gap);
      setClock(() => at(k, 8));
      const pending = store.pendingDays();
      if (pending.length) {
        if (rand() < 0.5) { store.skipDays(pending); stats.skipped += pending.length; }
        else for (const p of pending) store.finishDay(p, {}, {});
      }
    }

    // Morning: plan the day (unless it was planned last night)
    if (!store.isPlanned(k)) {
      const n = Math.floor(rand() * 4);
      for (let i = 0; i < n; i++) store.addItem({ type: 'todo', title: pick(TODOS), date: k });
      store.lockPlan(k);
    }
    // Oops, forgot something: Undo the lock, add it, lock again
    if (rand() < 0.05) {
      stats.unlocks++;
      store.unlockPlan(k);
      store.addItem({ type: 'todo', title: pick(TODOS), date: k });
      store.lockPlan(k);
    }
    if (store.activeDay() !== k) fail(`${k}: today isn't the day being worked on`);

    // Now and then the habits change
    if (rand() < 0.012 && newHabit < NEW_HABITS.length) {
      const [title, days] = NEW_HABITS[newHabit++];
      store.addItem({ type: 'habit', title, days });
    }
    if (rand() < 0.008 && store.habits().length > 3) store.deleteItem(pick(store.habits().slice(3)).id);
    // Tick something in Reminders, or save something there
    const card = store.cards().find(c => store.cardStatus(c) === 'now');
    if (card && rand() < 0.3) store.setCardDone(card.id);
    if (rand() < 0.1) store.addCard({ title: 'Watch this some day', url: 'https://youtu.be/dQw4w9WgXcQ' });
    // Something done beyond the plan, or a hack worth keeping
    if (rand() < 0.15) store.addExtra(pick(TODOS));
    if (rand() < 0.05) store.addHack({ text: 'Start with just five minutes', when: 'can’t start' });

    // Evening: finish the day. Weekends and Mondays are a bit harder.
    setClock(() => at(k, 22));
    const wd = weekday(k);
    const chance = wd === 0 || wd === 6 ? 0.78 : wd === 1 ? 0.84 : 0.93;
    const statuses = {};
    const reasons = {};
    for (const p of store.planFor(k)) {
      const tired = p.title === 'Read 20 pages' && wd >= 1 && wd <= 5 ? 0.12 : 0;
      statuses[p.itemId] = rand() < chance - tired ? 'done' : 'missed';
      if (statuses[p.itemId] === 'missed') reasons[p.itemId] = tired && rand() < 0.6 ? 'Too tired' : pick(REASONS);
    }
    const rec = store.finishDay(k, statuses, reasons);
    if (rec.results.length !== store.planFor(k).length) fail(`${k}: results don't match the plan`);
    // Finished by accident: Undo, then finish again
    if (rand() < 0.05) {
      stats.undos++;
      store.reopenDay(k);
      if (store.isFinished(k)) fail(`${k}: Undo didn't reopen the day`);
      store.finishDay(k, statuses, reasons);
    }
    stats.finished++;
    // Better days get better ratings; a workout helps too
    const done = rec.results.filter(r => r.status === 'done');
    const ratio = rec.results.length ? done.length / rec.results.length : 0.5;
    const worked = done.some(r => r.title === 'Workout') ? 0.6 : 0;
    if (rand() < 0.75) store.setRating(k, Math.max(1, Math.min(5, Math.round(1.5 + ratio * 3 + worked + (rand() - 0.5)))));
    if (rand() < 0.4) { store.setNote(k, pick(NOTES)); stats.notes++; }
    if (store.activeDay() !== addDays(k, 1)) fail(`${k}: after finishing, tomorrow isn't next`);

    // Often, plan tomorrow tonight
    if (rand() < 0.6 && addDays(k, 1) < end) {
      const t = addDays(k, 1);
      store.addItem({ type: 'todo', title: pick(TODOS), date: t });
      store.lockPlan(t);
    }

    k = addDays(k, 1);
    setClock(() => at(k, 8));
    checkInvariants(k);
    stats.days = Math.min(stats.total, Math.round((fromKey(k) - fromKey(start)) / 864e5)); // days gone by
    await onDay?.({ key: addDays(k, -1), stats: { ...stats, bytes: JSON.stringify(store.getState()).length } });
  }

  // The last morning: plan today and leave it open
  if (!store.isPlanned(k)) {
    for (let i = 0; i < 2; i++) store.addItem({ type: 'todo', title: pick(TODOS), date: k });
    store.lockPlan(k);
  }
  return { ...stats, bytes: JSON.stringify(store.getState()).length };
}
