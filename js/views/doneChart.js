/*
  The line graph on the Habits tab: how many things you did each day,
  planned and extra together.

  Only finished days get a point. A day you skipped or never finished has no
  number, so the line breaks there instead of pretending it was a zero.
  Slide a finger (or the mouse, or ← →) over it and the text above shows that day.

  The line is an SVG stretched to the card's width; dots and labels are normal
  HTML on top of it, so they never get stretched along.
*/
import * as store from '../store.js';
import { todayKey, addDays, fromKey, formatShort } from '../dates.js';
import { html, raw } from '../ui/dom.js';

const RANGES = [[14, '2 weeks'], [30, 'Month'], [90, '3 months']];
let range = 14;

const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5);

// [{ key, i, done, total }] for each finished day in the range, plus how many days wide it is
function chartData() {
  const today = todayKey();
  const all = Object.keys(store.getState().days)
    .filter(k => k <= today && store.isFinished(k) && !store.getDay(k).skipped).sort();
  if (!all.length) return null;
  // New to the app? Start at your first day instead of showing weeks of nothing (but at least a week wide)
  let start = addDays(today, 1 - range);
  if (all[0] > start) start = all[0] < addDays(today, -6) ? all[0] : addDays(today, -6);
  const points = all.filter(k => k >= start).map(key => {
    const { done: planned, total } = store.dayStats(key);
    const extra = store.extrasOn(key).length;
    return { key, done: planned + extra, planned, extra, total, i: daysBetween(start, key) };
  });
  return { start, span: daysBetween(start, today), points };
}

const plural = n => `${n} thing${n === 1 ? '' : 's'}`;

function summaryHTML(points) {
  if (!points.length) return html`<p class="big">–</p><p class="small">No finished days in this period</p>`;
  const sum = points.reduce((n, p) => n + p.done, 0);
  const avg = sum / points.length;
  return html`
    <p class="big">${Number.isInteger(avg) ? avg : avg.toFixed(1)} <small>a day on average</small></p>
    <p class="small">${plural(sum)} done in ${points.length} day${points.length === 1 ? '' : 's'}</p>`;
}

const dayHTML = p => html`
  <p class="big">${p.done} <small>done</small></p>
  <p class="small">${formatShort(p.key)} · ${p.total ? `${p.planned} of ${p.total} planned` : 'nothing planned'}${p.extra ? ` + ${p.extra} extra` : ''}</p>`;

export function doneChartHTML() {
  const data = chartData();
  if (!data) return '';
  const { start, span, points } = data;
  const step = Math.max(2, Math.ceil(Math.max(0, ...points.map(p => p.done)) / 2));
  const top = step * 2;
  const x = i => (i / span) * 100;
  const y = n => 100 - (n / top) * 100;

  // One path; a new piece starts after every gap
  const line = points.map((p, n) => `${n && points[n - 1].i === p.i - 1 ? 'L' : 'M'}${x(p.i).toFixed(2)} ${y(p.done).toFixed(2)}`).join('');
  const alone = (p, n) => points[n - 1]?.i !== p.i - 1 && points[n + 1]?.i !== p.i + 1;
  const dots = points.filter((p, n) => span <= 31 || alone(p, n));
  const middle = Math.round(span / 2);

  return html`
    <section class="card pad done-chart">
      <div class="dc-head">
        <div class="dc-read" aria-live="polite">${summaryHTML(points)}</div>
      </div>
      <div class="dc-plot" tabindex="0" role="img"
        aria-label="Line graph of things done per day. Use the left and right arrow keys to read each day.">
        ${[top, step, 0].map(n => html`<span class="dc-grid" style="top:${y(n)}%"><i>${n}</i></span>`)}
        <div class="dc-area">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${raw(`<path d="${line}"/>`)}</svg>
          ${dots.map(p => html`<b class="dc-dot" style="left:${x(p.i)}%;top:${y(p.done)}%"></b>`)}
          <span class="dc-cross" hidden><b class="dc-dot on"></b></span>
        </div>
      </div>
      <div class="dc-days" aria-hidden="true"><span>${formatShort(start)}</span><span>${formatShort(addDays(start, middle))}</span><span>Today</span></div>
      <div class="segmented" role="group" aria-label="Period">
        ${RANGES.map(([n, label]) => html`<button type="button" data-action="range" data-n="${n}" aria-pressed="${range === n}">${label}</button>`)}
      </div>
    </section>`;
}

export function setRange(n) { range = n; }

export function mountDoneChart(root) {
  const plot = root.querySelector('.dc-plot');
  const data = plot && chartData();
  if (!data?.points.length) return;
  const { points, span } = data;
  const area = plot.querySelector('.dc-area');
  const read = root.querySelector('.dc-read');
  const cross = plot.querySelector('.dc-cross');
  const top = Number(plot.querySelector('.dc-grid i').textContent);
  let at = null;

  function select(p) {
    if (p === at) return;
    at = p;
    cross.hidden = !p;
    read.innerHTML = p ? dayHTML(p) : summaryHTML(points);
    if (!p) return;
    cross.style.left = `${(p.i / span) * 100}%`;
    cross.firstElementChild.style.top = `${100 - (p.done / top) * 100}%`;
  }
  function fromPointer(e) {
    const r = area.getBoundingClientRect();
    const i = ((e.clientX - r.left) / r.width) * span;
    select(points.reduce((a, b) => (Math.abs(b.i - i) < Math.abs(a.i - i) ? b : a)));
  }
  plot.addEventListener('pointerdown', fromPointer);
  plot.addEventListener('pointermove', fromPointer);
  // The mouse leaving goes back to the average; after a tap the day stays until you tap elsewhere
  plot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') select(null); });
  plot.addEventListener('blur', () => select(null));
  plot.addEventListener('keydown', e => {
    const dir = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const n = at ? points.indexOf(at) + dir : points.length - 1;
    select(points[Math.min(points.length - 1, Math.max(0, n))]);
  });
}
