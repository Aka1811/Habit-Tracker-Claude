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
import reminders from './views/reminders.js';
import habits from './views/habits.js';
import week from './views/week.js';
import { startNudges } from './nudges.js';
import { setupPWA, isInstalled } from './pwa.js';
import { autoBackup } from './backup.js';
import { protectStorage } from './storage.js';

const views = { today, history, week, notes, quotes, reminders, habits };
// Screens that live under another tab: Notes and Quotes share "Journal", the weekly review sits in History
const TAB_OF = { notes: 'journal', quotes: 'journal', week: 'history' };
const main = document.getElementById('view');
let current = null;

const routeName = () => {
  const name = location.hash.slice(1);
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
    // The Journal tab brings you back to whichever part (Notes or Quotes) you used last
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

store.subscribe(({ quiet } = {}) => {
  applyTheme();
  if (!quiet) show();
});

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
startNudges({ route: routeName });

// Installable app + offline (sw.js), and keeping your data safe
setupPWA();
if (isInstalled()) protectStorage(); // installed apps are normally allowed to keep their data
autoBackup(); // only does something if you picked a backup folder in Settings
document.addEventListener('visibilitychange', () => { if (!document.hidden) autoBackup(); });
