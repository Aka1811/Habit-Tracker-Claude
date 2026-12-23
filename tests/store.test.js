/*
  The daily cycle, streaks and backups, driven through the real store.
  Data lives in memory here (see tests/index.html), and setClock() lets each
  test pretend it's a given day.
*/
import { describe, test, eq, deep, ok, throws } from './harness.js';
import * as store from '../js/store.js';
import { setClock, addDays } from '../js/dates.js';

const EVERY = [0, 1, 2, 3, 4, 5, 6];

const noon = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const onDay = (key, fn) => { setClock(() => noon(key)); return fn?.(); };

function fresh(startKey) {
  onDay(startKey, () => store.resetAll());
}

// Plan, lock and finish a day. done: item ids that were done (everything else missed)
function finish(key, done = [], { rating, reasons = {} } = {}) {
  onDay(key, () => {
    if (!store.isPlanned(key)) store.lockPlan(key);
    const statuses = Object.fromEntries(store.planFor(key).map(p => [p.itemId, done.includes(p.itemId) ? 'done' : 'missed']));
    store.finishDay(key, statuses, reasons);
    if (rating) store.setRating(key, rating);
  });
}

describe('Store: daily cycle', () => {
  test('a locked plan is frozen: renaming a habit later doesn’t change it', () => {
    fresh('2026-12-01');
    const h = onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Read', days: EVERY }));
    onDay('2026-12-01', () => store.lockPlan('2026-12-01'));
    store.updateItem(h.id, { title: 'Read 30 pages' });
    eq(store.planFor('2026-12-01')[0].title, 'Read');
    eq(store.planFor('2026-12-02')[0].title, 'Read 30 pages', 'unplanned days use the new name');
  });

  test('a missed to-do rolls over to the next day, and Redo brings it back', () => {
    fresh('2026-12-01');
    const t = onDay('2026-12-01', () => store.addItem({ type: 'todo', title: 'Pay rent', date: '2026-12-01' }));
    finish('2026-12-01', []);
    eq(store.getItem(t.id).date, '2026-12-02');
    eq(store.getItem(t.id).carriedFrom, '2026-12-01');
    onDay('2026-12-01', () => store.reopenDay('2026-12-01'));
    eq(store.getItem(t.id).date, '2026-12-01');
    eq(store.getItem(t.id).carriedFrom, undefined);
  });

  test('a done to-do stays on its day', () => {
    fresh('2026-12-01');
    const t = onDay('2026-12-01', () => store.addItem({ type: 'todo', title: 'Call mom', date: '2026-12-01' }));
    finish('2026-12-01', [t.id]);
    eq(store.getItem(t.id).date, '2026-12-01');
    deep(store.dayStats('2026-12-01'), { done: 1, total: 1, finished: true, skipped: false });
  });

  test('forgotten days show up as pending, and can be skipped', () => {
    fresh('2026-12-01');
    onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Walk', days: EVERY }));
    onDay('2026-12-04');
    deep(store.pendingDays(), ['2026-12-01', '2026-12-02', '2026-12-03']);
    onDay('2026-12-04', () => store.skipDays(store.pendingDays()));
    deep(store.pendingDays(), []);
    ok(store.getDay('2026-12-02').skipped);
  });

  test('rating a day, and tapping the same rating again clears it', () => {
    fresh('2026-12-01');
    store.setRating('2026-12-01', 4);
    eq(store.getRating('2026-12-01'), 4);
    store.setRating('2026-12-01', 4);
    eq(store.getRating('2026-12-01'), null);
  });
});

