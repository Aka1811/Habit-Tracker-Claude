/*
  Reminders: little nudges for things you forget (water, fresh air, posture…).
  - "Due now" cards on top with one-tap Done / Later
  - every reminder below, with a ring showing how close the next nudge is
    and a switch to turn it on or off
  - reminder hours + system notifications at the bottom
  The page updates itself in place every tick, without redrawing, so nothing
  jumps while you look at it.
*/
import * as store from '../store.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { ringSVG, setRing } from '../ui/ring.js';
import { openSheet } from '../ui/sheet.js';
import { toast } from '../ui/toast.js';
import { buzz } from '../ui/dom.js';
import { tick, enableNotifications } from '../nudges.js';

const MIN = 60_000;
const INTERVALS = [15, 30, 45, 60, 90, 120, 180, 240];
const EMOJIS = ['💧', '👀', '🧍', '🪑', '🪟', '🌬️', '💊', '☀️', '🧹', '📝', '🔔', '🍎', '🦷', '🌱', '📞', '🧴', '📚', '🏃', '🛏️', '🐶'];

/* ---------- Words for times ---------- */

const pad = n => String(n).padStart(2, '0');
const hhmm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export function everyText(min) {
  if (min < 60) return `Every ${min} min`;
  if (min === 60) return 'Every hour';
  const h = min / 60;
  return `Every ${Number.isInteger(h) ? h : h.toFixed(1)} hours`;
}
const intervalLabel = min => (min < 60 ? `${min} min` : min === 60 ? '1 hour' : `${min / 60} hours`);

function whenText(at, now = Date.now()) {
  const diff = at - now;
  if (diff <= 0) {
    const late = Math.round(-diff / MIN);
    return late < 2 ? 'Now' : late < 60 ? `Waiting ${late} min` : `Since ${hhmm(at)}`;
  }
  const mins = Math.ceil(diff / MIN);
  if (mins < 60) return `in ${mins} min`;
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
  return sameDay ? `at ${hhmm(at)}` : `tomorrow ${hhmm(at)}`;
}

const scheduleText = r => (r.kind === 'daily' ? `Daily at ${r.at}` : everyText(r.every));

function metaText(r, now = Date.now()) {
  const n = store.nextDue(r, now);
  if (!n) return `Off · ${scheduleText(r).toLowerCase()}`;
  // Daily ones already say their time, so just say which day
  if (r.kind === 'daily' && n.at - now > 60 * MIN) {
    const sameDay = new Date(n.at).toDateString() === new Date(now).toDateString();
    return `${scheduleText(r)} · ${sameDay ? 'later today' : 'tomorrow'}`;
  }
  return `${scheduleText(r)} · ${whenText(n.at, now)}`;
}

// How far through its cycle a reminder is (fills the ring)
function progress(r, now = Date.now()) {
  const n = store.nextDue(r, now);
  if (!n) return 0;
  return Math.min(1, Math.max(0, 1 - (n.at - now) / n.span));
}

/* ---------- Drawing ---------- */

function dueCardHTML(r, now) {
  return html`
    <article class="card due-card" data-id="${r.id}">
      <span class="due-emoji" aria-hidden="true">${r.emoji}</span>
      <div class="due-text">
        <strong>${r.title}</strong>
        <span data-when="${r.id}">${whenText(store.nextDue(r, now).at, now)}</span>
      </div>
      <button type="button" class="btn secondary small-btn" data-action="later" data-id="${r.id}">Later</button>
      <button type="button" class="due-done" data-action="done" data-id="${r.id}" aria-label="Done: ${r.title}">${icon.check}</button>
    </article>`;
}

function rowHTML(r, now) {
  return html`
    <li class="row rem-row ${r.on ? '' : 'off'}" data-id="${r.id}">
      <span class="rem-ring">${ringSVG(progress(r, now), 44, 3.5)}<span aria-hidden="true">${r.emoji}</span></span>
      <button type="button" class="row-main" data-action="edit" data-id="${r.id}">
        <span class="row-title">${r.title}</span>
        <span class="row-meta" data-meta="${r.id}">${metaText(r, now)}</span>
      </button>
      <button type="button" class="switch" role="switch" aria-checked="${r.on}" aria-label="${r.title}"
        data-action="toggle" data-id="${r.id}"></button>
    </li>`;
}

let onTick = null;

