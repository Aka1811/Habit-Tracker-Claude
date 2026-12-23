/*
  Entry point: picks the screen from the URL hash, draws it, and redraws it
  whenever the store says data changed.

  Why the hash (#today, #history…)? It changes the URL without reloading the
  page, so the browser Back button and bookmarks work, with no server needed.

  Why one click listener on <main> instead of one per button? Screens redraw
  often, and listeners on old buttons would be lost each time. A single
  listener on the container that checks `data-action` ("event delegation")
  survives every redraw.
*/
import * as store from './store.js';
import today from './views/today.js';
import history from './views/history.js';
import notes from './views/notes.js';
import quotes from './views/quotes.js';
import hacks from './views/hacks.js';
import remember from './views/remember.js';
import habits from './views/habits.js';
import extra from './views/extra.js';
import settings from './views/settings.js';
import week from './views/week.js';
import { setupPWA, isInstalled } from './pwa.js';
import { autoBackup, backupNow, backupToast } from './backup.js';
import { protectStorage, savedSize } from './storage.js';
import { toast } from './ui/toast.js';

const views = { today, history, week, notes, quotes, hacks, remember, habits, extra, settings };
// Old addresses that still work (bookmarks, app shortcuts)
const MOVED = { reminders: 'remember', ideas: 'remember', later: 'extra' };
// Screens that live under another tab: Notes, Quotes and Hacks share "Journal", and so on
const TAB_OF = { notes: 'journal', quotes: 'journal', hacks: 'journal', week: 'history', extra: 'habits', settings: 'habits' };
const main = document.getElementById('view');
let current = null;

const routeName = () => {
  const hash = location.hash.slice(1);
  const name = MOVED[hash] ?? hash;
  return views[name] ? name : 'today';
};

function show() {
  const name = routeName();
  const view = views[name];
  const changed = name !== current;
  if (changed && current) views[current].leave?.();
  current = name;

  view.rerender = () => view.render(main);
  view.render(main);

  if (changed) {
    main.classList.remove('enter');
    void main.offsetWidth; // restart the entrance animation
    main.classList.add('enter');
    window.scrollTo(0, 0);
    document.title = `${view.title} · Habit Tracker`;
    const tab = TAB_OF[name] ?? name;
    document.querySelectorAll('.tabbar a').forEach(a => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    // The Journal tab brings you back to whichever part (Notes, Quotes or Hacks) you used last
    if (tab === 'journal') document.querySelector('.tabbar a[data-tab="journal"]').href = `#${name}`;
  }
}

// "By time": light from 07:00 until 17:00, dark the rest of the day
const timeTheme = (h = new Date().getHours()) => (h >= 7 && h < 17 ? 'light' : 'dark');

function applyTheme() {
  const theme = store.getSettings().theme;
  const root = document.documentElement;
  const want = theme === 'time' ? timeTheme() : theme === 'light' || theme === 'dark' ? theme : null;
  if (want === (root.dataset.theme ?? null)) return;
  // Fade the switch instead of snapping (skipped on the first paint, nothing to fade from)
  root.classList.add('theme-fade');
  if (want) root.dataset.theme = want;
  else delete root.dataset.theme;
  clearTimeout(applyTheme.t);
  applyTheme.t = setTimeout(() => root.classList.remove('theme-fade'), 700);
}

main.addEventListener('click', e => {
  const target = e.target.closest('[data-action]');
  if (!target || !main.contains(target)) return;
  const view = views[current];
  const fn = view.actions?.[target.dataset.action];
  if (!fn) return;
  e.preventDefault();
  fn.call(view, target, e);
});
main.addEventListener('keydown', e => views[current].onKeydown?.(e));
main.addEventListener('input', e => views[current].onInput?.(e));
main.addEventListener('change', e => views[current].onChange?.(e));

// Tapping the tab you're already on scrolls back to the top
// (or, from the weekly review, goes back up to History)
document.querySelector('.tabbar').addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a || a.dataset.tab !== (TAB_OF[current] ?? current)) return;
  if (current === 'week') return; // the link's own #history takes you back
  if (a.getAttribute('href') === `#${current}`) window.scrollTo({ top: 0, behavior: 'smooth' });
});

window.addEventListener('hashchange', show);

store.subscribe(({ quiet, saved } = {}) => {
  applyTheme();
  if (!quiet) show();
  storageWarning(saved);
});

/*
  Browsers give a site about 5 MB. Normal use takes roughly 0.5 MB a year, so
  this should take many years, but if it ever happens, say so instead of
  silently not saving: warn when it's nearly full, and loudly when a save fails.
*/
const NEARLY_FULL = 4 * 1024 * 1024;
let warnedAt = 0;
function storageWarning(saved) {
  const full = saved === false;
  if (!full && savedSize() < NEARLY_FULL) return;
  if (Date.now() - warnedAt < (full ? 60_000 : 6 * 3600_000)) return; // don't nag
  warnedAt = Date.now();
  toast(full
    ? 'Storage is full, so your latest change wasn’t saved. Back up now so nothing is lost.'
    : 'Storage is almost full. Back up your data to keep it safe.', {
    action: 'Back up',
    duration: 12_000,
    onAction: async () => {
      try { const res = await backupNow(); if (res) toast(backupToast(res)); }
      catch (err) { toast(`Backup failed: ${err.message}`); }
    },
  });
}

// Let screens save anything half-typed when you close or hide the page
window.addEventListener('pagehide', () => views[current]?.leave?.());
document.addEventListener('visibilitychange', () => { if (document.hidden) views[current]?.flush?.(); });

// If the app was left open overnight, "today" has changed: redraw on return.
let lastDay = new Date().toDateString();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const now = new Date().toDateString();
  if (now !== lastDay) { lastDay = now; show(); }
});

// With the "By time" theme, check the clock every minute (and when you come back to the app)
setInterval(applyTheme, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme(); });

applyTheme();
show();

// Installable app + offline (sw.js), and keeping your data safe
// (Not in the simulated-year demo, tests/simulation.html, which runs on in-memory data)
if (!globalThis.__HT_TEST__) {
  setupPWA();
  if (isInstalled()) protectStorage(); // installed apps are normally allowed to keep their data
  autoBackup(); // only does something if you picked a backup folder in Settings
  document.addEventListener('visibilitychange', () => { if (!document.hidden) autoBackup(); });
}
