// Which to-dos count as the same thing, and the numbers that come out.
import { describe, test, eq, deep, ok } from './harness.js';
import { mainWords, amountOf, repeats } from '../js/counts.js';

const same = (a, b) => mainWords(a).join() === mainWords(b).join();

// One day per list; "x " in front = missed
function data(...lists) {
  const days = {};
  lists.forEach((list, d) => {
    const results = list.map((t, i) => ({ itemId: `${d}-${i}`, type: 'todo', title: t.replace(/^x /, ''), status: t.startsWith('x ') ? 'missed' : 'done' }));
    days[`2026-12-${String(d + 1).padStart(2, '0')}`] = { finished: true, results };
  });
  return { days };
}
const brief = state => repeats(state).map(g => [g.name, g.done]);

describe('Counts: what is the same thing', () => {
  test('numbers, plurals, capitals and small words don’t matter', () => {
    for (const t of ['2 blocks of code', 'Block of code', 'one block of code', 'a code block', '3x block of code']) ok(same('1 block of code', t), t);
    ok(same('Go running', 'go run'));
    ok(same('Read 20 pages', 'reading 5 pages'));
  });

  test('works for Serbian endings and accents too', () => {
    ok(same('1 blok koda', '2 bloka koda'));
    ok(same('blok koda', '5 blokova koda'));
    ok(same('Učenje', 'ucenje'));
  });

  test('different things stay apart', () => {
    ok(!same('Call mom', 'Call the dentist'));
    ok(!same('Clean the desk', 'Clean the kitchen'));
    ok(!same('Workout', 'Work'));
  });

  test('amounts come from numbers in the title, but not clock times', () => {
    eq(amountOf('3 blocks of code'), 3);
    eq(amountOf('two blocks of code'), 2);
    eq(amountOf('1.5 hours of math'), 1.5);
    eq(amountOf('Read 20 pages'), 20);
    eq(amountOf('Run 5km'), 5);
    eq(amountOf('Meeting at 5'), 1);
    eq(amountOf('Dentist at 5 pm'), 1);
    eq(amountOf('Dentist 5pm'), 1);
    eq(amountOf('Study chapter 3 again'), 1);
    eq(amountOf('Block of code'), 1);
  });
});

describe('Counts: the numbers', () => {
  test('counts what you did, not what you planned', () => {
    const [g] = repeats(data(['1 block of code'], ['2 blocks of code'], ['x block of code']));
    deep([g.done, g.planned, g.total], [2, 3, 3]);
  });

  test('the name leaves out numbers that change', () => {
    const [g] = repeats(data(['Read 20 pages'], ['Read 10 pages'], ['Read 15 pages']));
    deep([g.name, g.done, g.total], ['Read pages', 3, 45]);
    eq(repeats(data(['Drink 2 liters of water'], ['drink 2 liters of water']))[0].name, 'Drink 2 liters of water', 'a number that stays the same is kept');
  });

  test('something that came up once isn’t listed', () => {
    deep(brief(data(['Gym', 'Buy milk'], ['Gym'])), [['Gym', 2]]);
  });

  test('a longer version joins the short one you use more', () => {
    deep(brief(data(['block of code'], ['block of code'], ['1 block of code for the site'])), [['Block of code', 3]]);
  });

  test('one general to-do doesn’t swallow the specific ones', () => {
    const s = data(['Clean', 'Clean desk'], ['Clean desk', 'Clean kitchen'], ['Clean kitchen']);
    deep(brief(s).sort(), [['Clean desk', 2], ['Clean kitchen', 2]]);
  });

  test('a to-do that rolled over is one to-do, not several', () => {
    const r = status => ({ itemId: 'x', type: 'todo', title: 'Call grandma', status });
    const days = { '2026-12-01': { finished: true, results: [r('missed')] }, '2026-12-02': { finished: true, results: [r('done')] } };
    deep(repeats({ days }), []);
  });

  test('extras count too', () => {
    const s = data(['1 block of code']);
    s.extras = [{ id: 'e', text: '2 blocks of code', date: '2026-12-01' }];
    const [g] = repeats(s);
    deep([g.done, g.total], [2, 3]);
  });

  test('skipped and unfinished days don’t count', () => {
    const s = data(['Gym'], ['Gym'], ['Gym']);
    s.days['2026-12-02'].skipped = true;
    s.days['2026-12-03'].finished = false;
    deep(repeats(s), []);
  });
});
