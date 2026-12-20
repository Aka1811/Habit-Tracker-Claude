/*
  Long-use simulation: "will it still work 50 days in? 500?"

  1. Lives a full year of days on the fake clock (Jan 2027 → Jan 2028, so it
     crosses both clock changes and New Year), the way a person would: plan,
     lock, sometimes unlock, finish, sometimes undo, rate, write notes, forget
     the app for a few days, add and remove habits. After every single day it
     checks that nothing got lost or tangled.
  2. Builds 5 years of history in one go and times every screen and number,
     to make sure the app doesn't get slow or run out of storage.
*/
import { describe, test, eq, ok } from './harness.js';
import * as store from '../js/store.js';
import { setClock, addDays, fromKey, todayKey } from '../js/dates.js';
import { weekStart, weekSummary, ratingLift, missedPattern } from '../js/insights.js';
import today from '../js/views/today.js';
import history from '../js/views/history.js';
import week from '../js/views/week.js';
import notes from '../js/views/notes.js';
import quotes from '../js/views/quotes.js';
import reminders from '../js/views/reminders.js';
import habits from '../js/views/habits.js';

const VIEWS = { today, history, week, notes, quotes, reminders, habits };
const LIMIT_BYTES = 5 * 1024 * 1024; // what browsers give a site in localStorage, roughly

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = arr => arr[Math.floor(rand() * arr.length)];
const at = (key, h) => { const d = fromKey(key); d.setHours(h, 0, 0, 0); return d; };
const REASONS = ['No time', 'Too tired', 'Forgot', 'Plans changed', "Didn't feel like it", 'Sick', ''];
const NOTE = 'Pretty normal day. Went for a walk after work, cooked dinner, read a bit before bed. ';

// Draws a screen into a hidden box, like the app does, and returns how long it took
function renderView(name) {
  const box = document.createElement('div');
  box.hidden = true;
  document.body.append(box);
  const view = VIEWS[name];
  view.rerender = () => view.render(box);
  const t = performance.now();
  view.render(box);
  const ms = performance.now() - t;
  ok(box.innerHTML.length > 100, `${name} drew something`);
  view.leave?.();
  box.remove();
  return ms;
}

// Things that must always be true, whatever happened before
function checkInvariants(day) {
  const s = store.getState();
  const tk = todayKey();
  for (const item of s.items) {
    if (item.type !== 'todo' || item.date >= tk) continue;
    // A to-do from a past day must belong to a closed day: none silently left behind
    ok(s.days[item.date]?.finished, `${day}: to-do "${item.title}" stuck on unfinished ${item.date}`);
  }
  for (const [key, rec] of Object.entries(s.days)) {
    if (!rec.finished) continue;
    ok(Array.isArray(rec.results), `${key} has results`);
    if (!rec.skipped) eq(rec.results.length, rec.plan.length, `${key}: every planned thing has a result`);
  }
  ok(store.pendingDays().length <= 7, `${day}: at most a week of forgotten days`);
}

