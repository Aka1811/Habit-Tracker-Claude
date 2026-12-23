/*
  Reminders: small cards you scroll through. You come across "dentist check-up"
  and remember to do it. No schedule, no alarms.
    - type something, or paste a link (a video to watch some day), and it's a card
    - tap a card to edit it or put it on your to-do list; the check ticks it off

  The cards are shuffled on every visit, so old things come up again.
*/
import * as store from '../store.js';
import { todayKey, formatShort } from '../dates.js';
import { parseThing, safeUrl, thumbnail } from '../links.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

const EMOJIS = ['📌', '🦷', '🩺', '🚗', '🧹', '🕸️', '📺', '▶️', '📸', '🎵', '🔗', '📞', '🛒', '🎁', '💇', '👕', '🛏️', '🪟', '🧊', '🌱', '🐶', '💊', '📖', '✉️', '💳', '🔑', '💾', '💻', '🔧', '🏠', '✈️', '💡'];
const COLORS = ['--accent', '--purple', '--green', '--orange', '--yellow', '--red'];
const dayWord = key => (key === todayKey() ? 'today' : 'tomorrow');

let draft = '';       // half-typed text survives a redraw
let order = null;     // the shuffled ids for this visit
let showFiled = false; // the ticked-off ones at the bottom
let entrance = true;  // the cards float in when you arrive or shuffle, not on every redraw
let observer = null;

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// The cards in this visit's order. Ticked-off ones keep their place in it, so
// Undo puts them back where they were. New ones go on top.
function orderedCards() {
  const current = store.cards().filter(c => store.cardStatus(c) === 'now');
  order ??= shuffle(current.map(c => c.id));
  order.unshift(...current.map(c => c.id).filter(id => !order.includes(id)).reverse());
  return order.map(store.getCard).filter(c => c && store.cardStatus(c) === 'now');
}

/* ---------- Drawing ---------- */