export default {
  title: 'Reminders',

  render(el) {
    const now = Date.now();
    const all = store.reminders();
    const due = store.dueReminders(now);
    const dueIds = new Set(due.map(r => r.id));
    // Switched-on ones first, soonest first; then the ones that are off
    const rest = all.filter(r => !dueIds.has(r.id)).sort((a, b) => {
      if (a.on !== b.on) return a.on ? -1 : 1;
      if (!a.on) return 0;
      return store.nextDue(a, now).at - store.nextDue(b, now).at;
    });
    const s = store.getSettings();
    const missing = store.missingSuggestedReminders().length;
    const canNotify = 'Notification' in window;
    const perm = canNotify ? Notification.permission : 'unsupported';
    const onCount = all.filter(r => r.on).length;

    el.innerHTML = html`
      <header class="top">
        <div><p class="eyebrow">${onCount ? `${onCount} on` : 'Gentle nudges'}</p><h1>Reminders</h1></div>
        <button type="button" class="icon-btn" data-action="new" aria-label="New reminder">${icon.plus}</button>
      </header>
      <p class="lead">Little nudges for the things you forget. Tap Done and the timer starts again.</p>

      ${due.length ? html`
        <h2 class="section-label">Due now <small>${due.length}</small></h2>
        <div class="due-list">${due.map(r => dueCardHTML(r, now))}</div>` : ''}

      <h2 class="section-label">Your reminders</h2>
      ${all.length ? html`<ul class="list">${rest.map(r => rowHTML(r, now))}</ul>`
        : html`<section class="card empty"><h2>No reminders</h2><p>Add your own with +, or start from the suggestions.</p></section>`}
      ${missing ? html`<button type="button" class="starter-link" data-action="suggest" style="margin-top:10px">${icon.sparkle} Add ${missing} suggestion${missing === 1 ? '' : 's'}</button>` : ''}

      <h2 class="section-label">Settings</h2>
      <section class="card pad rem-hours">
        <p class="rem-set-title">Reminder hours</p>
        <div class="hours-row">
          <label>From <input type="time" id="rem-from" value="${s.remindFrom}"></label>
          <label>To <input type="time" id="rem-to" value="${s.remindTo}"></label>
        </div>
        <p class="form-hint">"Every …" reminders stay quiet outside these hours. Daily ones keep their own time.</p>
      </section>
      <ul class="list" style="margin-top:12px">
        <li class="row">
          <span class="lead-ic habit">${icon.bell}</span>
          <div class="row-main static">
            <span class="row-title">Notifications</span>
            <span class="row-meta">${perm === 'denied' ? 'Blocked in your browser settings'
              : perm === 'unsupported' ? 'Not supported in this browser'
              : 'Ping me when the app is in the background'}</span>
          </div>
          <button type="button" class="switch" role="switch" aria-label="Notifications"
            aria-checked="${s.notify && perm === 'granted'}" data-action="notify"
            ${perm === 'denied' || perm === 'unsupported' ? 'disabled' : ''}></button>
        </li>
      </ul>
      <p class="form-hint" style="margin:8px 4px 0">Reminders work while the app is open in a tab (it can be in the background). Closing the tab pauses them.</p>`;

    // Keep the times and rings fresh without redrawing the page
    if (onTick) window.removeEventListener('reminders:tick', onTick);
    let lastDue = due.map(r => r.id).join();
    onTick = e => {
      if (e.detail.changed || e.detail.due !== lastDue) { lastDue = e.detail.due; this.rerender(); return; }
      const t = Date.now();
      for (const r of store.reminders()) {
        const meta = el.querySelector(`[data-meta="${r.id}"]`);
        if (meta) meta.textContent = metaText(r, t);
        const when = el.querySelector(`[data-when="${r.id}"]`);
        const n = store.nextDue(r, t);
        if (when && n) when.textContent = whenText(n.at, t);
        setRing(el.querySelector(`.rem-row[data-id="${r.id}"] .ring`), progress(r, t));
      }
    };
    window.addEventListener('reminders:tick', onTick);
  },

  leave() {
    if (onTick) window.removeEventListener('reminders:tick', onTick);
    onTick = null;
  },

  onChange(e) {
    if (e.target.id !== 'rem-from' && e.target.id !== 'rem-to') return;
    const from = document.getElementById('rem-from').value;
    const to = document.getElementById('rem-to').value;
    if (!store.setRemindHours(from, to)) {
      toast('"To" has to be later than "From"');
      this.rerender();
    }
  },

  actions: {
    done(btn) {
      const card = btn.closest('.due-card');
      const r = store.getReminder(btn.dataset.id);
      card?.classList.add('is-done');
      buzz([8, 40, 8]);
      const before = store.reminderTiming(r.id);
      setTimeout(() => {
        store.doneReminder(r.id);
        const n = store.nextDue(r);
        toast(`${r.emoji} Done${n ? `, next ${whenText(n.at)}` : ''}`, {
          action: 'Undo',
          onAction: () => { store.restoreReminderTiming(r.id, before); tick(true); },
        });
        tick(true);
      }, 380);
    },
    later(btn) {
      const id = btn.dataset.id;
      const before = store.reminderTiming(id);
      store.snoozeReminder(id, 15);
      toast('Snoozed for 15 minutes', {
        action: 'Undo',
        onAction: () => { store.restoreReminderTiming(id, before); tick(true); },
      });
      tick(true);
    },
    toggle(btn) {
      buzz(8);
      btn.setAttribute('aria-checked', btn.getAttribute('aria-checked') !== 'true'); // flip right away, so it animates
      setTimeout(() => { store.toggleReminder(btn.dataset.id); tick(); }, 220);
    },
    async notify(btn) {
      if (store.getSettings().notify && Notification.permission === 'granted') return store.setNotify(false);
      const result = await enableNotifications();
      if (result === 'granted') {
        toast('Notifications on');
        try { new Notification('🔔 Notifications are on', { body: 'This is what a reminder will look like.' }); } catch {}
      } else if (result === 'denied') toast('Notifications are blocked. You can allow them in your browser settings.');
      this.rerender();
    },
    new() { openReminderEditor(); },
    edit(btn) { openReminderEditor(store.getReminder(btn.dataset.id)); },
    suggest() {
      const backup = store.exportJSON();
      const n = store.addSuggestedReminders();
      toast(`${n} suggestion${n === 1 ? '' : 's'} added`, { action: 'Undo', onAction: () => store.importJSON(backup) });
    },
  },
};

