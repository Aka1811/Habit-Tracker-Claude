/*
  Habits: your habits, found in what you actually do.

  Every time you finish a day, to-dos that
  keep coming back ("1 block of code", "2 blocks of code") are added up under
  one name; see js/counts.js for how the matching works. Tap one to see every
  time you did it.

  Any of them can be made to repeat, so it adds itself to your list on the days
  you pick (type 'habit' in the data).
  On top, a graph of how much you do each day (doneChart.js).
  The tab has a second part, Extra (#extra), and a button to Settings.
*/
import * as store from '../store.js';
import { todayKey, addDays, scheduleText, relativeDay, formatShort } from '../dates.js';
import { repeats, mainWords } from '../counts.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { enableReorder } from '../ui/reorder.js';
import { openSheet } from '../ui/sheet.js';
import { doneChartHTML, mountDoneChart, setRange } from './doneChart.js';
import { openEditor } from './editor.js';

// The shared top of the tab: title, settings button and the Counts | Extra switch
export function habitsTop(active, eyebrow) {
  return html`
    <header class="top">
      <div><p class="eyebrow">${eyebrow}</p><h1>Habits</h1></div>
      <a href="#settings" class="icon-btn" aria-label="Settings and backup">${icon.sliders}</a>
    </header>
    <nav class="segmented journal-seg" aria-label="Habits sections">
      <a href="#habits" aria-current="${active === 'habits' ? 'page' : 'false'}">Counts</a>
      <a href="#extra" aria-current="${active === 'extra' ? 'page' : 'false'}">Extra</a>
    </nav>`;
}

const PAGE = 15;
let showAll = false;

const dayName = key => (['Today', 'Yesterday'].includes(relativeDay(key)) ? relativeDay(key).toLowerCase() : formatShort(key));
const tidy = n => (Number.isInteger(n) ? n : n.toFixed(1));

function countMeta(g) {
  const last = g.entries.find(e => e.status === 'done');
  const parts = [last ? `Last ${dayName(last.key)}` : 'Not done yet'];
  if (g.total !== g.done) parts.push(`${tidy(g.total)} in total`);
  if (g.done < g.planned) parts.push(`planned ${g.planned} times`);
  return parts.join(' · ');
}

function countRow(g, max) {
  return html`
    <li class="row count-row">
      <button type="button" class="row-main" data-action="open" data-id="${g.id}">
        <span class="row-title">${g.name}</span>
        <span class="count-bar" aria-hidden="true" style="--w:${max ? Math.round((g.done / max) * 100) : 0}%"></span>
        <span class="row-meta">${countMeta(g)}</span>
      </button>
      <span class="count-num" aria-label="done ${g.done} times">${g.done}<small>×</small></span>
    </li>`;
}

function habitRow(h) {
  const streak = store.habitStreak(h);
  return html`
    <li class="row" data-id="${h.id}">
      <span class="lead-ic habit">${icon.repeat}</span>
      <button type="button" class="row-main" data-action="edit">
        <span class="row-title">${h.title}</span>
        <span class="row-meta">${scheduleText(h.days)}${streak ? ` · ${streak} in a row` : ''}</span>
      </button>
      <button type="button" class="handle" aria-label="Reorder ${h.title}. Use the up and down arrow keys.">${icon.grip}</button>
    </li>`;
}

// The repeating to-do that belongs to a count, if there is one
const repeatingFor = g => store.habits().find(h => mainWords(h.title).join(' ') === g.id);

