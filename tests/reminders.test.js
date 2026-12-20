// When each reminder is due. Reminder hours are the defaults: 08:00–22:00.
import { describe, test, eq, ok } from './harness.js';
import * as store from '../js/store.js';

const at = (key, h, m = 0) => { const [y, mo, d] = key.split('-').map(Number); return new Date(y, mo - 1, d, h, m).getTime(); };
const R = o => ({ on: true, snooze: null, every: 60, at: '09:00', kind: 'every', ...o });
const due = (r, now) => store.nextDue(r, now).at;

describe('Reminders', () => {
  test('setup: default reminder hours', () => {
    store.resetAll();
    eq(store.getSettings().remindFrom, '08:00');
    eq(store.getSettings().remindTo, '22:00');
  });

  test('"every hour" counts from the last Done', () => {
    const r = R({ createdAt: at('2026-12-10', 9), last: at('2026-12-10', 10, 15) });
    eq(due(r, at('2026-12-10', 10, 30)), at('2026-12-10', 11, 15));
  });

  test('after a quiet night it starts again in the morning', () => {
    const r = R({ createdAt: at('2026-12-09', 21, 30), last: at('2026-12-09', 21, 30) });
    eq(due(r, at('2026-12-10', 7)), at('2026-12-10', 9), '08:00 start + 1 hour');
  });

  test('never goes off after reminder hours', () => {
    const r = R({ createdAt: at('2026-12-10', 21, 30), last: at('2026-12-10', 21, 30) });
    eq(due(r, at('2026-12-10', 21, 45)), at('2026-12-11', 9));
  });

  test('missed in the evening → doesn’t nag at night', () => {
    const r = R({ createdAt: at('2026-12-10', 20), last: at('2026-12-10', 20) });
    eq(due(r, at('2026-12-10', 23)), at('2026-12-11', 9));
  });

  test('daily reminder is due once its time has passed', () => {
    const r = R({ kind: 'daily', createdAt: at('2026-12-08', 12), last: null });
    const now = at('2026-12-10', 10);
    eq(due(r, now), at('2026-12-10', 9));
    ok(store.reminderIsDue(r, now));
  });

  test('daily reminder done early in the day counts for today', () => {
    const r = R({ kind: 'daily', createdAt: at('2026-12-08', 12), last: at('2026-12-10', 8) });
    eq(due(r, at('2026-12-10', 10)), at('2026-12-11', 9));
  });

  test('a daily reminder made after its time starts tomorrow', () => {
    const r = R({ kind: 'daily', createdAt: at('2026-12-10', 9, 30), last: null });
    eq(due(r, at('2026-12-10', 10)), at('2026-12-11', 9));
  });

  test('"Later" snoozes until the snooze time', () => {
    const r = R({ createdAt: at('2026-12-10', 8), last: at('2026-12-10', 8), snooze: at('2026-12-10', 10, 15) });
    eq(due(r, at('2026-12-10', 10)), at('2026-12-10', 10, 15));
    eq(store.reminderIsDue(r, at('2026-12-10', 10)), false);
  });

  test('reminder hours: "to" must be after "from"', () => {
    eq(store.setRemindHours('20:00', '09:00'), false);
    eq(store.getSettings().remindFrom, '08:00', 'unchanged');
  });

  test('Undo after Done puts the timer back exactly', () => {
    store.resetAll();
    const r = store.reminders()[0];
    const before = store.reminderTiming(r.id);
    store.doneReminder(r.id);
    ok(store.getReminder(r.id).last !== before.last, 'Done moved the timer');
    store.restoreReminderTiming(r.id, before);
    eq(store.getReminder(r.id).last, before.last);
    eq(store.getReminder(r.id).snooze, before.snooze);
  });

  test('comes with 10 suggestions, 5 switched on', () => {
    store.resetAll();
    eq(store.reminders().length, 10);
    eq(store.reminders().filter(r => r.on).length, 5);
  });
});
