// History: streak stats, a GitHub-style heatmap, and a calendar you can tap.
import * as store from '../store.js';
import { todayKey, addDays, fromKey, mondayIndex, monthGrid, formatMonth, formatLong, DAY_LETTER, WEEK_ORDER } from '../dates.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { ringSVG } from '../ui/ring.js';
import { ratingPickerHTML, ratingInfo } from '../ui/rating.js';
import { resultsListHTML } from './results.js';
import { openReview } from './review.js';
import { openNoteFor } from './notes.js';

// Screen state that only matters while you're on this tab
let selected = null;
let month = null; // { year, month }

const WEEKS = 53;

function statsHTML() {
  const { current, best } = store.streaks();
  const rate = store.completionRate(30);
  return html`
    <div class="stats">
      <div class="card stat"><p class="num">${current}<small>${current === 1 ? 'day' : 'days'}</small></p><p class="lbl">Current streak</p></div>
      <div class="card stat"><p class="num">${best}<small>${best === 1 ? 'day' : 'days'}</small></p><p class="lbl">Best streak</p></div>
      <div class="card stat"><p class="num">${rate == null ? '–' : Math.round(rate * 100)}<small>${rate == null ? '' : '%'}</small></p><p class="lbl">Done, last 30 days</p></div>
    </div>`;
}

function heatmapHTML() {
  const today = todayKey();
  // Start on the Monday 52 weeks ago, so each column is one week
  const start = addDays(today, -(WEEKS - 1) * 7 - mondayIndex(today));
  const cells = [];
  const months = [];
  let lastMonth = -1;
  for (let key = start, i = 0; key <= today; key = addDays(key, 1), i++) {
    const col = Math.floor(i / 7);
    const d = fromKey(key);
    if (d.getMonth() !== lastMonth && mondayIndex(key) === 0 && d.getDate() <= 7) {
      months.push({ col, label: d.toLocaleDateString(undefined, { month: 'short' }) });
      lastMonth = d.getMonth();
    }
    const s = store.dayStats(key);
    const label = s.finished && !s.skipped ? `${formatLong(key)}: ${s.done} of ${s.total} done` : `${formatLong(key)}: no record`;
    cells.push(html`<button type="button" class="hc l${store.dayLevel(key)} ${key === selected ? 'sel' : ''}"
      data-action="select" data-key="${key}" title="${label}" aria-label="${label}"></button>`);
  }
  return html`
    <section class="card heat-card">
      <div class="heat-wrap">
        <div class="heat-days" aria-hidden="true"><span></span><span>M</span><span></span><span>W</span><span></span><span>F</span><span></span><span></span></div>
        <div class="heat-scroll">
          <div class="heat-months" aria-hidden="true">${months.map(m => html`<span style="grid-column:${m.col + 1}">${m.label}</span>`)}</div>
          <div class="heat">${cells}</div>
        </div>
      </div>
      <div class="legend" aria-hidden="true">
        <span>Less</span><i class="hc l0"></i><i class="hc l1"></i><i class="hc l2"></i><i class="hc l3"></i><i class="hc l4"></i><span>More</span>
      </div>
    </section>`;
}

function calendarHTML() {
  const today = todayKey();
  const cells = monthGrid(month.year, month.month);
  return html`
    <section class="card cal">
      <div class="cal-head">
        <h3>${formatMonth(month.year, month.month)}</h3>
        <div class="nav">
          <button type="button" data-action="month" data-dir="-1" aria-label="Previous month">${icon.left}</button>
          <button type="button" data-action="month" data-dir="1" aria-label="Next month">${icon.right}</button>
        </div>
      </div>
      <div class="cal-grid">
        ${WEEK_ORDER.map(d => html`<span class="cal-dow" aria-hidden="true">${DAY_LETTER[d]}</span>`)}
        ${cells.map(key => {
          if (!key) return html`<span></span>`;
          const open = key < today && !store.getDay(key)?.finished && store.planFor(key).length > 0 && key >= store.getSettings().startedOn;
          const cls = [
            `l${store.dayLevel(key)}`,
            key === today && 'today',
            key > today && 'future',
            key === selected && 'sel',
            open && 'open',
            store.getNote(key) && 'has-note',
          ].filter(Boolean).join(' ');
          return html`<button type="button" class="cal-day ${cls}" data-action="select" data-key="${key}"
            aria-label="${formatLong(key)}" aria-pressed="${key === selected}">${fromKey(key).getDate()}</button>`;
        })}
      </div>
    </section>`;
}

