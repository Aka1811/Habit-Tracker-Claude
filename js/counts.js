/*
  Counts: which to-dos keep coming back, and how often you did them.

  You type to-dos freely, so the same thing is rarely written the same way
  twice: "1 block of code", "2 blocks of code", "Block of code". To count them
  together, each title is boiled down to its main words:
    1. lowercase, accents and numbers removed
    2. small filler words dropped ("of", "the", "my"…)
    3. word endings cut, so "block" = "blocks" and "code" = "coding"
  Titles left with the same words are the same thing. A longer version also
  joins a shorter one you use more ("block of code" ← "block of code for school").

  Like insights.js, this only reads the data it's given and changes nothing.
*/

const FILLER = new Set((
  'a an the of to for and or in on at by my some more with from it this that do i '
  + 'u na za od sa se s iz po' // Serbian / Croatian
).split(' '));
const NUMBER_WORDS = new Map(Object.entries({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  jedan: 1, jednu: 1, dva: 2, dve: 2, tri: 3, cetiri: 4, pet: 5,
}));

// Cut a word's ending. The result isn't always a real word ("code" → "cod"),
// it only has to come out the same for every form of it.
function stem(w) {
  const cut = (re, min) => { const s = w.replace(re, ''); if (s.length >= min) w = s; };
  if (/ing$/.test(w)) cut(/ing$/, 3);
  else if (/(ova|ovi|ama|ima)$/.test(w)) cut(/(ova|ovi|ama|ima)$/, 4);
  else if (/s$/.test(w) && !/ss$/.test(w)) cut(/s$/, 3);
  cut(/[aeiou]$/, 3);
  return w.replace(/([^aeiou])\1$/, '$1'); // "runn(ing)" → "run"
}

const plain = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'dj').replace(/['’]/g, '');

// Boiling a title down is the slow part, and the same titles come back all the
// time, so each answer is remembered (starting over at 20,000, to stay small).
function remembered(fn) {
  const known = new Map();
  return title => {
    let answer = known.get(title);
    if (answer === undefined) {
      if (known.size >= 20000) known.clear();
      known.set(title, answer = fn(title));
    }
    return answer;
  };
}

export const mainWords = remembered(title => {
  const words = plain(title).replace(/\d+\s*x\b/g, ' ').match(/\p{L}+/gu) ?? [];
  const main = words.filter(w => !FILLER.has(w) && !NUMBER_WORDS.has(w)).map(stem);
  return [...new Set(main.length ? main : words)].sort();
});

// How many of something a title asks for: "3 blocks of code" → 3, "Read 20 pages" → 20.
// No amount → 1. Clock times and numbered things ("at 5 pm", "chapter 3") aren't amounts.
const AMOUNT = /(?<![\p{L}\p{N}:.,])(\d+(?:[.,]\d+)?)\s*x?\s*(?=\p{L})(?!(?:am|pm|h)\b)/u;
const NOT_AMOUNT = /\b(?:at|by|before|after|until|till|on|from|to|page|chapter|day|week|part|lesson|u|do|od|oko)\s+$/;
export const amountOf = remembered(title => {
  const t = plain(title).trim();
  const word = NUMBER_WORDS.get(t.split(/\s+/)[0]);
  if (word) return word;
  const m = t.match(AMOUNT);
  if (!m || NOT_AMOUNT.test(t.slice(0, m.index))) return 1;
  return parseFloat(m[1].replace(',', '.')) || 1;
});

const capital = t => t.charAt(0).toUpperCase() + t.slice(1);

// The title without its amount, with a capital letter: "2 blocks of code" → "Blocks of code"
function nameOf(title) {
  const t = amountOf(title) === 1 && !/^1\s/.test(title.trim()) ? title.trim() : title.trim().replace(AMOUNT, '');
  return capital(t);
}

const isWithin = (small, big) => small.every(w => big.includes(w));

/*
  Everything you've planned at least twice, most done first:
  [{ id, name, done, planned, total, entries: [{ key, title, status, amount }] }]
    done    = how many times you did it        total = the numbers added up
    planned = how many times it was on a list  entries = newest first
*/
export function repeats(state) {
  // One entry per time it was planned. A missed to-do that rolls over to the
  // next day is still the same one, so it only counts once (the last result wins).
  const entries = new Map();
  for (const key of Object.keys(state.days).sort()) {
    const rec = state.days[key];
    if (!rec.finished || rec.skipped) continue;
    for (const r of rec.results) {
      const id = r.type === 'todo' ? r.itemId : `${r.itemId}@${key}`;
      entries.set(id, { key, title: r.title, status: r.status, amount: amountOf(r.title) });
    }
  }
  // Things you did beyond the plan count as well
  for (const x of state.extras ?? []) {
    entries.set(`extra:${x.id}`, { key: x.date, title: x.text, status: 'done', amount: amountOf(x.text), extra: true });
  }

  // Same main words → same group
  const groups = new Map();
  for (const e of entries.values()) {
    const words = mainWords(e.title);
    if (!words.length) continue; // only numbers or emoji: nothing to compare
    const id = words.join(' ');
    if (!groups.has(id)) groups.set(id, { id, words, entries: [] });
    groups.get(id).entries.push(e);
  }

  // Longer versions join the shorter one they contain, if that one is used
  // at least twice and at least as often. The closest match wins.
  const all = [...groups.values()];
  const size = new Map(all.map(g => [g.id, g.entries.length]));
  const parents = all.filter(g => size.get(g.id) >= 2); // few, even after years of one-off to-dos
  for (const g of [...all].sort((a, b) => b.words.length - a.words.length)) {
    const parent = parents
      .filter(p => p.words.length < g.words.length && size.get(p.id) >= size.get(g.id) && isWithin(p.words, g.words))
      .sort((a, b) => b.words.length - a.words.length || size.get(b.id) - size.get(a.id))[0];
    if (!parent) continue;
    parent.entries.push(...g.entries);
    groups.delete(g.id);
  }

  return [...groups.values()].filter(g => g.entries.length > 1).map(g => {
    const list = g.entries.sort((a, b) => (a.key < b.key ? 1 : -1));
    const did = list.filter(e => e.status === 'done');
    // Call it what you write most often; newest wording on a tie. The amount is
    // only left out when it changes ("Drink 2 liters" every day keeps its 2).
    const sameAmount = list.every(e => e.amount === list[0].amount);
    const names = new Map();
    for (const e of list) { const n = sameAmount ? capital(e.title.trim()) : nameOf(e.title); names.set(n, (names.get(n) ?? 0) + 1); }
    const name = [...names].sort((a, b) => b[1] - a[1])[0][0];
    return { id: g.id, name, done: did.length, planned: list.length, total: did.reduce((n, e) => n + e.amount, 0), entries: list };
  }).sort((a, b) => b.done - a.done || b.planned - a.planned || (a.entries[0].key < b.entries[0].key ? 1 : -1));
}
