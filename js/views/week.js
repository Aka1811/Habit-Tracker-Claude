/*
  Weekly review: one week at a glance, plus the patterns behind it.
  Opened from History ("Your week") or from the card on Today on Sundays and
  Mondays. The numbers come from js/insights.js; this file only draws them.
*/
import * as store from '../store.js';
import { todayKey, addDays, fromKey, DAY_LETTER, weekday } from '../dates.js';
import { weekStart, weekToReview, weekSummary, ratingLift, missedPattern } from '../insights.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { ringSVG } from '../ui/ring.js';
import { ratingInfo } from '../ui/rating.js';
import { openNoteFor } from './notes.js';

let start = null; // Monday of the week being shown

export function openWeek(weekStartKey) {
  start = weekStartKey;
  location.hash = '#week';
}

const fmt = (key, opts) => fromKey(key).toLocaleDateString(undefined, opts);
const rangeText = (a, b) => {
  const sameMonth = fromKey(a).getMonth() === fromKey(b).getMonth();
  return `${fmt(a, { month: 'short', day: 'numeric' })} – ${fmt(b, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
};
const pct = x => Math.round(x * 100);
const weekdayName = key => fmt(key, { weekday: 'long' });

function weekLabel(s) {
  const thisWeek = weekStart(todayKey());
  if (s === thisWeek) return 'This week';
  if (s === addDays(thisWeek, -7)) return 'Last week';
  return rangeText(s, addDays(s, 6));
}

function deltaHTML(now, before, { unit = '%', scale = 100, digits = 0 } = {}) {
  if (now == null || before == null) return '';
  const d = (now - before) * scale;
  const shown = Math.abs(d).toFixed(digits);
  if (Number(shown) === 0) return html`<span class="delta same">Same as the week before</span>`;
  return html`<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${shown}${unit} vs the week before</span>`;
}

function heroHTML(w) {
  return html`
    <section class="card week-hero">
      <div class="week-ring">
        ${ringSVG(w.rate ?? 0, 92, 9)}
        <div class="week-ring-num"><strong>${w.rate == null ? '–' : pct(w.rate)}</strong>${w.rate == null ? '' : html`<small>%</small>`}</div>
      </div>
      <div class="week-hero-text">
        <p class="big">${w.total ? `${w.done} of ${w.total} done` : 'Nothing reviewed yet'}</p>
        ${deltaHTML(w.rate, w.prevRate)}
        <div class="week-dots" role="list">
          ${w.days.map(d => {
            const r = ratingInfo(d.rating);
            const level = d.total ? (d.done === d.total ? 4 : d.done / d.total >= 0.66 ? 3 : d.done / d.total >= 0.33 ? 2 : d.done ? 1 : 0) : 0;
            return html`
              <div class="wd ${d.status}" role="listitem" aria-label="${weekdayName(d.key)}: ${d.total ? `${d.done} of ${d.total} done` : d.status}${r ? `, ${r.label}` : ''}">
                <span class="wd-dot l${level}">${d.status === 'perfect' ? icon.check : ''}</span>
                <span class="wd-letter">${DAY_LETTER[weekday(d.key)]}</span>
                <span class="wd-rate" style="${r ? `background:${r.color}` : ''}"></span>
              </div>`;
          })}
        </div>
      </div>
    </section>`;
}

function statsHTML(w) {
  const r = w.rating == null ? null : ratingInfo(Math.round(w.rating));
  return html`
    <div class="stats">
      <div class="card stat"><p class="num">${w.finished}<small>/ 7</small></p><p class="lbl">Days finished</p></div>
      <div class="card stat"><p class="num" style="${r ? `color:${r.color}` : ''}">${w.rating == null ? '–' : w.rating.toFixed(1)}</p><p class="lbl">${r ? `Avg mood · ${r.label}` : 'Avg mood'}</p></div>
      <div class="card stat"><p class="num">${w.bestRun}<small>${w.bestRun === 1 ? 'day' : 'days'}</small></p><p class="lbl">Perfect in a row</p></div>
    </div>`;
}

// Sentences about patterns. Each is { emoji, text } built from the numbers.
function insightList(w) {
  const today = todayKey();
  const state = store.getState();
  const out = [];

  const lift = ratingLift(state, today)[0];
  if (lift) {
    out.push({ emoji: '😊', text: html`You rate your days <b>${lift.diff.toFixed(1)} points higher</b> when you do <b>${lift.title}</b>.`, sub: `${lift.withAvg.toFixed(1)} vs ${lift.withoutAvg.toFixed(1)}, last 90 days` });
  }

  const miss = missedPattern(state, today);
  if (miss) {
    const bits = [miss.reason ? html`usually “${miss.reason.toLowerCase()}”` : '', miss.when].filter(Boolean);
    out.push({
      emoji: '🧱',
      text: html`Most missed: <b>${miss.title}</b>${bits.length ? html`, ${bits.map((b, i) => html`${i ? ', ' : ''}${b}`)}` : ''}.`,
      sub: `Missed ${miss.missed} of ${miss.due} times, last 30 days`,
    });
  }

  if (w.bestDay) {
    const r = ratingInfo(w.bestDay.rating);
    const all = w.bestDay.total && w.bestDay.done === w.bestDay.total;
    out.push({
      emoji: '⭐',
      text: html`Best day: <b>${weekdayName(w.bestDay.key)}</b>${all ? ', everything done' : w.bestDay.total ? `, ${w.bestDay.done} of ${w.bestDay.total} done` : ''}${r ? html`, rated <b style="color:${r.color}">${r.label}</b>` : ''}.`,
    });
  }

  if (w.bestRun >= 2) out.push({ emoji: '🔥', text: html`<b>${w.bestRun} perfect days</b> in a row this week.` });

  const top = w.habits.find(h => h.due >= 3 && h.done === h.due);
  if (top) out.push({ emoji: '🏆', text: html`<b>${top.title}</b>: done every time (${top.done} of ${top.due}).` });

  return out;
}

function insightsHTML(w) {
  const list = insightList(w);
  if (!list.length) return '';
  return html`
    <h2 class="section-label">What stood out</h2>
    <div class="insights">
      ${list.map((x, i) => html`
        <section class="card insight" style="--i:${i}">
          <span class="insight-emoji" aria-hidden="true">${x.emoji}</span>
          <div><p>${x.text}</p>${x.sub ? html`<p class="insight-sub">${x.sub}</p>` : ''}</div>
        </section>`)}
    </div>`;
}

function habitsHTML(w) {
  if (!w.habits.length) return '';
  return html`
    <h2 class="section-label">Repeating to-dos this week</h2>
    <section class="card pad week-habits">
      ${w.habits.map(h => html`
        <div class="wh-row">
          <span class="wh-title">${h.title}</span>
          <span class="wh-bar"><i style="width:${pct(h.done / h.due)}%"></i></span>
          <span class="wh-count">${h.done}/${h.due}</span>
        </div>`)}
    </section>`;
}

function noteHTML(w) {
  if (!w.note) return '';
  const text = w.note.text.length > 280 ? `${w.note.text.slice(0, 280)}…` : w.note.text;
  return html`
    <h2 class="section-label">From your journal</h2>
    <button type="button" class="card week-note" data-action="note" data-key="${w.note.key}">
      <span class="week-note-day">${weekdayName(w.note.key)}</span>
      <p>${text}</p>
    </button>`;
}

export default {
  title: 'Weekly review',

  render(el) {
    const today = todayKey();
    const thisWeek = weekStart(today);
    if (!start) start = weekToReview(today) ?? thisWeek;
    if (start > thisWeek) start = thisWeek;
    const w = weekSummary(store.getState(), start, today);
    const empty = !w.total && !w.days.some(d => d.rating) && !w.note;

    el.innerHTML = html`
      <header class="top">
        <div><p class="eyebrow">${rangeText(w.start, w.end)}</p><h1>${weekLabel(start)}</h1></div>
        <div class="week-nav">
          <button type="button" class="icon-btn" data-action="week" data-dir="-1" aria-label="Previous week">${icon.left}</button>
          <button type="button" class="icon-btn" data-action="week" data-dir="1" aria-label="Next week" ${start >= thisWeek ? 'disabled' : ''}>${icon.right}</button>
        </div>
      </header>
      <a href="#history" class="back-link">${icon.left} History</a>
      ${empty ? html`
        <section class="card empty">
          ${icon.chart}
          <h2>Nothing to review yet</h2>
          <p>Finish a few days this week and your review fills itself in: how you did, your mood, and the patterns behind it.</p>
        </section>` : html`
        ${heroHTML(w)}
        ${statsHTML(w)}
        ${insightsHTML(w)}
        ${habitsHTML(w)}
        ${noteHTML(w)}`}`;

    // Opening the review counts as "seen", so the card on Today goes away
    if (start === weekToReview(today) && store.getSettings().weekSeen !== start) store.markWeekSeen(start);
  },

  leave() { start = null; },

  actions: {
    week(btn) {
      const next = addDays(start, 7 * Number(btn.dataset.dir));
      if (next <= weekStart(todayKey())) { start = next; this.rerender(); window.scrollTo({ top: 0 }); }
    },
    note(btn) { openNoteFor(btn.dataset.key); },
  },
};
