/*
  The add / edit form for to-dos, shown in a bottom sheet. A to-do is for one day
  ("Once") or repeats on the weekdays you pick (type 'habit' in the data).
  We keep a `draft` object while you edit and only touch the store on Save,
  so Cancel really does cancel.
*/
import * as store from '../store.js';
import { todayKey, addDays, WEEK_ORDER, DAY_LETTER, DAY_SHORT, scheduleText, formatShort, weekday } from '../dates.js';
import { html } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';

const EVERY = [0, 1, 2, 3, 4, 5, 6];
const PRESETS = [['Every day', EVERY], ['Weekdays', [1, 2, 3, 4, 5]], ['Weekends', [0, 6]]];

export function openEditor({ item = null, type = 'todo', title = '', date = store.activeDay() } = {}) {
  const isNew = !item;
  const draft = {
    type: item?.type ?? type,
    title: item?.title ?? title,
    days: [...(item?.days ?? EVERY)],
    date: item?.date ?? date,
  };
  // A locked day can't get new to-dos (a to-do that's already there may stay)
  const lockedFor = d => store.isPlanned(d) && !(item && item.date === d);

  openSheet({
    label: isNew ? 'New item' : 'Edit to-do',
    render: () => '<div class="sheet-inner"></div>',
    onMount(sheet, close) {
      const inner = sheet.querySelector('.sheet-inner');

      function paint() {
        const today = todayKey();
        const tomorrow = addDays(today, 1);
        inner.innerHTML = html`
          <div class="sheet-head">
            <button type="button" class="link-btn" data-x="cancel">Cancel</button>
            <h2>${isNew ? 'New to-do' : 'Edit to-do'}</h2>
            <button type="button" class="link-btn strong" data-x="save">${isNew ? 'Add' : 'Save'}</button>
          </div>

          <div class="field">
            <input id="f-title" type="text" maxlength="120" autocomplete="off" enterkeyhint="done"
              aria-label="Title" value="${draft.title}"
              placeholder="${draft.type === 'habit' ? 'e.g. Read 20 pages' : 'e.g. Buy groceries'}">
          </div>

          <div class="segmented" role="group" aria-label="How often">
            <button type="button" data-x="type" data-v="todo" aria-pressed="${draft.type === 'todo'}">Once</button>
            <button type="button" data-x="type" data-v="habit" aria-pressed="${draft.type === 'habit'}">Repeats</button>
          </div>

          ${draft.type === 'habit' ? html`
            <p class="form-label">Repeat on</p>
            <div class="card pad">
              <div class="chips">
                ${PRESETS.map(([label, days]) => html`
                  <button type="button" class="chip" data-x="preset" data-v="${days.join()}"
                    aria-pressed="${[...draft.days].sort().join() === days.join()}">${label}</button>`)}
              </div>
              <div class="days" role="group" aria-label="Days of the week">
                ${WEEK_ORDER.map(d => html`
                  <button type="button" data-x="day" data-v="${d}" aria-label="${DAY_SHORT[d]}"
                    aria-pressed="${draft.days.includes(d)}">${DAY_LETTER[d]}</button>`)}
              </div>
              <p class="form-hint">${draft.days.length ? `Shows up: ${scheduleText(draft.days).toLowerCase()}` : 'Pick at least one day'}</p>
            </div>` : html`
            <p class="form-label">Date</p>
            <div class="chips">
              ${[[today, 'Today'], [tomorrow, 'Tomorrow']].map(([d, label]) => html`
                <button type="button" class="chip" data-x="date" data-v="${d}" aria-pressed="${draft.date === d}"
                  ${lockedFor(d) ? 'disabled' : ''}>${label}${lockedFor(d) ? ' (locked)' : ''}</button>`)}
            </div>
            <div class="field"><input id="f-date" type="date" aria-label="Date" value="${draft.date}" min="${today}"></div>
            ${lockedFor(draft.date) ? html`<p class="form-hint warn">That day's plan is locked. Pick another day.</p>` : ''}`}

          ${!isNew ? html`<button type="button" class="btn danger block" data-x="delete">${item.type === 'habit' ? 'Stop repeating and delete' : 'Delete to-do'}</button>` : ''}
        `;
      }

      function save() {
        draft.title = inner.querySelector('#f-title').value.trim();
        if (!draft.title) {
          const field = inner.querySelector('#f-title').parentElement;
          field.classList.remove('shake'); void field.offsetWidth; field.classList.add('shake');
          inner.querySelector('#f-title').focus();
          return;
        }
        if (draft.type === 'habit' && !draft.days.length) return;
        if (draft.type === 'todo' && lockedFor(draft.date)) return;

        const switched = !isNew && draft.type !== item.type;
        const before = store.exportJSON();

        if (draft.type === 'habit' && (isNew || switched)) {
          // It starts on the first day that isn't locked yet, so it never
          // sneaks into a plan you already locked.
          const today = todayKey();
          const day = switched ? item.date : date;
          let start = day > today ? day : today;
          if (switched && !draft.days.includes(weekday(day))) {
            // Doesn't repeat on the day this to-do is for: keep it there, and repeat from the next day on
            store.updateItem(item.id, { title: draft.title });
            start = addDays(start, 1);
          } else if (switched) {
            store.deleteItem(item.id); // the repeating one takes its place
          }
          if (store.isPlanned(start) && start === today) start = addDays(today, 1);
          store.addItem({ type: 'habit', title: draft.title, days: draft.days, createdAt: start, ...(switched ? { order: item.order } : {}) });
          toast(`Repeats: ${scheduleText(draft.days).toLowerCase()}`, { action: 'Undo', onAction: () => store.importJSON(before) });
        } else if (switched) {
          store.deleteItem(item.id);
          store.addItem({ type: 'todo', title: draft.title, date: draft.date, order: item.order });
          toast(`Only on ${formatShort(draft.date)} now`, { action: 'Undo', onAction: () => store.importJSON(before) });
        } else if (isNew) {
          store.addItem({ type: 'todo', title: draft.title, date: draft.date });
          toast(`To-do added for ${formatShort(draft.date)}`);
        } else {
          store.updateItem(item.id, draft.type === 'habit'
            ? { title: draft.title, days: draft.days }
            : { title: draft.title, date: draft.date });
        }
        close();
      }

      inner.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        draft.title = inner.querySelector('#f-title')?.value ?? draft.title;
        const v = b.dataset.v;
        switch (b.dataset.x) {
          case 'cancel': return close();
          case 'save': return save();
          case 'type': draft.type = v; break;
          case 'preset': draft.days = v.split(',').map(Number); break;
          case 'day': {
            const d = Number(v);
            draft.days = draft.days.includes(d) ? draft.days.filter(x => x !== d) : [...draft.days, d];
            break;
          }
          case 'date': draft.date = v; break;
          case 'delete': {
            const backup = store.exportJSON();
            store.deleteItem(item.id);
            close();
            toast('To-do deleted', { action: 'Undo', onAction: () => store.importJSON(backup) });
            return;
          }
        }
        paint();
      });

      inner.addEventListener('change', e => {
        if (e.target.id === 'f-date' && e.target.value) { draft.date = e.target.value; draft.title = inner.querySelector('#f-title').value; paint(); }
      });
      inner.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.id === 'f-title' && !e.isComposing) { e.preventDefault(); save(); }
      });

      paint();
      // For new items, focus the title once the sheet has slid in (focusing
      // mid-animation makes the phone keyboard jump up and looks janky).
      if (isNew) setTimeout(() => inner.querySelector('#f-title')?.focus({ preventScroll: true }), 320);
    },
  });
}
