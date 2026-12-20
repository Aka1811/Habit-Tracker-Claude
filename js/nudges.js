/*
  The reminder engine. Every 15 seconds (and whenever you come back to the
  app) it asks the store which reminders are due, then:
    - shows a "nudge" banner at the top of whatever screen you're on,
      with one-tap Done and Later (swipe it away = Later)
    - sends a system notification if you allowed them and the app is in
      the background (only works while the app is open in a tab: a plain
      website can't wake itself up when it's closed)
    - puts a little count on the Reminders tab
  Screens that care (the Reminders tab) listen for the "reminders:tick" event.
*/
import * as store from './store.js';
import { html } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { makeSwipeable } from './ui/swipe.js';
import { buzz } from './ui/dom.js';
import { toast } from './ui/toast.js';

let getRoute = () => 'today';
let root = null;
let shownId = null;

export function startNudges({ route }) {
  getRoute = route;
  root = document.createElement('div');
  root.className = 'nudge-root';
  root.setAttribute('aria-live', 'polite');
  document.body.append(root);

  setInterval(tick, 15_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  window.addEventListener('hashchange', () => tick());
  // Hide while Finish day or a sheet is open (they add .locked to <body>)
  new MutationObserver(() => tick()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // Any real data change (Undo, import, editing a reminder…) re-checks right away
  store.subscribe(({ quiet } = {}) => { if (!quiet) tick(); });
  tick();
}

// changed = data changed (Done / Later), so listening screens should redraw
export function tick(changed = false) {
  const now = Date.now();
  const due = store.dueReminders(now);

  // Badge on the tab
  const tab = document.querySelector('.tabbar a[data-tab="reminders"]');
  if (tab) {
    if (due.length) tab.dataset.badge = due.length;
    else delete tab.dataset.badge;
  }

  // One system notification per due time, only when you're not looking at the app
  for (const r of due) {
    const at = store.nextDue(r, now).at;
    if (r.notified === at) continue;
    store.markNotified(r.id, at);
    if (document.hidden) systemNotify(r);
  }

  const hide = !due.length || getRoute() === 'reminders' || document.body.classList.contains('locked');
  if (hide) hideNudge();
  else showNudge(due[0], due.length - 1);

  window.dispatchEvent(new CustomEvent('reminders:tick', { detail: { changed, due: due.map(r => r.id).join() } }));
}

function systemNotify(r) {
  if (!store.getSettings().notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(`${r.emoji} ${r.title}`, { body: 'Tap Done in the app when you have.', tag: r.id, silent: false });
    n.onclick = () => { window.focus(); location.hash = '#reminders'; n.close(); };
  } catch { /* some browsers only allow notifications from a service worker */ }
}

/* ---------- The banner ---------- */

function nudgeHTML(r, more) {
  return html`
    <div class="nudge" data-id="${r.id}">
      <span class="nudge-emoji" aria-hidden="true">${r.emoji}</span>
      <div class="nudge-text">
        <strong>${r.title}</strong>
        <span class="nudge-more">${more ? `Reminder · ${more} more waiting` : 'Reminder'}</span>
      </div>
      <button type="button" class="nudge-later">Later</button>
      <button type="button" class="nudge-done" aria-label="Done">${icon.check}</button>
    </div>`;
}

function showNudge(r, more) {
  if (shownId === r.id) {
    // Same reminder already showing: just update the count, no new animation
    const m = root.querySelector('.nudge:not(.out) .nudge-more');
    if (m) m.textContent = more ? `Reminder · ${more} more waiting` : 'Reminder';
    return;
  }
  hideNudge();
  shownId = r.id;
  root.insertAdjacentHTML('beforeend', String(nudgeHTML(r, more)));
  const el = root.lastElementChild;
  buzz(12);

  // Swipe sideways = Later. (The text isn't a link: drags starting on links don't swipe.)
  makeSwipeable(el, { onSwipe: () => act(el, r.id, 'later', true) });
  el.querySelector('.nudge-done').addEventListener('click', () => act(el, r.id, 'done'));
  el.querySelector('.nudge-later').addEventListener('click', () => act(el, r.id, 'later'));
  // A plain tap on the text opens the Reminders tab (but not at the end of a swipe)
  el.querySelector('.nudge-text').addEventListener('click', () => {
    if (!el.classList.contains('leaving')) location.hash = '#reminders';
  });
}

function act(el, id, what, swiped = false) {
  if (el.dataset.acting) return;
  el.dataset.acting = '1';
  const r = store.getReminder(id);
  const before = store.reminderTiming(id);
  const undo = { action: 'Undo', onAction: () => { store.restoreReminderTiming(id, before); tick(true); } };
  if (what === 'done') {
    el.classList.add('is-done'); // the check pops, then it slides away
    buzz([8, 40, 8]);
    setTimeout(() => {
      leave(el); store.doneReminder(id); shownId = null; tick(true);
      toast(`${r?.emoji ?? ''} Done`.trim(), undo);
    }, 380);
  } else {
    if (!swiped) leave(el);
    else setTimeout(() => el.remove(), 450);
    store.snoozeReminder(id, 15);
    shownId = null;
    tick(true);
    toast('Snoozed for 15 minutes', undo);
  }
}

function leave(el) {
  el.classList.add('out');
  setTimeout(() => el.remove(), 400);
}

function hideNudge() {
  if (!root) return;
  root.querySelectorAll('.nudge:not(.out)').forEach(leave);
  shownId = null;
}

/* ---------- Turning system notifications on ---------- */

// Must be called from a tap (browsers only show the permission prompt then)
export async function enableNotifications() {
  if (!('Notification' in window)) return 'unsupported';
  let p = Notification.permission;
  if (p === 'default') p = await Notification.requestPermission();
  store.setNotify(p === 'granted');
  return p;
}