describe('Long use: a year of days', () => {
  test('365 days of normal use, checked every day', async () => {
    store.resetAll();
    let k = '2027-01-01';
    setClock(() => at(k, 8));
    store.resetAll(); // starts on the fake "today"
    for (const [title, days] of [['Drink water', [0, 1, 2, 3, 4, 5, 6]], ['Read 20 pages', [0, 1, 2, 3, 4, 5, 6]], ['Workout', [1, 3, 5]]]) {
      store.addItem({ type: 'habit', title, days });
    }
    for (const q of ['Small steps every day.', 'Done is better than perfect.']) store.addQuote({ text: q });

    let finishedDays = 0;
    let undos = 0;
    let away = 0;
    const end = '2028-01-01';
    while (k < end) {
      setClock(() => at(k, 8));

      // Sometimes the app isn't opened for a few days
      if (rand() < 0.03) {
        const gap = 1 + Math.floor(rand() * 4);
        away += gap;
        k = addDays(k, gap);
        setClock(() => at(k, 8));
        const pending = store.pendingDays();
        if (pending.length) {
          if (rand() < 0.5) store.skipDays(pending);
          else for (const p of pending) { store.finishDay(p, {}, {}); }
        }
      }

      // Morning: plan the day (unless it was planned last night)
      if (!store.isPlanned(k)) {
        const n = Math.floor(rand() * 4);
        for (let i = 0; i < n; i++) store.addItem({ type: 'todo', title: `Task ${k} #${i}`, date: k });
        store.lockPlan(k);
      }
      // Oops, forgot something: Undo the lock, add it, lock again
      if (rand() < 0.05) {
        store.unlockPlan(k);
        store.addItem({ type: 'todo', title: `Late add ${k}`, date: k });
        store.lockPlan(k);
      }
      eq(store.activeDay(), k, `${k}: today is the day being worked on`);

      // Now and then the habits change
      if (rand() < 0.02) store.addItem({ type: 'habit', title: `New habit ${k}`, days: [1, 2, 3, 4, 5] });
      if (rand() < 0.01 && store.habits().length > 2) store.deleteItem(pick(store.habits()).id);
      if (rand() < 0.01) store.updateItem(pick(store.habits()).id, { title: `Renamed ${k}` });
      if (rand() < 0.3) store.doneReminder(pick(store.reminders()).id);

      // Evening: finish the day
      setClock(() => at(k, 22));
      const statuses = {};
      const reasons = {};
      for (const p of store.planFor(k)) {
        statuses[p.itemId] = rand() < 0.75 ? 'done' : 'missed';
        if (statuses[p.itemId] === 'missed') reasons[p.itemId] = pick(REASONS);
      }
      const rec = store.finishDay(k, statuses, reasons);
      eq(rec.results.length, store.planFor(k).length, `${k}: results match the plan`);
      // Finished by accident: Undo, then finish again
      if (rand() < 0.05) {
        undos++;
        store.reopenDay(k);
        ok(!store.isFinished(k), `${k}: reopened`);
        store.finishDay(k, statuses, reasons);
      }
      finishedDays++;
      if (rand() < 0.7) store.setRating(k, 1 + Math.floor(rand() * 5));
      if (rand() < 0.4) store.setNote(k, NOTE.repeat(1 + Math.floor(rand() * 4)));
      eq(store.activeDay(), addDays(k, 1), `${k}: after finishing, tomorrow is next`);

      // Often, plan tomorrow tonight
      if (rand() < 0.6) {
        const t = addDays(k, 1);
        store.addItem({ type: 'todo', title: `Planned ahead for ${t}`, date: t });
        store.lockPlan(t);
      }

      k = addDays(k, 1);
      setClock(() => at(k, 8));
      checkInvariants(k);

      // Once a month, every number the screens show must still work
      if (fromKey(k).getDate() === 1) {
        const tk = todayKey();
        const { current, best } = store.streaks();
        ok(current >= 0 && best >= current, `${k}: streaks make sense`);
        const rate = store.completionRate(30);
        ok(rate === null || (rate >= 0 && rate <= 1), `${k}: completion rate`);
        store.topReasons();
        for (const h of store.habits()) ok(store.habitStreak(h) >= 0, 'habit streak');
        weekSummary(store.getState(), weekStart(addDays(tk, -7)), tk);
        ratingLift(store.getState(), tk);
        missedPattern(store.getState(), tk);
        for (const name of Object.keys(VIEWS)) renderView(name);
      }
      // Every 100 days: a backup restores to exactly the same data
      if (finishedDays % 100 === 0) {
        const before = store.exportJSON();
        store.importJSON(before);
        eq(store.exportJSON(), before, `${k}: backup round trip`);
      }
      // Let the browser breathe between days
      if (finishedDays % 30 === 0) await new Promise(r => setTimeout(r));
    }

    const bytes = JSON.stringify(store.getState()).length;
    ok(finishedDays > 330, `lived ${finishedDays} days (${away} away, ${undos} undos)`);
    ok(bytes < LIMIT_BYTES / 4, `a year of data is ${(bytes / 1024).toFixed(0)} KB, well under the limit`);
    console.info(`[longrun] 1 year: ${finishedDays} days finished, ${away} days away, ${undos} undos, ${(bytes / 1024).toFixed(0)} KB saved`);
    setClock(null);
  });
});

