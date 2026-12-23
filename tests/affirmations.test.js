// The kind lines about what you did: they must always be true.
import { describe, test, eq, ok, deep } from './harness.js';
import { affirmations, honestLines } from '../js/affirmations.js';
import { addDays } from '../js/dates.js';

let n = 0;
const day = (...items) => ({ finished: true, results: items.map(([title, status = 'done', reason]) => ({ itemId: `i${n++}`, title, type: 'todo', status, ...(reason ? { reason } : {}) })) });
const ids = list => list.map(a => a.id.slice(4));
const textOf = (list, id) => list.find(a => a.id === `aff:${id}`)?.text;
const MON = '2026-12-14';

describe('Affirmations', () => {
  test('nothing done yet: nothing to say', () => {
    deep(affirmations({ days: {} }, MON), [], 'also with a save from before Extra existed');
    deep(affirmations({ days: { [MON]: day(['a', 'missed'], ['b']) }, extras: [] }, MON), []);
  });

  test('counts this week’s done things plus extras, never missed ones', () => {
    const state = {
      days: {
        [addDays(MON, -1)]: day(['sunday before']),
        [MON]: day(['a'], ['b'], ['c', 'missed']),
        [addDays(MON, 1)]: day(['d']),
        [addDays(MON, 2)]: { finished: true, skipped: true, results: [] },
      },
      extras: [{ id: 'x', text: 'helped a friend', date: MON }],
    };
    const list = affirmations(state, addDays(MON, 3));
    ok(textOf(list, 'week').startsWith('You got 4 things done this week.'), textOf(list, 'week'));
    ok(textOf(list, 'extra').startsWith('You did 1 thing this week that wasn’t'));
    ok(textOf(list, 'ahead').startsWith('You’re 4 things ahead'), 'last week’s Sunday has not come round yet');
  });

  test('a fresh week looks back at last week', () => {
    const state = { days: { [MON]: day(['a'], ['b'], ['c']) }, extras: [] };
    deep(ids(affirmations(state, addDays(MON, 7))), ['last-week']);
  });

  test('the affirmations leave a slower week out', () => {
    const state = { days: { [addDays(MON, -7)]: day(['a'], ['b'], ['c'], ['d'], ['e']), [MON]: day(['f'], ['g'], ['h']) }, extras: [] };
    deep(ids(affirmations(state, MON)), ['week']);
  });

  test('perfect yesterday, streak, and what you keep doing', () => {
    const days = {};
    for (let i = 0; i < 3; i++) days[addDays(MON, i)] = day([`${i + 1} blocks of code`], [['Gym', 'Shop', 'Call mom'][i]]);
    const list = affirmations({ days, extras: [] }, addDays(MON, 3), 3);
    deep(ids(list), ['week', 'streak', 'perfect', 'repeat']);
    eq(textOf(list, 'repeat'), 'Blocks of code: done 3 times in the last 7 days. That’s a real habit now.');
  });
});

describe('Honest lines', () => {
  const week = (...perDay) => ({ days: Object.fromEntries(perDay.map((items, i) => [addDays(MON, i), day(...items)])), extras: [] });

  test('skipping something twice or more is pointed out, with your usual reason', () => {
    const state = week([['Gym', 'missed', 'Too tired']], [['gym', 'missed', 'too tired']], [['Gym', 'missed'], ['Read', 'missed']]);
    const list = honestLines(state, addDays(MON, 3));
    deep(ids(list), ['skipped-0'], '"Read" was only skipped once');
    eq(list[0].text, 'You skipped “Gym” 3 times in the last 7 days. Usual reason: “Too tired”. Look into it.');
    ok(list[0].honest);
  });

  test('it stops once you have done it, and after 7 days', () => {
    const missed = [['Gym', 'missed']];
    deep(honestLines(week(missed, missed, [['Gym']]), addDays(MON, 3)), []);
    eq(honestLines(week(missed, missed), addDays(MON, 6)).length, 1);
    deep(honestLines(week(missed, missed), addDays(MON, 7)), []);
  });

  test('skipped days and falling behind; today doesn’t count until it is finished', () => {
    const state = week([['a'], ['b'], ['c'], ['d']], [['e'], ['f'], ['g']]);
    deep(ids(honestLines(state, addDays(MON, 7))), [], 'Monday: nothing to compare yet');
    state.days[addDays(MON, 7)] = day(['a']);
    deep(ids(honestLines(state, addDays(MON, 8))), ['behind']);
    ok(honestLines(state, addDays(MON, 8))[0].text.startsWith('You’re 3 things behind'));
    const gone = { finished: true, skipped: true, results: [] };
    deep(ids(honestLines({ days: { [MON]: gone, [addDays(MON, 1)]: gone } }, addDays(MON, 2))), ['days']);
  });

  test('a new or clean history has nothing to point out', () => {
    deep(honestLines({ days: {} }, MON), []);
    deep(honestLines(week([['a']], [['b']]), addDays(MON, 2)), []);
  });
});
