// Saves made before the Reminders / Hacks / Extra update must come through with nothing lost.
import { describe, test, eq, deep, ok } from './harness.js';
import * as store from '../js/store.js';
import { setClock } from '../js/dates.js';

const at = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); };

// Four days of use in the old format (no `hacks`, reminders with timers)
const todo = (id, title, date, order, extra = {}) => ({ id, order, type: 'todo', title, date, ...extra });
const result = (i, status, reason) => ({ itemId: i.id, title: i.title, type: 'todo', status, ...(reason ? { reason } : {}) });
const day = (list, extra) => ({
  finished: true, finishedAt: 1766260000000, planned: true, carried: [], carriedTo: '',
  plan: list.map(r => ({ itemId: r.itemId, title: r.title, type: r.type })), results: list, ...extra,
});
const items = [
  todo('a', '1 block of code', '2026-12-19', 1), todo('b', 'Gym', '2026-12-19', 2),
  todo('c', '2 blocks of code', '2026-12-20', 3), todo('d', 'Call grandma', '2026-12-22', 4, { carriedFrom: '2026-12-20' }),
  todo('e', 'Block of code', '2026-12-21', 5), todo('f', 'gym', '2026-12-22', 6), todo('g', 'Buy a present', '2026-12-23', 7),
];
const I = Object.fromEntries(items.map(i => [i.id, i]));
export const OLD_SAVE = {
  version: 1, items,
  days: {
    '2026-12-19': day([result(I.a, 'done'), result(I.b, 'missed', 'Too tired')], { rating: 4 }),
    '2026-12-20': day([result(I.c, 'done'), result(I.d, 'missed')], { carried: ['d'], carriedTo: '2026-12-21', rating: 3 }),
    '2026-12-21': day([result(I.e, 'done'), result(I.d, 'missed')], { carried: ['d'], carriedTo: '2026-12-22' }),
    '2026-12-22': day([result(I.f, 'done'), result(I.d, 'done')], { rating: 5 }),
    '2026-12-23': { finished: false, results: [], carried: [], planned: true, plan: [{ itemId: 'g', title: 'Buy a present', type: 'todo' }] },
  },
  notes: { '2026-12-20': 'Good day.\nTwo lines.' },
  quotes: [{ id: 'q1', text: 'Done is better than perfect.', author: '' }],
  reminders: [
    { id: 'r1', emoji: '💧', title: 'Drink some water', kind: 'every', every: 60, at: '09:00', on: true, last: 1766260000000, snooze: null, notified: 1766260000000, createdAt: 1766200000000 },
    { id: 'r2', emoji: '🐶', title: 'Walk the dog', kind: 'daily', every: 60, at: '18:00', on: false, last: null, snooze: null, notified: null, createdAt: 1766200000000 },
  ],
  settings: { theme: 'time', themeV: 2, startedOn: '2026-12-19', remindFrom: '08:00', remindTo: '22:00', notify: true, remindersSeeded: true },
};

describe('Updating: old saves', () => {
  test('nothing in an old save is changed or lost', () => {
    setClock(() => at('2026-12-23'));
    store.importJSON(JSON.stringify(OLD_SAVE));
    const now = JSON.parse(store.exportJSON());
    for (const part of Object.keys(OLD_SAVE)) {
      if (part !== 'settings') deep(now[part], OLD_SAVE[part], `${part} is identical`);
    }
    // (compared one by one: the order settings are stored in doesn't matter)
    for (const [k, v] of Object.entries(OLD_SAVE.settings)) eq(now.settings[k], v, `setting ${k}`);
    eq(Object.keys(now.settings).length, Object.keys(OLD_SAVE.settings).length);
    deep(Object.keys(now).filter(k => !(k in OLD_SAVE)), ['hacks', 'extras'], 'only the new, empty lists were added');
    deep([now.hacks, now.extras], [[], []]);
  });

  test('the four finished days count as a 4-day streak straight away', () => {
    deep(store.streaks(), { current: 4, best: 4 });
  });

  test('your own reminders are cards now; the old built-in ones are kept, but set aside', () => {
    deep(store.cards().map(c => [c.title, store.cardStatus(c)]), [['Drink some water', 'old'], ['Walk the dog', 'now']]);
    store.setCardDone('r1', null);
    eq(store.cardStatus(store.getCard('r1')), 'now', '"Bring back" works on them');
    store.importJSON(JSON.stringify(OLD_SAVE));
  });

  test('adding the suggestions keeps the ones you had, and never makes doubles', () => {
    const n = store.addStarterCards();
    eq(n, store.STARTER_CARDS.length);
    deep(store.cards().slice(0, 2), OLD_SAVE.reminders, 'the old ones are untouched');
    eq(store.addStarterCards(), 0);
  });
});

describe('Extra', () => {
  test('extras never touch the plan, the results or the streak', () => {
    store.importJSON(JSON.stringify(OLD_SAVE));
    const before = store.exportJSON();
    const x = store.addExtra('Helped a friend move', '2026-12-21');
    deep(JSON.parse(store.exportJSON()).days, OLD_SAVE.days);
    deep(store.dayStats('2026-12-21'), { done: 1, total: 2, finished: true, skipped: false });
    deep(store.streaks(), { current: 4, best: 4 });
    eq(store.extrasOn('2026-12-21')[0].text, 'Helped a friend move');
    store.deleteExtra(x.id);
    eq(store.exportJSON(), before);
  });

  test('they are logged for today by default, newest day first', () => {
    store.addExtra('Fixed the sink', '2026-12-20');
    eq(store.addExtra('Extra block of code').date, '2026-12-23');
    deep(store.extras().map(x => x.text), ['Extra block of code', 'Fixed the sink']);
  });

  test('a to-do without a day (from the old Later list) lands on the next open day', () => {
    const save = structuredClone(OLD_SAVE);
    save.items.push({ id: 'z', type: 'todo', title: 'Sell the bike', date: null, order: -1 });
    store.importJSON(JSON.stringify(save));
    eq(store.getItem('z').date, '2026-12-24', 'the 23rd is already locked');
    ok(store.itemsFor('2026-12-24').some(i => i.title === 'Sell the bike'));
  });
});

describe('Hacks', () => {
  test('add, edit, delete, and they’re part of a backup', () => {
    const h = store.addHack({ text: '  Start with 5 minutes ', when: 'can’t start' });
    eq(store.getHack(h.id).text, 'Start with 5 minutes');
    store.updateHack(h.id, { text: 'Start with 2 minutes' });
    const backup = store.exportJSON();
    store.deleteHack(h.id);
    eq(store.hacks().length, 0);
    store.importJSON(backup);
    eq(store.hacks()[0].text, 'Start with 2 minutes');
  });
});

test('cleanup', () => { setClock(); store.resetAll(); });
