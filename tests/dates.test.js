import { describe, test, eq, deep } from './harness.js';
import { toKey, fromKey, addDays, weekday, mondayIndex, monthGrid, scheduleText, setClock, todayKey } from '../js/dates.js';

describe('Dates', () => {
  test('day keys round-trip', () => {
    eq(toKey(fromKey('2026-12-19')), '2026-12-19');
    eq(toKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05', 'late evening stays on the same day');
  });

  test('addDays crosses months and years', () => {
    eq(addDays('2026-12-30', 2), '2027-01-01');
    eq(addDays('2026-03-01', -1), '2026-02-28');
    eq(addDays('2028-03-01', -1), '2028-02-29', 'leap year');
  });

  test('addDays is safe around clock changes (DST)', () => {
    // Europe moves the clocks on these days; a day key must still move by exactly one day
    eq(addDays('2026-03-28', 1), '2026-03-29');
    eq(addDays('2026-03-29', 1), '2026-03-30');
    eq(addDays('2026-10-25', 1), '2026-10-26');
    let k = '2026-01-01';
    for (let i = 0; i < 365; i++) k = addDays(k, 1);
    eq(k, '2027-01-01', '365 single steps = one year');
  });

  test('weekday and Monday-first index', () => {
    eq(weekday('2026-12-20'), 0, 'Dec 20 2026 is a Sunday');
    eq(weekday('2026-12-21'), 1);
    eq(mondayIndex('2026-12-21'), 0, 'Monday is first');
    eq(mondayIndex('2026-12-20'), 6, 'Sunday is last');
  });

  test('month grid starts on Monday', () => {
    const cells = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    eq(cells[0], null);
    eq(cells[1], '2026-12-01');
    eq(cells.filter(Boolean).length, 31);
  });

  test('schedule text', () => {
    eq(scheduleText([0, 1, 2, 3, 4, 5, 6]), 'Every day');
    eq(scheduleText([5, 1, 2, 4, 3]), 'Weekdays');
    eq(scheduleText([6, 0]), 'Weekends');
    eq(scheduleText([0, 1, 3]), 'Mon, Wed, Sun');
  });

  test('the test clock changes "today"', () => {
    setClock(() => new Date(2030, 4, 6, 12));
    eq(todayKey(), '2030-05-06');
    setClock();
    deep(todayKey(), toKey(new Date()), 'back to the real clock');
  });
});
