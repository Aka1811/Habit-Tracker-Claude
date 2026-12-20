/*
  Quotes: collect quotes you like. One of them, picked at random, shows up as
  a bubble on the Today screen; swipe it to see another.
  The box at the top stays focused after each add, so you can type a bunch in a row.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { journalTop } from './journal.js';

function add() {
  const textEl = document.getElementById('q-text');
  const authorEl = document.getElementById('q-author');
  const text = textEl.value.trim();
  if (!text) {
    const box = textEl.closest('.composer');
    box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    textEl.focus();
    return;
  }
  store.addQuote({ text, author: authorEl.value }); // redraws the screen
  document.getElementById('q-text')?.focus();
  toast('Quote added');
}

function openQuoteEditor(q) {
  openSheet({
    label: 'Edit quote',
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-x="cancel">Cancel</button>
        <h2>Edit quote</h2>
        <button type="button" class="link-btn strong" data-x="save">Save</button>
      </div>
      <div class="field"><textarea id="eq-text" class="plain-textarea" rows="4" maxlength="400" aria-label="Quote">${q.text}</textarea></div>
      <div class="field"><input id="eq-author" type="text" maxlength="80" placeholder="Who said it? (optional)" aria-label="Author" value="${q.author}"></div>
      <button type="button" class="btn danger block" data-x="delete">Delete quote</button>`),
    onMount(sheet, close) {
      sheet.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'cancel') close();
        if (b.dataset.x === 'save') {
          const text = sheet.querySelector('#eq-text').value.trim();
          if (!text) return sheet.querySelector('#eq-text').focus();
          store.updateQuote(q.id, { text, author: sheet.querySelector('#eq-author').value.trim() });
          close();
        }
        if (b.dataset.x === 'delete') {
          const backup = store.exportJSON();
          store.deleteQuote(q.id);
          close();
          toast('Quote deleted', { action: 'Undo', onAction: () => store.importJSON(backup) });
        }
      });
    },
  });
}

export default {
  title: 'Quotes',

  render(el) {
    const list = [...store.quotes()].reverse(); // newest first
    const missing = store.missingStarterQuotes().length;
    el.innerHTML = html`
      ${journalTop('quotes', list.length ? `${list.length} quote${list.length === 1 ? '' : 's'}` : 'Inspiration')}
      <p class="lead">A random one shows up on your Today screen. Swipe it to see another.</p>

      <section class="card composer">
        <textarea id="q-text" rows="2" maxlength="400" placeholder="Type a quote…" aria-label="Quote"></textarea>
        <div class="composer-row">
          <input id="q-author" type="text" maxlength="80" placeholder="Who said it? (optional)" aria-label="Author" autocomplete="off">
          <button type="button" class="btn" data-action="add">${icon.plus} Add</button>
        </div>
      </section>

      ${list.length && missing ? html`
        <button type="button" class="starter-link" data-action="starter">${icon.sparkle} Add ${missing} starter quote${missing === 1 ? '' : 's'}</button>` : ''}

      ${list.length ? html`
        <div class="quote-list">
          ${list.map(q => html`
            <button type="button" class="card quote-item" data-action="edit" data-id="${q.id}">
              <span class="qmark" aria-hidden="true">“</span>
              <p>${q.text}</p>
              ${q.author ? html`<span class="by">${q.author}</span>` : ''}
            </button>`)}
        </div>` : html`
        <section class="card empty">
          <h2>No quotes yet</h2>
          <p>Add the lines that keep you going. They'll pop up on your Today screen.</p>
          <div class="starter-preview">
            ${store.STARTER_QUOTES.slice(0, 2).map(([text]) => html`<p>“${text}”</p>`)}
          </div>
          <button type="button" class="btn" data-action="starter">${icon.sparkle} Use ${missing} starter quotes</button>
          <p class="small">You can edit or delete them any time.</p>
        </section>`}`;
  },

  actions: {
    add,
    starter() {
      const backup = store.exportJSON();
      const n = store.addStarterQuotes();
      toast(`${n} starter quote${n === 1 ? '' : 's'} added`, { action: 'Undo', onAction: () => store.importJSON(backup) });
    },
    edit(btn) {
      const q = store.getQuote(btn.dataset.id);
      if (q) openQuoteEditor(q);
    },
  },

  // Enter in the author box, or Ctrl/Cmd+Enter in the quote box, adds it
  onKeydown(e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.id === 'q-author' || (e.target.id === 'q-text' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      add();
    }
  },
};