function detailHTML() {
  const key = selected;
  const today = todayKey();
  const rec = store.getDay(key);
  const s = store.dayStats(key);
  const p = s.total ? s.done / s.total : 0;
  const title = html`<h3>${formatLong(key)}</h3>`;

  if (rec?.finished && !rec.skipped) {
    return html`
      <section class="card detail">
        <div class="detail-head">
          <div class="ring-wrap">${ringSVG(p, 52, 6)}</div>
          <div class="text">${title}<p class="small">${s.done} of ${s.total} done${s.total ? ` · ${Math.round(p * 100)}%` : ''}. Tap a circle to change it.</p></div>
        </div>
        ${rec.results.length ? resultsListHTML(rec.results, { editable: true, carried: rec.carried ?? [] }) : ''}
        ${extrasHTML(key)}
      </section>`;
  }

  const items = store.planFor(key);
  const locked = store.isPlanned(key);
  let note;
  let action = '';
  if (rec?.skipped) {
    note = "This day was skipped without a review.";
    action = html`<button type="button" class="btn secondary" data-action="review" data-key="${key}">Review it now</button>`;
  } else if (key === today) {
    note = locked ? `In progress: ${s.total} planned. Results come in when you finish the day.` : 'Not planned yet.';
    action = html`<a class="btn secondary" href="#today">Go to Today</a>`;
  } else if (key > today) {
    note = items.length ? `${items.length} ${locked ? 'planned (locked)' : 'so far, still being planned'}.` : 'Nothing planned yet.';
  } else if (items.length && key >= store.getSettings().startedOn) {
    note = 'This day was never finished.';
    action = html`<button type="button" class="btn secondary" data-action="review" data-key="${key}">Review it now</button>`;
  } else {
    note = 'Nothing recorded for this day.';
  }

  return html`
    <section class="card detail">
      <div class="detail-head"><div class="text">${title}<p class="small">${note}</p></div></div>
      ${action ? html`<div class="detail-actions">${action}</div>` : ''}
      ${items.length && !rec?.skipped ? html`
        <ul class="list">${items.map(i => html`
          <li class="row">
            <span class="lead-ic ${i.type}">${i.type === 'habit' ? icon.repeat : icon.todo}</span>
            <div class="row-main static"><span class="row-title">${i.title}</span><span class="row-meta">${i.type === 'habit' ? 'Repeating to-do' : 'To-do'}</span></div>
          </li>`)}</ul>` : ''}
      ${extrasHTML(key)}
    </section>`;
}

// Rating + note, under every day up to today
function extrasHTML(key) {
  if (key > todayKey()) return '';
  const note = store.getNote(key);
  const rating = store.getRating(key);
  const extras = store.extrasOn(key);
  const info = rating && ratingInfo(rating);
  return html`
    ${extras.length ? html`
      <div class="detail-extra">
        <p class="extra-label">Extra</p>
        <ul class="extra-list">${extras.map(x => html`<li>${x.text}</li>`)}</ul>
      </div>` : ''}
    <div class="detail-extra">
      <p class="extra-label">How was the day? ${info ? html`<b style="color:${info.color}">${info.label}</b>` : ''}</p>
      ${ratingPickerHTML(rating, 'action')}
    </div>
    <div class="detail-extra">
      <p class="extra-label">Note</p>
      ${note ? html`<p class="note-view">${note}</p>` : html`<p class="small">No note for this day.</p>`}
      <button type="button" class="link-btn" data-action="note" data-key="${key}">${note ? 'Edit note' : 'Write a note'}</button>
    </div>`;
}