describe('Store: streaks', () => {
  test('every finished day counts, however much got done; an unfinished today doesn’t break it', () => {
    fresh('2026-12-01');
    const h = onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Water', days: EVERY }));
    finish('2026-12-01', [h.id]);
    finish('2026-12-02', []);               // nothing done, but the day was finished
    finish('2026-12-03', [h.id]);
    onDay('2026-12-04');                    // today, not finished yet
    deep(store.streaks(), { current: 3, best: 3 });
    finish('2026-12-04', [h.id]);
    eq(store.streaks().current, 4, 'Finish day adds one');
    onDay('2026-12-04', () => store.reopenDay('2026-12-04'));
    eq(store.streaks().current, 3, 'Undo takes it back');
  });

  test('a forgotten or skipped day ends the streak, finishing it late saves it', () => {
    fresh('2026-12-01');
    const h = onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Water', days: EVERY }));
    finish('2026-12-01', [h.id]);
    finish('2026-12-02', [h.id]);
    finish('2026-12-04', [h.id]);
    deep(store.streaks(), { current: 1, best: 2 }, 'the 3rd was forgotten');
    onDay('2026-12-04', () => store.finishDay('2026-12-03', {}, {}));
    deep(store.streaks(), { current: 4, best: 4 }, 'reviewed late');
    onDay('2026-12-06', () => store.skipDays(['2026-12-05']));
    deep(store.streaks(), { current: 0, best: 4 }, 'skipping ends it');
  });

  test('an empty day counts too, if you finish it', () => {
    fresh('2026-12-04');
    finish('2026-12-04');
    finish('2026-12-05');
    eq(store.streaks().current, 2);
  });

  test('habit streak counts only the days it’s due', () => {
    fresh('2026-12-04');
    const h = onDay('2026-12-04', () => store.addItem({ type: 'habit', title: 'Gym', days: [1, 3, 5] }));
    finish('2026-12-04', [h.id]); // Fri
    finish('2026-12-05', []);     // Sat: not due, nothing to do
    finish('2026-12-07', [h.id]); // Mon
    finish('2026-12-09', [h.id]); // Wed
    onDay('2026-12-10');
    eq(store.habitStreak(store.getItem(h.id)), 3);
  });
});

describe('Store: backups', () => {
  test('no backup reminder before there is anything to save', () => {
    fresh('2026-12-01');
    onDay('2026-12-20');
    eq(store.backupDue(noon('2026-12-20').getTime()), false);
  });

  test('reminds 10 days after starting, then 10 days after each backup', () => {
    fresh('2026-12-01');
    const h = onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Walk', days: EVERY }));
    finish('2026-12-01', [h.id]);
    eq(store.backupDue(noon('2026-12-10').getTime()), false, 'after 9 days');
    eq(store.backupDue(noon('2026-12-11').getTime()), true, 'after 10 days');
    store.markBackedUp('download', noon('2026-12-11').getTime());
    eq(store.backupDue(noon('2026-12-20').getTime()), false, '9 days after a backup');
    eq(store.backupDue(noon('2026-12-21').getTime()), true, '10 days after a backup');
  });

  test('"Later" hides the reminder for 3 days', () => {
    fresh('2026-12-01');
    const h = onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Walk', days: EVERY }));
    finish('2026-12-01', [h.id]);
    store.snoozeBackup(3, noon('2026-12-10').getTime());
    eq(store.backupDue(noon('2026-12-12').getTime()), false);
    eq(store.backupDue(noon('2026-12-13').getTime() + 1), true);
  });

  test('export → import gives back the same data', () => {
    fresh('2026-12-01');
    onDay('2026-12-01', () => store.addItem({ type: 'habit', title: 'Stretch', days: EVERY }));
    store.setNote('2026-12-01', 'Hello');
    const json = store.exportJSON();
    store.resetAll();
    eq(store.habits().length, 0);
    store.importJSON(json);
    eq(store.habits()[0].title, 'Stretch');
    eq(store.getNote('2026-12-01'), 'Hello');
  });

  test('importing something that isn’t a backup is refused', () => {
    throws(() => store.importJSON('{"hello": 1}'));
    throws(() => store.importJSON('not json'));
  });
});

// Leave the real clock in place for anything that runs after
test('cleanup', () => { setClock(); store.resetAll(); });
