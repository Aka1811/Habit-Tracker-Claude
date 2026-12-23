/*
  Short lines about what you really did:
    affirmations()  "You got 14 things done this week. Great job, keep going!"
    honestLines()   "You skipped “Gym” 3 times in the last 7 days. Look into it."

  They take turns with your quotes on Today, and an affirmation
  shows after Finish day. They must always be true.
  Like insights.js, this only reads the data it's given and changes nothing.
*/
import { addDays, mondayIndex } from './dates.js';
import { weekStart, weekKeys } from './insights.js';
import { repeats, mainWords } from './counts.js';

const CHEERS = ['Great job, keep going!', 'Nice work, keep it up!', 'It all adds up. Keep going!', 'You should be proud of that.'];
const things = n => `${n} thing${n === 1 ? '' : 's'}`;

const reviewed = rec => rec?.finished && !rec.skipped;
const planDone = rec => (reviewed(rec) ? rec.results.filter(r => r.status === 'done').length : 0);

// [{ id, text }], the most important one first. `streak` = finished days in a row.
export function affirmations(state, today, streak = 0) {
  const extras = state.extras ?? [];
  const extrasIn = keys => extras.filter(x => keys.includes(x.date)).length;
  const doneIn = keys => keys.reduce((n, k) => n + planDone(state.days[k]), 0) + extrasIn(keys);

  const monday = weekStart(today);
  const week = weekKeys(monday);
  const lastWeek = weekKeys(addDays(monday, -7));
  const now = doneIn(week);
  const before = doneIn(lastWeek);
  const out = [];
  const say = (id, text) => out.push({ id: `aff:${id}`, text });

  if (now >= 3) say('week', `You got ${now} things done this week. ${CHEERS[now % CHEERS.length]}`);
  else if (before >= 3) say('last-week', `You got ${before} things done last week. ${CHEERS[before % CHEERS.length]}`);

  // Ahead of last week, compared with the same weekdays
  const beforeByNow = doneIn(lastWeek.slice(0, mondayIndex(today) + 1));
  if (before && now >= 3 && now > beforeByNow) say('ahead', `You’re ${things(now - beforeByNow)} ahead of last week at this point.`);

  if (streak >= 2) say('streak', `${streak} days finished in a row. Keep it going!`);

  const yesterday = state.days[addDays(today, -1)];
  if (reviewed(yesterday) && yesterday.results.length > 1 && planDone(yesterday) === yesterday.results.length) {
    say('perfect', 'You did everything on your list yesterday. That’s how it’s done!');
  }

  // What you did most in the last 7 days
  const recent = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const top = repeats({
    days: Object.fromEntries(recent.filter(k => state.days[k]).map(k => [k, state.days[k]])),
    extras: extras.filter(x => recent.includes(x.date)),
  })[0];
  if (top?.done >= 3) say('repeat', `${top.name}: done ${top.done} times in the last 7 days. That’s a real habit now.`);

  const extra = extrasIn(week);
  if (extra) say('extra', `You did ${things(extra)} this week that ${extra === 1 ? 'wasn’t' : 'weren’t'} even on your list.`);

  const all = Object.values(state.days).reduce((n, rec) => n + planDone(rec), 0) + extras.length;
  if (all >= 25) say('all', `${all} things done since you started. Look how far you’ve come.`);

  return out;
}

/*
  The honest ones: "You skipped “Gym” 3 times in the last 7 days. Look into it."
  Same shape, with honest: true. A thing you've done since you last skipped it
  isn't brought up any more.
*/
export function honestLines(state, today) {
  const recent = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)); // oldest first
  const out = [];
  const say = (id, text) => out.push({ id: `aff:${id}`, text, honest: true });

  // Skipped at least twice, however it was worded. Every day it was missed
  // counts, also when the to-do moved along to the next day.
  const groups = new Map();
  for (const key of recent) {
    if (!reviewed(state.days[key])) continue;
    for (const r of state.days[key].results) {
      const id = mainWords(r.title).join(' ') || r.title;
      const g = groups.get(id) ?? { missed: 0, reasons: [] };
      g.title = r.title.trim(); // newest wording
      g.lastDone = r.status === 'done';
      if (r.status === 'missed') {
        g.missed++;
        if (r.reason?.trim()) g.reasons.push(r.reason.trim());
      }
      groups.set(id, g);
    }
  }
  [...groups.values()]
    .filter(g => g.missed >= 2 && !g.lastDone)
    .sort((a, b) => b.missed - a.missed)
    .slice(0, 2) // the two biggest are enough
    .forEach((g, i) => {
      const same = why => g.reasons.filter(r => r.toLowerCase() === why.toLowerCase()).length;
      const why = [...g.reasons].sort((a, b) => same(b) - same(a))[0];
      const usual = why && same(why) >= 2 ? ` Usual reason: “${why}”.` : '';
      say(`skipped-${i}`, `You skipped “${g.title}” ${g.missed} times in the last 7 days.${usual} Look into it.`);
    });

  const skippedDays = recent.filter(k => state.days[k]?.skipped).length;
  if (skippedDays >= 2) say('days', `You skipped ${skippedDays} whole days in the last 7 days. Even a small list counts.`);

  // Behind last week, over days that are really over
  const days = mondayIndex(today) + (reviewed(state.days[today]) ? 1 : 0);
  const monday = weekStart(today);
  const extras = state.extras ?? [];
  const doneIn = keys => keys.reduce((n, k) => n + planDone(state.days[k]), 0) + extras.filter(x => keys.includes(x.date)).length;
  const behind = doneIn(weekKeys(addDays(monday, -7)).slice(0, days)) - doneIn(weekKeys(monday).slice(0, days));
  if (behind >= 3) say('behind', `You’re ${behind} things behind last week at this point. There’s still time to catch up.`);

  return out;
}