// A bar per day of the calendar's month, as tall as that day's rating
function ratingsChartHTML() {
  const days = monthGrid(month.year, month.month).filter(Boolean);
  const rated = days.map(store.getRating).filter(Boolean);
  const avg = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
  const avgInfo = avg && ratingInfo(Math.round(avg));
  return html`
    <h2 class="section-label">Day ratings <small>${formatMonth(month.year, month.month)}</small></h2>
    <section class="card pad">
      <div class="r-summary">
        ${avg ? html`<p class="big">${avg.toFixed(1)} <small>average</small></p>
          <p class="small">${rated.length} day${rated.length === 1 ? '' : 's'} rated · mostly <b style="color:${avgInfo.color}">${avgInfo.label.toLowerCase()}</b></p>`
        : html`<p class="small">No ratings this month yet. Rate a day when you finish it, or tap a day above.</p>`}
      </div>
      <div class="r-chart">
        <div class="r-axis" aria-hidden="true"><span>5</span><span>4</span><span>3</span><span>2</span><span>1</span></div>
        <div>
          <div class="r-bars">
            ${days.map(key => {
              const r = store.getRating(key);
              const info = r && ratingInfo(r);
              return html`<button type="button" class="rbar ${r ? '' : 'none'} ${key === selected ? 'sel' : ''}"
                style="${r ? `--h:${r * 20}%;--c:${info.color}` : ''}" data-action="select" data-key="${key}"
                aria-label="${formatLong(key)}: ${info ? info.label : 'not rated'}" title="${formatLong(key)}: ${info ? `${r} · ${info.label}` : 'not rated'}"></button>`;
            })}
          </div>
          <div class="r-days" aria-hidden="true">${days.map((k, i) => html`<span>${i % 7 === 0 ? i + 1 : ''}</span>`)}</div>
        </div>
      </div>
    </section>`;
}

// The reasons you gave when swiping left, most common first
function reasonsHTML() {
  const top = store.topReasons(30);
  if (!top.length) return '';
  const max = top[0].count;
  return html`
    <h2 class="section-label">What got in the way <small>last 30 days</small></h2>
    <section class="card pad reasons">
      ${top.map(r => html`
        <div class="reason-row">
          <span class="reason-label">${r.reason}</span>
          <span class="reason-bar"><i style="width:${Math.round((r.count / max) * 100)}%"></i></span>
          <span class="reason-count">${r.count}</span>
        </div>`)}
    </section>`;
}

let scrollHeatToEnd = true;

export default {
  title: 'History',

  render(el) {
    if (!selected) selected = todayKey();
    if (!month) { const d = fromKey(selected); month = { year: d.getFullYear(), month: d.getMonth() }; }
    const prevScroll = el.querySelector('.heat-scroll')?.scrollLeft;

    el.innerHTML = html`
      <header class="top"><div><p class="eyebrow">Your consistency</p><h1>History</h1></div></header>
      ${statsHTML()}
      <a href="#week" class="card week-link">
        <span class="lead-ic habit">${icon.chart}</span>
        <span class="text"><strong>Weekly review</strong><span>Your week at a glance, and the patterns behind it</span></span>
        ${icon.right}
      </a>
      <h2 class="section-label">Last 12 months</h2>
      ${heatmapHTML()}
      <h2 class="section-label">Calendar</h2>
      ${calendarHTML()}
      <div style="height:12px"></div>
      ${detailHTML()}
      ${ratingsChartHTML()}
      ${reasonsHTML()}`;

    // Show the most recent weeks first (the right end of the heatmap)
    const heat = el.querySelector('.heat-scroll');
    heat.scrollLeft = scrollHeatToEnd || prevScroll == null ? heat.scrollWidth : prevScroll;
    scrollHeatToEnd = false;
  },

  // Next time you come to this tab, start from today again
  leave() { selected = null; month = null; scrollHeatToEnd = true; },

  actions: {
    select(btn) {
      selected = btn.dataset.key;
      const d = fromKey(selected);
      month = { year: d.getFullYear(), month: d.getMonth() };
      this.rerender();
      document.querySelector('.detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    month(btn) {
      const d = new Date(month.year, month.month + Number(btn.dataset.dir), 1);
      month = { year: d.getFullYear(), month: d.getMonth() };
      this.rerender();
    },
    flip(btn) {
      const r = store.getDay(selected)?.results.find(r => r.itemId === btn.dataset.id);
      if (r) store.setResult(selected, r.itemId, r.status === 'done' ? 'missed' : 'done');
    },
    review(btn) {
      const key = btn.dataset.key;
      if (store.getDay(key)?.skipped) {
        // Reviewing a skipped day reopens it first; closing the deck without
        // finishing puts it back exactly as it was
        const backup = store.exportJSON();
        store.reopenDay(key);
        openReview(key, { onCancel: () => store.importJSON(backup) });
      } else {
        openReview(key);
      }
    },
    rate(btn) { store.setRating(selected, Number(btn.dataset.rate)); },
    note(btn) { openNoteFor(btn.dataset.key); },
  },
};
