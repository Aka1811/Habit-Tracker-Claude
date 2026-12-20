/*
  Insights: patterns in your history, for the weekly review.

  Every function here only READS a state object and returns numbers. No saving,
  no screen. That keeps them easy to test (tests/ feeds them made-up histories)
  and easy to move to a server later.

  Only finished, non-skipped days count: an unfinished day has no results yet,
  and a skipped day was never reviewed.
*/
import { addDays, mondayIndex, weekday } from './dates.js';

const reviewed = rec => rec?.finished && !rec.skipped;
const avg = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

export const weekStart = key => addDays(key, -mondayIndex(key));
export const weekKeys = start => Array.from({ length: 7 }, (_, i) => addDays(start, i));

/*
  Which week the Today card offers to review:
    Sunday → this week (it's ending)   Monday → last week   other days → none
*/
export function weekToReview(today) {
  const wd = weekday(today);
  if (wd === 0) return weekStart(today);
  if (wd === 1) return addDays(weekStart(today), -7);
  return null;
}

// 'perfect' | 'partial' | 'none' (reviewed, nothing done) | 'rest' | 'skipped' | 'open' | 'future'
function dayStatus(state, key, today) {
  if (key > today) return 'future';
  const rec = state.days[key];
  if (rec?.finished) {
    if (rec.skipped) return 'skipped';
    if (!rec.results.length) return 'rest';
    const done = rec.results.filter(r => r.status === 'done').length;
    return done === rec.results.length ? 'perfect' : done ? 'partial' : 'none';
  }
  return 'open';
}

function totals(state, keys) {
  let done = 0, total = 0;
  const ratings = [];
  for (const k of keys) {
    const rec = state.days[k];
    if (!reviewed(rec)) continue;
    done += rec.results.filter(r => r.status === 'done').length;
    total += rec.results.length;
    if (rec.rating) ratings.push(rec.rating);
  }
  return { done, total, rate: total ? done / total : null, rating: avg(ratings) };
}

export function weekSummary(state, start, today) {
  const keys = weekKeys(start);
  const days = keys.map(key => {
    const rec = state.days[key];
    const ok = reviewed(rec);
    return {
      key,
      status: dayStatus(state, key, today),
      done: ok ? rec.results.filter(r => r.status === 'done').length : 0,
      total: ok ? rec.results.length : 0,
      rating: ok ? rec.rating ?? null : null,
    };
  });

  const now = totals(state, keys);
  const prev = totals(state, weekKeys(addDays(start, -7)));

  // Longest run of perfect days inside the week (rest days don't break it)
  let bestRun = 0, run = 0;
  for (const d of days) {
    if (d.status === 'perfect') bestRun = Math.max(bestRun, ++run);
    else if (d.status !== 'rest' && d.status !== 'future') run = 0;
  }

  // Best day: highest rating, then most done
  const scored = days.filter(d => d.total || d.rating);
  const bestDay = scored.length
    ? scored.reduce((b, d) => {
      const s = (d.rating ?? 0) * 10 + (d.total ? d.done / d.total : 0);
      const bs = (b.rating ?? 0) * 10 + (b.total ? b.done / b.total : 0);
      return s > bs ? d : b;
    })
    : null;

  // Per habit: done / due this week
  const habits = new Map();
  for (const k of keys) {
    const rec = state.days[k];
    if (!reviewed(rec)) continue;
    for (const r of rec.results) {
      if (r.type !== 'habit') continue;
      const h = habits.get(r.itemId) ?? { id: r.itemId, title: r.title, done: 0, due: 0 };
      h.due++;
      if (r.status === 'done') h.done++;
      h.title = r.title; // newest name wins
      habits.set(r.itemId, h);
    }
  }

  // The longest note of the week, as a little memory
  const noteKey = keys
    .filter(k => state.notes?.[k]?.trim())
    .sort((a, b) => state.notes[b].trim().length - state.notes[a].trim().length)[0];

  return {
    start,
    end: keys[6],
    days,
    finished: days.filter(d => ['perfect', 'partial', 'none', 'rest'].includes(d.status)).length,
    ...now,
    prevRate: prev.rate,
    prevRating: prev.rating,
    bestRun,
    bestDay: bestDay && (bestDay.rating || bestDay.done) ? bestDay : null,
    habits: [...habits.values()].sort((a, b) => b.done / b.due - a.done / a.due || b.due - a.due),
    note: noteKey ? { key: noteKey, text: state.notes[noteKey].trim() } : null,
  };
}

