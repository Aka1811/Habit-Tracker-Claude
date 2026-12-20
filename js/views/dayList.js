/*
  A day's list of habits + to-dos, in two flavours:
  - planListHTML:   while planning. Live items you can add, edit and reorder.
  - lockedListHTML: after "Finish planning". The frozen plan, read-only.
*/
import * as store from '../store.js';
import { scheduleText, relativeDay, formatShort } from '../dates.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { enableReorder } from '../ui/reorder.js';
import { openEditor } from './editor.js';

const leadIcon = type => html`<span class="lead-ic ${type}">${type === 'habit' ? icon.repeat : icon.todo}</span>`;

// Second line under a title: a habit's schedule, or where a to-do came from
function metaFor(itemId, type, key) {
  const item = store.getItem(itemId);
  if (type === 'habit') return item ? scheduleText(item.days) : 'Habit';
  if (item?.carriedFrom && item.carriedFrom !== key) {
    const rel = relativeDay(item.carriedFrom);
    return `Carried over from ${rel === 'Today' || rel === 'Yesterday' ? rel.toLowerCase() : formatShort(item.carriedFrom)}`;
  }
  return '';
}

function section(title, count, body) {
  return html`<h2 class="section-label">${title} ${count ? html`<small>${count}</small>` : ''}</h2>${body}`;
}

/* ---------- Planning (editable) ---------- */

function planRow(item, key) {
  const meta = metaFor(item.id, item.type, key);
  return html`
    <li class="row" data-id="${item.id}">
      ${leadIcon(item.type)}
      <button type="button" class="row-main" data-action="edit">
        <span class="row-title">${item.title}</span>
        ${meta ? html`<span class="row-meta">${meta}</span>` : ''}
      </button>
      <button type="button" class="handle" aria-label="Reorder ${item.title}. Use the up and down arrow keys.">${icon.grip}</button>
    </li>`;
}

export function planListHTML(key) {
  const items = store.itemsFor(key);
  const habits = items.filter(i => i.type === 'habit');
  const todos = items.filter(i => i.type === 'todo');
  const hasAnyHabits = store.habits().length > 0;

  return html`
    ${section('Habits', habits.length, habits.length
      ? html`<ul class="list" data-list>${habits.map(i => planRow(i, key))}</ul>`
      : html`<p class="note">${hasAnyHabits ? 'No habits repeat on this day. ' : 'You have no habits yet. '}
          <button type="button" class="link-btn" data-action="new-habit">Create a habit</button></p>`)}
    ${section('To-dos', todos.length, html`
      <ul class="list" data-list>
        ${todos.map(i => planRow(i, key))}
        <li class="row add-row">
          <label class="plus" for="add-${key}" aria-hidden="true">${icon.plus}</label>
          <input id="add-${key}" class="quick-add" type="text" placeholder="Add a to-do" maxlength="120"
            autocomplete="off" enterkeyhint="done" aria-label="Add a to-do">
        </li>
      </ul>`)}`;
}

// Turn on drag-to-reorder for every list on the screen
export function mountLists(root) {
  root.querySelectorAll('[data-list]').forEach(list => enableReorder(list, ids => store.reorder(ids)));
}

// Click handlers for the planning list. getKey() returns the day being planned.
export function planActions(getKey) {
  return {
    edit(btn) {
      const item = store.getItem(btn.closest('[data-id]').dataset.id);
      if (item) openEditor({ item });
    },
    new() { openEditor({ type: 'todo', date: getKey() }); },
    'new-habit'() { openEditor({ type: 'habit', date: getKey() }); },
  };
}

// Enter in "Add a to-do" adds it and keeps the field focused for the next one
export function handleQuickAdd(e, key) {
  if (e.key !== 'Enter' || e.isComposing || !e.target.classList.contains('quick-add')) return;
  e.preventDefault();
  const title = e.target.value.trim();
  if (!title) return;
  store.addItem({ type: 'todo', title, date: key }); // redraws the screen
  document.getElementById(`add-${key}`)?.focus({ preventScroll: true });
}

/* ---------- Locked (read-only) ---------- */

function lockedRow(p, key) {
  const meta = metaFor(p.itemId, p.type, key);
  return html`
    <li class="row locked-row">
      ${leadIcon(p.type)}
      <div class="row-main static">
        <span class="row-title">${p.title}</span>
        ${meta ? html`<span class="row-meta">${meta}</span>` : ''}
      </div>
    </li>`;
}

export function lockedListHTML(key) {
  const plan = store.planFor(key);
  if (!plan.length) return html`<p class="note" style="margin-top:20px">Nothing planned. Enjoy the rest day.</p>`;
  const habits = plan.filter(p => p.type === 'habit');
  const todos = plan.filter(p => p.type === 'todo');
  return html`
    ${habits.length ? section('Habits', habits.length, html`<ul class="list">${habits.map(p => lockedRow(p, key))}</ul>`) : ''}
    ${todos.length ? section('To-dos', todos.length, html`<ul class="list">${todos.map(p => lockedRow(p, key))}</ul>`) : ''}`;
}