describe('Long use: storage', () => {
  test('every save tells the app whether it worked', () => {
    const seen = [];
    const stop = store.subscribe(info => seen.push(info.saved));
    store.setTheme(store.getSettings().theme);
    stop();
    eq(seen[0], true, 'a normal save reports saved: true (a full storage reports false and the app warns)');
  });
});

describe('Long use: five years of history', () => {
  test('stays fast and fits in storage', () => {
    // Build 5 years in one go (much faster than living them)
    const tk = '2031-06-15';
    setClock(() => at(tk, 12));
    const start = addDays(tk, -5 * 365);
    const items = [];
    const days = {};
    const notesObj = {};
    const habitList = Array.from({ length: 8 }, (_, i) => ({ id: `h${i}`, type: 'habit', title: `Habit number ${i + 1}`, days: [0, 1, 2, 3, 4, 5, 6], createdAt: start, order: i + 1 }));
    items.push(...habitList);
    let order = 100;
    for (let key = start; key < tk; key = addDays(key, 1)) {
      const todos = Array.from({ length: 3 }, (_, i) => ({ id: `t${key}${i}`, type: 'todo', title: `A to-do for ${key} number ${i}`, date: key, order: order++ }));
      items.push(...todos);
      const plan = [...habitList, ...todos].map(i => ({ itemId: i.id, title: i.title, type: i.type }));
      const results = plan.map(p => {
        const done = rand() < 0.75;
        return { ...p, status: done ? 'done' : 'missed', ...(done ? {} : { reason: pick(REASONS) || 'No time' }) };
      });
      days[key] = { planned: true, plan, finished: true, finishedAt: Date.now(), results, carried: [], carriedTo: addDays(key, 1), rating: 1 + Math.floor(rand() * 5) };
      if (rand() < 0.6) notesObj[key] = NOTE.repeat(3);
    }
    const big = { ...JSON.parse(store.exportJSON()), items, days, notes: notesObj };
    big.settings = { ...big.settings, startedOn: start };
    store.importJSON(JSON.stringify(big));

    const bytes = JSON.stringify(store.getState()).length;
    // 8 habits and 3 to-dos every single day, plus long notes most days: far more than normal
    ok(bytes < LIMIT_BYTES * 0.9, `5 years of heavy use is ${(bytes / 1024 / 1024).toFixed(2)} MB, under the ~5 MB limit`);

    // Years of notes: the Notes screen shows the newest 30 first, the rest on request
    const box = document.createElement('div');
    document.body.append(box);
    notes.rerender = () => notes.render(box);
    notes.render(box);
    eq(box.querySelectorAll('[data-action="open"]').length, 30, 'Notes shows 30 at first');
    notes.actions.more.call(notes);
    eq(box.querySelectorAll('[data-action="open"]').length, 90, '"Show more" adds 60');
    notes.leave();
    box.remove();

    const time = (fn, n = 5) => { const t = performance.now(); for (let i = 0; i < n; i++) fn(); return (performance.now() - t) / n; };
    const timings = {
      save: time(() => JSON.stringify(store.getState())),
      streaks: time(() => store.streaks()),
      habitStreaks: time(() => store.habits().forEach(h => store.habitStreak(h))),
      weekly: time(() => { weekSummary(store.getState(), weekStart(tk), tk); ratingLift(store.getState(), tk); missedPattern(store.getState(), tk); }),
    };
    for (const name of Object.keys(VIEWS)) timings[name] = Math.min(renderView(name), renderView(name));
    console.info('[longrun] 5 years:', (bytes / 1024 / 1024).toFixed(2), 'MB', JSON.stringify(Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, +v.toFixed(1)]))));
    for (const [name, ms] of Object.entries(timings)) ok(ms < 150, `${name} takes ${ms.toFixed(1)} ms (should feel instant)`);
    store.resetAll();
    setClock(null);
  });
});
