/*
  Long-use simulation: "will it still work 50 days in? 500?"

  1. Lives a full year of days on the fake clock (Jan 2027 → Jan 2028, so it
     crosses both clock changes and New Year), the way a person would; see
     tests/simulate.js. After every single day it checks that nothing got lost
     or tangled. You can watch the same year at tests/simulation.html.
  2. Builds 5 years of history in one go and times every screen and number,
     to make sure the app doesn't get slow or run out of storage.
*/
import { describe, test, eq, ok } from './harness.js';
import * as store from '../js/store.js';
import { setClock, addDays, fromKey, todayKey } from '../js/dates.js';
import { weekStart, weekSummary, ratingLift, missedPattern } from '../js/insights.js';
import { simulate } from './simulate.js';
import today from '../js/views/today.js';
import history from '../js/views/history.js';
import week from '../js/views/week.js';
import notes from '../js/views/notes.js';
import quotes from '../js/views/quotes.js';
import hacks from '../js/views/hacks.js';
import remember from '../js/views/remember.js';
import habits from '../js/views/habits.js';
import extra from '../js/views/extra.js';
import settings from '../js/views/settings.js';
import { repeats } from '../js/counts.js';

const VIEWS = { today, history, week, notes, quotes, hacks, remember, habits, extra, settings };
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

describe('Long use: a year of days', () => {
  test('365 days of normal use, checked every day', async () => {
    let backups = 0;
    const res = await simulate({
      start: '2027-01-01',
      end: '2028-01-01',
      async onDay({ key, stats }) {
        const next = addDays(key, 1);
        // Once a month, every number the screens show must still work
        if (fromKey(next).getDate() === 1) {
          const tk = todayKey();
          const { current, best } = store.streaks();
          ok(current >= 0 && best >= current, `${next}: streaks make sense`);
          const rate = store.completionRate(30);
          ok(rate === null || (rate >= 0 && rate <= 1), `${next}: completion rate`);
          store.topReasons();
          for (const h of store.habits()) ok(store.habitStreak(h) >= 0, 'habit streak');
          weekSummary(store.getState(), weekStart(addDays(tk, -7)), tk);
          ratingLift(store.getState(), tk);
          missedPattern(store.getState(), tk);
          for (const name of Object.keys(VIEWS)) renderView(name);
        }
        // Every 100 days: a backup restores to exactly the same data
        if (stats.finished % 100 === 0 && stats.finished / 100 > backups) {
          backups++;
          const before = store.exportJSON();
          store.importJSON(before);
          eq(store.exportJSON(), before, `${next}: backup round trip`);
        }
        // Let the browser breathe between months
        if (stats.finished % 30 === 0) await new Promise(r => setTimeout(r));
      },
    });
    eq(res.days, 365, 'lived every day of the year');
    eq(res.finished + res.away, 365, `every day was either finished or forgotten (${res.finished} + ${res.away})`);
    ok(res.bytes < LIMIT_BYTES / 4, `a year of data is ${(res.bytes / 1024).toFixed(0)} KB, well under the limit`);
    console.info(`[longrun] 1 year: ${res.finished} days finished, ${res.away} days away, ${res.undos} undos, ${res.unlocks} unlocks, ${(res.bytes / 1024).toFixed(0)} KB saved`);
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
      repeats: time(() => repeats(store.getState())),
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
