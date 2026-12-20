// The weekly review's numbers, on hand-made histories.
import { describe, test, eq, ok, near, deep } from './harness.js';
import { weekStart, weekToReview, weekSummary, ratingLift, missedPattern } from '../js/insights.js';
import { addDays } from '../js/dates.js';

// A finished day. results: [[habitId, 'done' | 'missed', reason?], …]
function day(results, rating) {
  return {
    finished: true,
    rating,
    results: results.map(([id, status, reason]) => ({ itemId: id, title: id, type: 'habit', status, ...(reason ? { reason } : {}) })),
  };
}
const stateOf = (days, notes = {}) => ({ days, notes, items: [] });

describe('Insights: weeks', () => {
  test('weeks start on Monday', () => {
    eq(weekStart('2026-12-20'), '2026-12-14', 'Sunday → that week’s Monday');
    eq(weekStart('2026-12-14'), '2026-12-14');
    eq(weekStart('2027-01-01'), '2026-12-28', 'across the new year');
  });

  test('which week the Today card offers', () => {
    eq(weekToReview('2026-12-20'), '2026-12-14', 'Sunday: this week');
    eq(weekToReview('2026-12-21'), '2026-12-14', 'Monday: last week');
    eq(weekToReview('2026-12-23'), null, 'midweek: no card');
  });

  test('week summary: totals, best run, compared to the week before', () => {
    const d = {};
    const mon = '2026-12-14';
    d[addDays(mon, 0)] = day([['a', 'done'], ['b', 'done']], 4);
    d[addDays(mon, 1)] = day([['a', 'done'], ['b', 'done']], 5);
    d[addDays(mon, 2)] = day([['a', 'done'], ['b', 'done']], 4);
    d[addDays(mon, 3)] = day([['a', 'done'], ['b', 'missed']], 2);
    d[addDays(mon, 4)] = day([['a', 'done'], ['b', 'done']], 5);
    // the week before: half done
    d[addDays(mon, -7)] = day([['a', 'done'], ['b', 'missed']], 3);
    const notes = { [addDays(mon, 1)]: 'short', [addDays(mon, 4)]: 'the longest note of the week' };

    const w = weekSummary(stateOf(d, notes), mon, '2026-12-20');
    eq(w.done, 9);
    eq(w.total, 10);
    near(w.rate, 0.9);
    near(w.prevRate, 0.5);
    near(w.rating, 4);
    eq(w.bestRun, 3, 'Mon–Wed perfect, Thu broke it');
    eq(w.finished, 5);
    eq(w.bestDay.key, addDays(mon, 1), 'Tue and Fri are both rated 5 with everything done: the first one wins');
    deep(w.habits.map(h => [h.id, h.done, h.due]), [['a', 5, 5], ['b', 4, 5]]);
    eq(w.note.key, addDays(mon, 4));
    eq(w.days[5].status, 'open', 'Saturday not finished');
  });

  test('an empty week', () => {
    const w = weekSummary(stateOf({}), '2026-12-14', '2026-12-20');
    eq(w.total, 0);
    eq(w.rate, null);
    eq(w.bestDay, null);
    eq(w.note, null);
  });

  test('future days are marked as such', () => {
    const w = weekSummary(stateOf({}), '2026-12-14', '2026-12-16');
    eq(w.days[2].status, 'open');
    eq(w.days[3].status, 'future');
  });
});

describe('Insights: patterns', () => {
  test('rating lift: days with the habit are rated higher', () => {
    const d = {};
    const today = '2026-12-20';
    // workout done → great days, missed → bad days
    [1, 3, 5, 7].forEach(i => { d[addDays(today, -i)] = day([['workout', 'done'], ['water', 'done']], 5); });
    [2, 4, 6].forEach(i => { d[addDays(today, -i)] = day([['workout', 'missed'], ['water', 'done']], 2); });
    const lift = ratingLift(stateOf(d), today);
    eq(lift.length, 1, 'water is never missed, so there is nothing to compare');
    eq(lift[0].id, 'workout');
    near(lift[0].diff, 3);
  });

  test('rating lift needs enough days on both sides', () => {
    const d = {};
    const today = '2026-12-20';
    d[addDays(today, -1)] = day([['x', 'done']], 5);
    d[addDays(today, -2)] = day([['x', 'missed']], 1);
    eq(ratingLift(stateOf(d), today).length, 0);
  });

  test('most missed: reason and "on weekdays"', () => {
    const d = {};
    // Mon 14 – Sun 20 Dec 2026: reading missed Mon–Thu, done on the weekend
    d['2026-12-14'] = day([['Reading', 'missed', 'Too tired']]);
    d['2026-12-15'] = day([['Reading', 'missed', 'too tired']]);
    d['2026-12-16'] = day([['Reading', 'missed', 'Busy']]);
    d['2026-12-17'] = day([['Reading', 'missed', 'Too tired']]);
    d['2026-12-19'] = day([['Reading', 'done']]);
    d['2026-12-20'] = day([['Reading', 'done']]);
    const m = missedPattern(stateOf(d), '2026-12-20');
    eq(m.title, 'Reading');
    eq(m.missed, 4);
    eq(m.due, 6);
    eq(m.reason.toLowerCase(), 'too tired', 'counted without caring about upper/lower case');
    eq(m.when, 'on weekdays');
  });

  test('most missed: one weekday stands out', () => {
    const d = {};
    ['2026-11-30', '2026-12-07', '2026-12-14'].forEach(k => { d[k] = day([['Gym', 'missed']]); }); // Mondays
    d['2026-12-16'] = day([['Gym', 'missed']]); // a Wednesday
    d['2026-12-18'] = day([['Gym', 'done']]);
    const m = missedPattern(stateOf(d), '2026-12-20');
    eq(m.when, 'on Mondays');
    eq(m.reason, '', 'no reason came up twice');
  });

  test('missing something once isn’t a pattern', () => {
    const d = { '2026-12-18': day([['Walk', 'missed']]), '2026-12-19': day([['Walk', 'done']]) };
    eq(missedPattern(stateOf(d), '2026-12-20'), null);
  });

  test('skipped days are ignored', () => {
    const d = {
      '2026-12-18': { ...day([['Walk', 'missed']]), skipped: true },
      '2026-12-19': { ...day([['Walk', 'missed']]), skipped: true },
    };
    eq(missedPattern(stateOf(d), '2026-12-20'), null);
    ok(weekSummary(stateOf(d), '2026-12-14', '2026-12-20').total === 0);
  });
});