/*
  "You rate your days 1.2 points higher when you work out."
  For each habit: the average rating of days you did it vs. days you missed it.
  Needs at least `min` rated days on each side, otherwise it's just noise.
*/
export function ratingLift(state, today, { days = 90, min = 3, threshold = 0.4 } = {}) {
  const byHabit = new Map();
  for (let i = 0; i < days; i++) {
    const rec = state.days[addDays(today, -i)];
    if (!reviewed(rec) || !rec.rating) continue;
    for (const r of rec.results) {
      if (r.type !== 'habit') continue;
      const h = byHabit.get(r.itemId) ?? { id: r.itemId, title: r.title, with: [], without: [] };
      (r.status === 'done' ? h.with : h.without).push(rec.rating);
      byHabit.set(r.itemId, h);
    }
  }
  return [...byHabit.values()]
    .filter(h => h.with.length >= min && h.without.length >= min)
    .map(h => {
      const withAvg = avg(h.with);
      const withoutAvg = avg(h.without);
      return { id: h.id, title: h.title, withAvg, withoutAvg, diff: withAvg - withoutAvg, n: h.with.length + h.without.length };
    })
    .filter(h => h.diff >= threshold)
    .sort((a, b) => b.diff - a.diff);
}

const DAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

/*
  "Most missed: Reading, usually 'too tired', on weekdays."
  The habit you missed most (at least twice) in the last `days` days, its most
  common reason (if one came up at least twice) and when the misses happen.
*/
export function missedPattern(state, today, { days = 30 } = {}) {
  const byHabit = new Map();
  for (let i = 0; i < days; i++) {
    const key = addDays(today, -i);
    const rec = state.days[key];
    if (!reviewed(rec)) continue;
    for (const r of rec.results) {
      if (r.type !== 'habit') continue;
      const h = byHabit.get(r.itemId) ?? { id: r.itemId, title: r.title, due: 0, missed: [], dueDays: new Set() };
      h.due++;
      h.dueDays.add(weekday(key));
      if (r.status === 'missed') h.missed.push({ key, reason: r.reason?.trim() ?? '' });
      byHabit.set(r.itemId, h);
    }
  }
  const worst = [...byHabit.values()]
    .filter(h => h.missed.length >= 2)
    .sort((a, b) => b.missed.length - a.missed.length || b.missed.length / b.due - a.missed.length / a.due)[0];
  if (!worst) return null;

  // Most common reason, case-insensitive
  const counts = new Map();
  for (const m of worst.missed) {
    if (!m.reason) continue;
    const k = m.reason.toLowerCase();
    counts.set(k, { reason: m.reason, n: (counts.get(k)?.n ?? 0) + 1 });
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n)[0];

  // When: one weekday stands out, or weekdays vs weekends
  const wds = worst.missed.map(m => weekday(m.key));
  const perDay = Array(7).fill(0);
  wds.forEach(d => perDay[d]++);
  const peak = perDay.indexOf(Math.max(...perDay));
  const weekendMisses = wds.filter(d => d === 0 || d === 6).length;
  const dueWeekends = worst.dueDays.has(0) || worst.dueDays.has(6);
  const dueWeekdays = [1, 2, 3, 4, 5].some(d => worst.dueDays.has(d));
  let when = '';
  if (perDay[peak] >= 2 && perDay[peak] / wds.length >= 0.5 && worst.dueDays.size > 1) when = `on ${DAY_PLURAL[peak]}`;
  else if (dueWeekends && dueWeekdays && weekendMisses === 0 && wds.length >= 3) when = 'on weekdays';
  else if (dueWeekends && dueWeekdays && weekendMisses / wds.length >= 0.75) when = 'on weekends';

  return {
    id: worst.id,
    title: worst.title,
    missed: worst.missed.length,
    due: worst.due,
    reason: top && top.n >= 2 ? top.reason : '',
    when,
  };
}