/* ---------- Add / edit sheet ---------- */

function openReminderEditor(r = null) {
  const isNew = !r;
  const draft = { emoji: r?.emoji ?? '🔔', title: r?.title ?? '', kind: r?.kind ?? 'every', every: r?.every ?? 60, at: r?.at ?? '09:00' };

  openSheet({
    label: isNew ? 'New reminder' : 'Edit reminder',
    render: () => '<div class="sheet-inner"></div>',
    onMount(sheet, close) {
      const inner = sheet.querySelector('.sheet-inner');
      const keepTitle = () => { draft.title = inner.querySelector('#r-title')?.value ?? draft.title; };

      function paint() {
        inner.innerHTML = html`
          <div class="sheet-head">
            <button type="button" class="link-btn" data-x="cancel">Cancel</button>
            <h2>${isNew ? 'New reminder' : 'Edit reminder'}</h2>
            <button type="button" class="link-btn strong" data-x="save">${isNew ? 'Add' : 'Save'}</button>
          </div>
          <div class="field"><input id="r-title" type="text" maxlength="80" autocomplete="off" enterkeyhint="done"
            aria-label="Reminder" placeholder="e.g. Water the plants" value="${draft.title}"></div>

          <p class="form-label">Icon</p>
          <div class="emoji-grid" role="group" aria-label="Icon">
            ${EMOJIS.map(e => html`<button type="button" data-x="emoji" data-v="${e}" aria-pressed="${draft.emoji === e}">${e}</button>`)}
          </div>

          <p class="form-label">When</p>
          <div class="segmented" role="group" aria-label="Kind">
            <button type="button" data-x="kind" data-v="every" aria-pressed="${draft.kind === 'every'}">Every…</button>
            <button type="button" data-x="kind" data-v="daily" aria-pressed="${draft.kind === 'daily'}">Once a day</button>
          </div>
          ${draft.kind === 'every' ? html`
            <div class="chips" style="margin-top:12px">
              ${INTERVALS.map(m => html`<button type="button" class="chip" data-x="every" data-v="${m}" aria-pressed="${draft.every === m}">${intervalLabel(m)}</button>`)}
            </div>
            <p class="form-hint">Only during your reminder hours (${store.getSettings().remindFrom}–${store.getSettings().remindTo}).</p>` : html`
            <div class="field" style="margin-top:12px"><input id="r-at" type="time" aria-label="Time" value="${draft.at}"></div>`}

          ${!isNew ? html`<button type="button" class="btn danger block" data-x="delete">Delete reminder</button>` : ''}`;
      }

      function save() {
        keepTitle();
        draft.title = draft.title.trim();
        if (!draft.title) {
          const f = inner.querySelector('#r-title').parentElement;
          f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake');
          inner.querySelector('#r-title').focus();
          return;
        }
        if (draft.kind === 'daily') draft.at = inner.querySelector('#r-at')?.value || draft.at;
        if (isNew) { store.addReminder({ ...draft, on: true }); toast(`${draft.emoji} Reminder added`); }
        else store.updateReminder(r.id, draft);
        tick();
        close();
      }

      inner.addEventListener('click', e => {
        const b = e.target.closest('[data-x]');
        if (!b) return;
        keepTitle();
        if (draft.kind === 'daily') draft.at = inner.querySelector('#r-at')?.value || draft.at;
        const v = b.dataset.v;
        switch (b.dataset.x) {
          case 'cancel': return close();
          case 'save': return save();
          case 'emoji': draft.emoji = v; break;
          case 'kind': draft.kind = v; break;
          case 'every': draft.every = Number(v); break;
          case 'delete': {
            const backup = store.exportJSON();
            store.deleteReminder(r.id);
            close();
            tick();
            toast('Reminder deleted', { action: 'Undo', onAction: () => store.importJSON(backup) });
            return;
          }
        }
        paint();
      });
      inner.addEventListener('keydown', e => {
        if (e.key === 'Enter' && e.target.id === 'r-title' && !e.isComposing) { e.preventDefault(); save(); }
      });

      paint();
      if (isNew) setTimeout(() => inner.querySelector('#r-title')?.focus({ preventScroll: true }), 320);
    },
  });
}