function openCount(g) {
  const repeating = repeatingFor(g);
  const week = addDays(todayKey(), -6);
  const month = addDays(todayKey(), -29);
  const doneSince = from => g.entries.filter(e => e.status === 'done' && e.key >= from).length;
  openSheet({
    label: g.name,
    render: () => String(html`
      <div class="sheet-head">
        <span></span>
        <h2>${g.name}</h2>
        <button type="button" class="link-btn strong" data-x="close">Done</button>
      </div>
      <div class="stats count-stats">
        <div class="card stat"><p class="num">${doneSince(week)}</p><p class="lbl">Last 7 days</p></div>
        <div class="card stat"><p class="num">${doneSince(month)}</p><p class="lbl">Last 30 days</p></div>
        <div class="card stat"><p class="num">${g.done}</p><p class="lbl">All time</p></div>
      </div>
      <button type="button" class="btn secondary block count-repeat" data-x="repeat">${icon.repeat} ${repeating ? `Repeats: ${scheduleText(repeating.days).toLowerCase()}` : 'Make it repeat by itself'}</button>
      <ul class="list">
        ${g.entries.slice(0, 60).map(e => html`
          <li class="row result ${e.status}">
            <span class="status-ic"><i>${e.status === 'done' ? icon.check : icon.x}</i></span>
            <div class="row-main static"><span class="row-title">${e.title}</span><span class="row-meta">${formatShort(e.key)}${e.extra ? ' · extra' : ''}</span></div>
          </li>`)}
      </ul>
      ${g.entries.length > 60 ? html`<p class="footnote">The newest 60 of ${g.entries.length}</p>` : ''}`),
    onMount(sheet, close) {
      sheet.querySelector('[data-x="close"]').addEventListener('click', close);
      sheet.querySelector('[data-x="repeat"]').addEventListener('click', () => {
        close();
        setTimeout(() => openEditor(repeating ? { item: repeating } : { type: 'habit', title: g.entries[0].title }), 400);
      });
    },
  });
}

export default {
  title: 'Habits',

  render(el) {
    const all = repeats(store.getState());
    const list = showAll ? all : all.slice(0, PAGE);
    const max = all[0]?.done ?? 0;
    const repeating = store.habits();
    el.innerHTML = html`
      ${habitsTop('habits', all.length ? `${all.length} thing${all.length === 1 ? '' : 's'} you keep doing` : 'Counted for you')}
      ${doneChartHTML()}
      ${all.length ? html`
        <h2 class="section-label">What you repeat</h2>
        <p class="lead" style="margin-top:0">Similar to-dos count together. Tap one to see every time.</p>
        <ul class="list">${list.map(g => countRow(g, max))}</ul>
        ${all.length > list.length ? html`
          <div class="stack-btns"><button type="button" class="btn secondary" data-action="more">Show ${all.length - list.length} more</button></div>` : ''}` : html`
        <section class="card empty">
          ${icon.art}
          <h2>Nothing repeats yet</h2>
          <p>Just write your to-dos like you always do. When the same thing comes up in two finished days, like “1 block of code”, its count shows up here.</p>
        </section>`}

      <h2 class="section-label">Repeating to-dos ${repeating.length ? html`<small>${repeating.length}</small>` : ''}</h2>
      ${repeating.length ? html`<ul class="list" data-list>${repeating.map(habitRow)}</ul>` : ''}
      <p class="note">${repeating.length ? '' : 'Tired of typing the same to-do? Let it add itself to your list on the days you pick. '}<button type="button" class="link-btn" data-action="new">${repeating.length ? 'Add another' : 'Set one up'}</button></p>`;

    mountDoneChart(el);
    const ul = el.querySelector('[data-list]');
    if (ul) enableReorder(ul, ids => store.reorder(ids));
  },

  leave() { showAll = false; },

  actions: {
    open(btn) {
      const g = repeats(store.getState()).find(g => g.id === btn.dataset.id);
      if (g) openCount(g);
    },
    range(btn) { setRange(Number(btn.dataset.n)); this.rerender(); },
    more() { showAll = true; this.rerender(); },
    new() { openEditor({ type: 'habit' }); },
    edit(btn) {
      const item = store.getItem(btn.closest('[data-id]').dataset.id);
      if (item) openEditor({ item });
    },
  },
};