function cardHTML(card, i) {
  const url = safeUrl(card.url);
  const color = COLORS[store.cards().indexOf(card) % COLORS.length];
  return html`
    <article class="card note-card ${entrance ? 'enter' : ''}" data-id="${card.id}" data-pic="${thumbnail(card.url) ?? ''}"
      style="--c:var(${color});--i:${Math.min(i, 10)}">
      <span class="note-emoji" aria-hidden="true">${card.emoji}</span>
      <button type="button" class="note-title" data-action="edit">${card.title}</button>
      ${url ? html`<a class="note-open" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Open: ${card.title}">${icon.external}</a>` : ''}
      <button type="button" class="note-done" data-action="done" aria-label="Done: ${card.title}">${icon.check}</button>
    </article>`;
}

// Swap the icon for the video's picture, but only once it has really loaded
// (offline, or the video is gone: the icon simply stays)
function showPicture(card) {
  const img = new Image();
  img.className = 'note-pic';
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => card.querySelector('.note-emoji')?.replaceWith(img);
  img.src = card.dataset.pic;
  delete card.dataset.pic;
}

function filedHTML() {
  const all = [...store.cards()].reverse(); // newest first
  const done = all.filter(c => store.cardStatus(c) === 'done').sort((a, b) => b.doneOn.localeCompare(a.doneOn));
  const old = all.filter(c => store.cardStatus(c) === 'old');
  const count = done.length + old.length;
  if (!count) return '';
  const row = c => html`
    <li class="row" data-id="${c.id}">
      <span class="lead-ic row-emoji filed" aria-hidden="true">${c.emoji}</span>
      <button type="button" class="row-main" data-action="edit">
        <span class="row-title">${c.title}</span>
        ${c.doneOn ? html`<span class="row-meta">Done ${formatShort(c.doneOn)}</span>` : ''}
      </button>
      <button type="button" class="link-btn row-btn" data-action="back">Bring back</button>
    </li>`;
  const part = (title, some) => (some.length
    ? html`<h2 class="section-label">${title} <small>${some.length}</small></h2><ul class="list">${some.map(row)}</ul>` : '');
  return html`
    <button type="button" class="link-btn note-filed" data-action="filed" aria-expanded="${showFiled ? 'true' : 'false'}">
      ${showFiled ? 'Hide' : 'Show'} ${done.length ? 'done' : ''}${done.length && old.length ? ' and ' : ''}${old.length ? 'old suggestions' : ''} (${count})</button>
    ${showFiled ? html`${part('Done', done)}${part('Old suggestions', old)}` : ''}`;
}

export default {
  title: 'Reminders',

  render(el) {
    const list = orderedCards();
    const missing = store.missingStarterCards().length;
    el.innerHTML = html`
      <header class="top">
        <div><p class="eyebrow">So you don’t forget</p><h1>Reminders</h1></div>
        ${list.length > 1 ? html`<button type="button" class="icon-btn" data-action="shuffle" aria-label="Shuffle">${icon.shuffle}</button>` : ''}
      </header>
      <ul class="list note-add">
        <li class="row add-row">
          <label class="plus" for="r-add" aria-hidden="true">${icon.plus}</label>
          <input id="r-add" type="text" placeholder="Type something or paste a link" maxlength="600"
            autocomplete="off" enterkeyhint="done" aria-label="Something to remember, or a link" value="${draft}">
        </li>
      </ul>
      ${list.length ? html`<div class="note-list">${list.map(cardHTML)}</div>`
        : html`<p class="note">No reminders yet. Type something above, or paste a link.</p>`}
      ${missing ? html`<button type="button" class="starter-link" data-action="starter" style="margin-top:14px">${icon.sparkle} Add ${missing} example${missing === 1 ? '' : 's'}</button>` : ''}
      ${filedHTML()}`;
    entrance = false;

    // Load a card's picture once it comes into view
    observer?.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting && e.target.dataset.pic) showPicture(e.target);
    });
    el.querySelectorAll('.note-card:not([data-pic=""])').forEach(c => observer.observe(c));
  },

  // A fresh shuffle next time
  leave() { observer?.disconnect(); order = null; showFiled = false; entrance = true; },

  onInput(e) { if (e.target.id === 'r-add') draft = e.target.value; },

  // Enter saves it and keeps the field focused for the next one
  onKeydown(e) {
    if (e.key !== 'Enter' || e.isComposing || e.target.id !== 'r-add') return;
    e.preventDefault();
    if (!e.target.value.trim()) return;
    const thing = parseThing(e.target.value);
    draft = '';
    const card = store.addCard({ ...thing, title: thing.title.slice(0, 120) });
    document.getElementById('r-add')?.focus({ preventScroll: true });
    toast('Saved', { action: 'Edit', onAction: () => openCardEditor(store.getCard(card.id)) });
  },

  actions: {
    done(btn) {
      const el = btn.closest('.note-card');
      if (el.classList.contains('is-done')) return; // a double tap
      el.classList.add('is-done');
      setTimeout(() => {
        const undo = store.setCardDone(el.dataset.id);
        toast('Done', { action: 'Undo', onAction: undo });
      }, 260);
    },
    back(btn) { store.setCardDone(btn.closest('[data-id]').dataset.id, null); toast('It’s back in your reminders'); },
    filed() { showFiled = !showFiled; this.rerender(); },
    shuffle() { order = null; entrance = true; this.rerender(); },
    starter() {
      const before = new Set(store.cards().map(c => c.id));
      const n = store.addStarterCards();
      const added = store.cards().filter(c => !before.has(c.id)).map(c => c.id);
      toast(`${n} added`, { action: 'Undo', onAction: () => added.forEach(store.deleteCard) });
    },
    edit(btn) { openCardEditor(store.getCard(btn.closest('[data-id]').dataset.id)); },
  },
};

/* ---------- Edit sheet ---------- */

function openCardEditor(card) {
  if (!card) return;
  let { emoji } = card;
  const key = store.activeDay();
  const canPlan = !store.isPlanned(key);        // a locked day can't get new to-dos
  const onList = store.hasTodo(card.title, key);
  const emojis = EMOJIS.includes(emoji) ? EMOJIS : [emoji, ...EMOJIS];

  openSheet({
    label: 'Edit',
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-x="cancel">Cancel</button>
        <h2>Edit</h2>
        <button type="button" class="link-btn strong" data-x="save">Save</button>
      </div>
      <div class="field"><input id="c-title" type="text" maxlength="120" autocomplete="off" aria-label="What to remember" value="${card.title}"></div>
      <div class="field"><input id="c-url" type="url" maxlength="600" autocomplete="off" aria-label="Link" placeholder="Link (optional)" value="${card.url ?? ''}"></div>
      ${canPlan ? html`<button type="button" class="btn secondary block" data-x="plan" ${onList ? 'disabled' : ''}>${onList
        ? html`${icon.check} On your list` : html`${icon.plus} Add to ${dayWord(key)}’s to-dos`}</button>` : ''}
      <p class="form-label">Icon</p>
      <div class="emoji-grid" role="group" aria-label="Icon">
        ${emojis.map(e => html`<button type="button" data-x="emoji" data-v="${e}" aria-pressed="${emoji === e}">${e}</button>`)}
      </div>
      <button type="button" class="btn danger block" data-x="delete">Delete</button>`),
    onMount(sheet, close) {
      const shake = input => {
        const f = input.parentElement;
        f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
        input.focus();
      };
      const press = b => sheet.querySelectorAll(`[data-x="${b.dataset.x}"]`).forEach(x => x.setAttribute('aria-pressed', x === b));
      sheet.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        switch (b.dataset.x) {
          case 'cancel': return close();
          case 'emoji': emoji = b.dataset.v; return press(b);
          case 'plan':
          case 'save': {
            const title = sheet.querySelector('#c-title').value.trim();
            const link = sheet.querySelector('#c-url').value.trim();
            const url = safeUrl(link);
            if (!title) return shake(sheet.querySelector('#c-title'));
            if (link && !url) return shake(sheet.querySelector('#c-url'));
            store.updateCard(card.id, { emoji, title, ...(url || card.url ? { url } : {}) });
            close();
            if (b.dataset.x === 'plan') {
              const item = store.addItem({ type: 'todo', title, date: key });
              toast(`Added to ${dayWord(key)}’s to-dos`, { action: 'Undo', onAction: () => store.deleteItem(item.id) });
            }
            return;
          }
          case 'delete': {
            const backup = store.exportJSON();
            store.deleteCard(card.id);
            close();
            toast('Deleted', { action: 'Undo', onAction: () => store.importJSON(backup) });
          }
        }
      });
    },
  });
}
