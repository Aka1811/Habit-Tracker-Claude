/*
  Notes: one journal note per day. It saves itself as you type, and the
  calendar in History shows a dot on every day that has a note.

  Why "debounce"? Saving on every single keystroke is wasteful. Instead we wait
  until you pause for half a second, then save once. If you leave the screen
  or close the page before that, flush() saves right away.
*/
import * as store from '../store.js';
import { todayKey, addDays, formatLong, formatShort, relativeDay } from '../dates.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { journalTop } from './journal.js';

let selected = null; // the day being written about
let timer = null;
let pending = null; // { key, text } waiting to be saved
// Years of notes would make a very long list: show the newest ones, then more on request
const PAGE = 30;
let shown = PAGE;

// Other screens (History) use this to jump straight to a day's note
export function openNoteFor(key) {
  flush();
  selected = key;
  location.hash = '#notes';
}

function flush() {
  clearTimeout(timer);
  if (pending) {
    store.setNote(pending.key, pending.text);
    pending = null;
  }
}

function preview(text) {
  const firstLines = text.trim().split('\n').slice(0, 2).join(' ');
  return firstLines.length > 120 ? `${firstLines.slice(0, 120)}…` : firstLines;
}

export default {
  title: 'Notes',

  render(el) {
    flush();
    const today = todayKey();
    if (!selected || selected > today) selected = today;
    const text = store.getNote(selected);
    const all = store.noteDays();
    const others = all.filter(k => k !== selected);
    const rel = relativeDay(selected);

    el.innerHTML = html`
      ${journalTop('notes', all.length ? `${all.length} note${all.length === 1 ? '' : 's'}` : 'Your journal')}

      <section class="card note-card">
        <div class="note-head">
          <button type="button" class="icon-btn" data-action="day" data-dir="-1" aria-label="Previous day">${icon.left}</button>
          <div class="note-date">
            <strong>${['Today', 'Yesterday'].includes(rel) ? rel : formatShort(selected)}</strong>
            <span>${formatLong(selected)}</span>
          </div>
          <button type="button" class="icon-btn" data-action="day" data-dir="1" aria-label="Next day" ${selected >= today ? 'disabled' : ''}>${icon.right}</button>
        </div>
        <textarea id="note-text" class="note-text" maxlength="10000" aria-label="Note for ${formatLong(selected)}"
          placeholder="How did the day go? What's on your mind?">${text}</textarea>
        <div class="note-foot">
          <span class="save-state" aria-live="polite">${text ? 'Saved' : 'Saves as you type'}</span>
          ${selected !== today ? html`<button type="button" class="link-btn" data-action="today">Back to today</button>` : ''}
        </div>
      </section>

      <h2 class="section-label">Earlier notes ${others.length ? html`<small>${others.length}</small>` : ''}</h2>
      ${others.length ? html`
        <ul class="list">${others.slice(0, shown).map(k => html`
          <li class="row">
            <span class="lead-ic journal">${icon.pencil}</span>
            <button type="button" class="row-main" data-action="open" data-key="${k}">
              <span class="row-title">${relativeDay(k) === 'Yesterday' ? 'Yesterday' : formatShort(k)}</span>
              <span class="row-meta note-preview">${preview(store.getNote(k))}</span>
            </button>
          </li>`)}
        </ul>
        ${others.length > shown ? html`
          <div class="stack-btns"><button type="button" class="btn secondary" data-action="more">Show ${Math.min(PAGE * 2, others.length - shown)} more</button></div>` : ''}` : html`<p class="note">Notes you write show up here and on the calendar in History.</p>`}`;
  },

  onInput(e) {
    if (e.target.id !== 'note-text') return;
    pending = { key: selected, text: e.target.value };
    const status = document.querySelector('.save-state');
    status.textContent = 'Saving…';
    clearTimeout(timer);
    timer = setTimeout(() => { flush(); status.textContent = 'Saved'; }, 500);
  },

  flush,
  leave() { flush(); shown = PAGE; },

  actions: {
    day(btn) {
      flush();
      const next = addDays(selected, Number(btn.dataset.dir));
      if (next <= todayKey()) { selected = next; this.rerender(); }
    },
    today() { flush(); selected = todayKey(); this.rerender(); },
    more() { shown += PAGE * 2; this.rerender(); },
    open(btn) {
      flush();
      selected = btn.dataset.key;
      this.rerender();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  },
};
