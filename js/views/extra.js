/*
  Extra: things you did that weren't on your to-do list. Type one and it's
  logged for today; tap it to change the text or the day.
  Extras count in the graph and in the repeat counts, but never in the streak
  or in "3 of 4 done": those are about the plan.
*/
import * as store from '../store.js';
import { todayKey, addDays, relativeDay, formatShort } from '../dates.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { habitsTop } from './habits.js';

const PAGE = 40;
let shown = PAGE;

const dayTitle = key => (['Today', 'Yesterday'].includes(relativeDay(key)) ? relativeDay(key) : formatShort(key));

function openExtraEditor(x) {
  const today = todayKey();
  openSheet({
    label: 'Edit',
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-x="cancel">Cancel</button>
        <h2>Edit</h2>
        <button type="button" class="link-btn strong" data-x="save">Save</button>
      </div>
      <div class="field"><input id="x-text" type="text" maxlength="120" autocomplete="off" aria-label="What you did" value="${x.text}"></div>
      <p class="form-label">When did you do it?</p>
      <div class="field"><input id="x-date" type="date" aria-label="Day" value="${x.date}" max="${today}"></div>
      <button type="button" class="btn danger block" data-x="delete">Delete</button>`),
    onMount(sheet, close) {
      sheet.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'cancel') close();
        if (b.dataset.x === 'save') {
          const text = sheet.querySelector('#x-text').value.trim();
          const date = sheet.querySelector('#x-date').value;
          if (!text) return sheet.querySelector('#x-text').focus();
          store.updateExtra(x.id, { text, date: date && date <= today ? date : x.date });
          close();
        }
        if (b.dataset.x === 'delete') {
          const backup = store.exportJSON();
          store.deleteExtra(x.id);
          close();
          toast('Deleted', { action: 'Undo', onAction: () => store.importJSON(backup) });
        }
      });
    },
  });
}

export default {
  title: 'Extra',

  render(el) {
    const all = store.extras(); // newest first
    const week = addDays(todayKey(), -6);
    const recent = all.filter(x => x.date >= week).length;
    // Group the newest ones by day
    const days = new Map();
    for (const x of all.slice(0, shown)) days.set(x.date, [...(days.get(x.date) ?? []), x]);

    el.innerHTML = html`
      ${habitsTop('extra', recent ? `${recent} extra in the last 7 days` : 'On top of your list')}
      <p class="lead">Did something that wasn’t on your to-do list? Add it here, it counts too.</p>
      <ul class="list">
        <li class="row add-row">
          <label class="plus" for="extra-add" aria-hidden="true">${icon.plus}</label>
          <input id="extra-add" type="text" placeholder="What else did you do?" maxlength="120"
            autocomplete="off" enterkeyhint="done" aria-label="What else did you do?">
        </li>
      </ul>
      ${[...days].map(([key, list]) => html`
        <h2 class="section-label">${dayTitle(key)} <small>${list.length}</small></h2>
        <ul class="list">${list.map(x => html`
          <li class="row">
            <span class="lead-ic extra">${icon.sparkle}</span>
            <button type="button" class="row-main" data-action="edit" data-id="${x.id}"><span class="row-title">${x.text}</span></button>
          </li>`)}
        </ul>`)}
      ${all.length > shown ? html`
        <div class="stack-btns"><button type="button" class="btn secondary" data-action="more">Show more</button></div>` : ''}`;
  },

  leave() { shown = PAGE; },

  actions: {
    edit(btn) {
      const x = store.getExtra(btn.dataset.id);
      if (x) openExtraEditor(x);
    },
    more() { shown += PAGE * 2; this.rerender(); },
  },

  // Enter logs it for today and keeps the field focused for the next one
  onKeydown(e) {
    if (e.key !== 'Enter' || e.isComposing || e.target.id !== 'extra-add') return;
    e.preventDefault();
    const text = e.target.value.trim();
    if (!text) return;
    store.addExtra(text);
    document.getElementById('extra-add')?.focus({ preventScroll: true });
  },
};
