/*
  Hacks: productivity tricks that work for you, written down so you can find
  them on a day you're stuck. "I'm stuck" deals them out one at a time.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { journalTop } from './journal.js';

// Half-typed text survives switching tabs
const draft = { text: '', when: '' };

function add() {
  const textEl = document.getElementById('h-text');
  if (!textEl.value.trim()) {
    const box = textEl.closest('.composer');
    box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
    textEl.focus();
    return;
  }
  const data = { text: textEl.value, when: document.getElementById('h-when').value };
  Object.assign(draft, { text: '', when: '' });
  store.addHack(data); // redraws the screen
  toast('Hack saved');
}

// One random hack at a time, each shown once before any repeats
function openStuck() {
  let queue = [];
  let id = null;
  const next = () => {
    if (!queue.length) {
      queue = store.hacks().map(h => h.id).sort(() => Math.random() - 0.5);
      if (queue.length > 1 && queue[0] === id) queue.push(queue.shift());
    }
    id = queue.shift();
    return store.getHack(id);
  };
  const cardHTML = h => html`
    <div class="stuck-card">
      ${h.when ? html`<span class="hack-when">${h.when}</span>` : ''}
      <p>${h.text}</p>
    </div>`;
  openSheet({
    label: 'Try this',
    render: () => String(html`
      <div class="confirm">
        <h2>Try this</h2>
        <div data-slot>${cardHTML(next())}</div>
        <button type="button" class="btn block" data-x="ok">Okay, doing it</button>
        ${store.hacks().length > 1 ? html`<button type="button" class="btn secondary block" data-x="next">Show another</button>` : ''}
      </div>`),
    onMount(sheet, close) {
      sheet.querySelector('[data-x="ok"]').addEventListener('click', close);
      sheet.querySelector('[data-x="next"]')?.addEventListener('click', () => {
        sheet.querySelector('[data-slot]').innerHTML = cardHTML(next());
      });
    },
  });
}

function openHackEditor(h) {
  openSheet({
    label: 'Edit hack',
    render: () => String(html`
      <div class="sheet-head">
        <button type="button" class="link-btn" data-x="cancel">Cancel</button>
        <h2>Edit hack</h2>
        <button type="button" class="link-btn strong" data-x="save">Save</button>
      </div>
      <div class="field"><textarea id="eh-text" class="plain-textarea" rows="6" maxlength="2000" aria-label="Hack">${h.text}</textarea></div>
      <div class="field"><input id="eh-when" type="text" maxlength="60" placeholder="Helps when… (optional)" aria-label="Helps when" value="${h.when}"></div>
      <button type="button" class="btn danger block" data-x="delete">Delete hack</button>`),
    onMount(sheet, close) {
      sheet.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        if (b.dataset.x === 'cancel') close();
        if (b.dataset.x === 'save') {
          const text = sheet.querySelector('#eh-text').value.trim();
          if (!text) return sheet.querySelector('#eh-text').focus();
          store.updateHack(h.id, { text, when: sheet.querySelector('#eh-when').value.trim() });
          close();
        }
        if (b.dataset.x === 'delete') {
          const backup = store.exportJSON();
          store.deleteHack(h.id);
          close();
          toast('Hack deleted', { action: 'Undo', onAction: () => store.importJSON(backup) });
        }
      });
    },
  });
}

export default {
  title: 'Hacks',

  render(el) {
    const list = [...store.hacks()].reverse(); // newest first
    el.innerHTML = html`
      ${journalTop('hacks', list.length ? `${list.length} hack${list.length === 1 ? '' : 's'}` : 'For when you get stuck')}
      ${list.length ? html`
        <button type="button" class="btn block stuck-btn" data-action="stuck">${icon.bulb} I’m stuck, show me one</button>` : html`
        <p class="lead">Found something that gets you going? Write it down, so you can find it again on a day you’re stuck.</p>`}

      <section class="card composer">
        <textarea id="h-text" rows="3" maxlength="2000" placeholder="What works for you?" aria-label="Productivity hack">${draft.text}</textarea>
        <div class="composer-row">
          <input id="h-when" type="text" maxlength="60" placeholder="Helps when… (optional)" aria-label="Helps when" autocomplete="off" value="${draft.when}">
          <button type="button" class="btn" data-action="add">${icon.plus} Add</button>
        </div>
      </section>

      <div class="quote-list">
        ${list.map(h => html`
          <button type="button" class="card hack-item" data-action="edit" data-id="${h.id}">
            ${h.when ? html`<span class="hack-when">${h.when}</span>` : ''}
            <p>${h.text}</p>
          </button>`)}
      </div>`;
  },

  onInput(e) {
    if (e.target.id === 'h-text') draft.text = e.target.value;
    if (e.target.id === 'h-when') draft.when = e.target.value;
  },

  actions: {
    add,
    stuck: openStuck,
    edit(btn) {
      const h = store.getHack(btn.dataset.id);
      if (h) openHackEditor(h);
    },
  },

  // Enter in the "helps when" box, or Ctrl/Cmd+Enter in the text, adds it
  onKeydown(e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.id === 'h-when' || (e.target.id === 'h-text' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      add();
    }
  },
};
