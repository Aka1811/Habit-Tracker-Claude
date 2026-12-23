/*
  Today: the heart of the app. It shows one of three states for the "active
  day" (today, or tomorrow once today is finished):

    planning  -> editable list + "Finish planning"
    locked    -> read-only list + "Finish day" (only on the day itself)
    ready     -> tomorrow is planned and locked; see you tomorrow

  Keeping this as a small state machine (one function per state) makes the
  daily cycle easy to follow and hard to get into a weird in-between state.
*/
import * as store from '../store.js';
import { todayKey, formatLong, relativeDay } from '../dates.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { ringSVG } from '../ui/ring.js';
import { toast } from '../ui/toast.js';
import { makeSwipeable } from '../ui/swipe.js';
import { ratingInfo } from '../ui/rating.js';
import { planListHTML, lockedListHTML, planActions, mountLists, handleQuickAdd } from './dayList.js';
import { openReview } from './review.js';
import { openWeek } from './week.js';
import { backupNow, backupToast, lastBackupText } from '../backup.js';
import { weekToReview, weekSummary } from '../insights.js';
import { affirmations, honestLines } from '../affirmations.js';

/* ---------- Gentle cards: weekly review, backup ---------- */

function tipCardsHTML() {
  const today = todayKey();
  const cards = [];

  const week = weekToReview(today);
  if (week && store.getSettings().weekSeen !== week) {
    const w = weekSummary(store.getState(), week, today);
    if (w.total) {
      cards.push(html`
        <section class="card tip-card week-tip">
          <span class="tip-ic">${icon.chart}</span>
          <div class="tip-text"><strong>Your week in review</strong><span>${Math.round(w.rate * 100)}% done${w.rating ? `, mood ${w.rating.toFixed(1)}` : ''}. See what stood out.</span></div>
          <div class="tip-btns">
            <button type="button" class="tip-x" data-action="week-dismiss" aria-label="Dismiss">${icon.x}</button>
            <button type="button" class="btn" data-action="week-open">Open</button>
          </div>
        </section>`);
    }
  }

  if (store.backupDue()) {
    const last = lastBackupText();
    cards.push(html`
      <section class="card tip-card backup-tip">
        <span class="tip-ic">${icon.shield}</span>
        <div class="tip-text"><strong>Back up your data</strong><span>${last === 'never' ? 'You haven’t saved a copy yet.' : `Your last backup was ${last}.`} Takes one tap.</span></div>
        <div class="tip-btns">
          <button type="button" class="link-btn" data-action="backup-later">Later</button>
          <button type="button" class="btn" data-action="backup-now">Back up</button>
        </div>
      </section>`);
  }
  return cards[0] ? String(cards[0]) : ''; // one at a time, so your plan stays near the top
}

// Fold a card away smoothly, then update
function dismissCard(btn, then) {
  const card = btn.closest('.tip-card');
  if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) { then(); return; }
  card.style.height = `${card.offsetHeight}px`;
  card.getBoundingClientRect();
  card.classList.add('leaving');
  card.style.height = '0px';
  setTimeout(then, 320);
}

/* ---------- Quote bubble (quotes + affirmations) ---------- */

/*
  The quotes loop: each one stays for a few seconds (the thin bar at the
  bottom fills up), then the next slides in. The order is shuffled, and every
  quote is shown once before the list reshuffles and starts over.
  Affirmations ("You got 14 things done this week") take turns with them: one
  first, then one after every two quotes. Swiping skips ahead. The CSS pauses the bar while you hover or hold the
  bubble, or while a sheet or Finish day is open.
*/
let quoteId = null; // remembered between redraws, so the quote doesn't jump
let queue = [];     // ids still to show in this round
const shown = new Map(); // affirmation id → how often it came up since you opened the app

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Affirmations and honest lines, taking turns: good, honest, good, honest…
function cheers() {
  const good = affirmations(store.getState(), todayKey(), store.streaks().current);
  const honest = honestLines(store.getState(), todayKey());
  const mixed = [];
  while (good.length || honest.length) mixed.push(...good.splice(0, 1), ...honest.splice(0, 1));
  return mixed;
}
// Everything the bubble can show. An affirmation's or honest line's id starts with "aff:".
const bubbles = () => [...cheers(), ...store.quotes()];

function newRound() {
  const quotes = shuffle(store.quotes().map(q => q.id));
  // The most important affirmation leads; ones you've already seen go last
  const kind = cheers().map(a => a.id).sort((a, b) => (shown.get(a) ?? 0) - (shown.get(b) ?? 0));
  if (!quotes.length) return kind;
  const round = [];
  while (quotes.length) round.push(...kind.splice(0, 1), ...quotes.splice(0, 2));
  return round;
}

function nextQuoteId() {
  const ids = bubbles().map(q => q.id);
  queue = queue.filter(id => ids.includes(id)); // forget deleted quotes
  if (!queue.length) {
    // New round; if the one on screen came up first, move it to the end
    queue = newRound();
    if (queue.length > 1 && queue[0] === quoteId) queue.push(queue.shift());
  }
  const id = queue.shift() ?? ids[0] ?? null;
  if (id?.startsWith('aff:')) shown.set(id, (shown.get(id) ?? 0) + 1);
  return id;
}

const findBubble = id => bubbles().find(q => q.id === id);

function currentQuote() {
  if (!findBubble(quoteId)) quoteId = nextQuoteId();
  return findBubble(quoteId);
}

function bubbleHTML(q) {
  const many = bubbles().length > 1;
  const kind = q.id.startsWith('aff:');
  return html`
    <figure class="quote-bubble ${q.honest ? 'honest' : kind ? 'cheer' : ''}" tabindex="0" aria-label="${q.honest ? 'Look into this' : kind ? 'Well done' : 'Quote'}. Swipe it, or press Enter, to see another.">
      <span class="qmark" aria-hidden="true">${q.honest ? icon.flag : kind ? icon.sparkle : '“'}</span>
      <blockquote>${q.text}</blockquote>
      ${q.author ? html`<figcaption>${q.author}</figcaption>` : ''}
      ${many ? html`<span class="quote-hint">Swipe for another</span><span class="quote-timer" aria-hidden="true"><i></i></span>` : ''}
    </figure>`;
}

function quoteHTML() {
  const q = currentQuote();
  if (!q) return html`<a class="quote-empty" href="#quotes">${icon.quote} Add some quotes and one will show up here</a>`;
  return html`<div class="quote-wrap">${bubbleHTML(q)}</div>`;
}

// Make the bubble as tall as the longest quote (up to a limit), so the list
// below doesn't jump up and down every time the loop moves on.
function reserveQuoteHeight(root) {
  const wrap = root.querySelector('.quote-wrap');
  if (!wrap || bubbles().length < 2) return;
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:0;right:0;top:0;visibility:hidden;pointer-events:none';
  probe.innerHTML = bubbles().map(q => String(bubbleHTML(q))).join('');
  wrap.append(probe);
  const tallest = Math.max(...[...probe.children].map(c => c.offsetHeight));
  probe.remove();
  wrap.style.minHeight = `${Math.min(tallest, 230)}px`;
}

// Swiping (or the timer running out) sends the bubble away and slides the next one in
function mountQuote(root) {
  const wrap = root.querySelector('.quote-wrap');
  const bubble = wrap?.querySelector('.quote-bubble:not(.leaving)');
  if (!bubble || bubbles().length < 2) return;
  const swipe = makeSwipeable(bubble, {
    onSwipe(dir) {
      // A softer exit than the finish-day cards: slide a little and fade
      const sign = dir === 'right' ? 1 : -1;
      bubble.style.transition = 'transform .4s var(--ease-out), opacity .3s';
      bubble.style.transform = `translateX(${sign * 90}px) rotate(${sign * 4}deg) scale(.96)`;

      quoteId = nextQuoteId();
      const holder = document.createElement('div');
      holder.innerHTML = bubbleHTML(findBubble(quoteId));
      const next = holder.firstElementChild;

      // Quotes have different lengths: grow/shrink the space smoothly
      const before = wrap.offsetHeight;
      next.classList.add('incoming', dir === 'right' ? 'from-left' : 'from-right');
      wrap.append(next);
      const after = next.offsetHeight;
      wrap.style.height = `${before}px`;
      wrap.getBoundingClientRect(); // start from the old height and the incoming position
      wrap.style.height = `${after}px`;
      next.classList.remove('incoming', 'from-left', 'from-right');
      setTimeout(() => { bubble.remove(); wrap.style.height = ''; }, 450);
      mountQuote(root);
    },
  });
  // The timer bar finishing is what moves the loop along
  bubble.querySelector('.quote-timer i')?.addEventListener('animationend', () => swipe.fling('left'));
  bubble.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); swipe.fling('left'); }
  });
}

function header(key, { add = false } = {}) {
  return html`
    <header class="top">
      <div><p class="eyebrow">${formatLong(key)}</p><h1>${key === todayKey() ? 'Today' : 'Tomorrow'}</h1></div>
      ${add ? html`<button type="button" class="icon-btn" data-action="new" aria-label="Add a to-do">${icon.plus}</button>` : ''}
    </header>`;
}

function pendingHTML(pending) {
  const first = pending[0];
  const text = pending.length === 1
    ? html`<strong>You didn't finish ${relativeDay(first) === 'Yesterday' ? 'yesterday' : relativeDay(first)}</strong>Review it so your history stays accurate.`
    : html`<strong>${pending.length} days weren't finished</strong>Review them one by one, or skip them.`;
  return html`
    <div class="banner" role="status">
      <p>${text}</p>
      <div class="btns">
        <button type="button" class="link-btn" data-action="skip-pending">Skip</button>
        <button type="button" class="btn" data-action="review-pending">Review</button>
      </div>
    </div>`;
}

// Small card with today's result, shown while you plan or wait for tomorrow
function todayResultHTML() {
  const { done, total } = store.dayStats(todayKey());
  const p = total ? done / total : 0;
  const rating = ratingInfo(store.getRating(todayKey()));
  const streak = store.streaks().current;
  return html`
    <section class="card mini-result">
      <div class="ring-wrap">${ringSVG(p, 44, 5)}</div>
      <div class="text">
        <p class="mini-title">Today: ${done} of ${total} done${rating ? html` · <span style="color:${rating.color}">${rating.label}</span>` : ''}</p>
        ${streak ? html`<span class="mini-streak">🔥 ${streak}-day streak</span> · ` : ''}<a href="#history" class="mini-link">History</a>
      </div>
      <button type="button" class="link-btn" data-action="reopen-today">Redo</button>
    </section>`;
}

function planningHTML(key) {
  const isToday = key === todayKey();
  return html`
    ${header(key, { add: true })}
    ${isToday ? '' : todayResultHTML()}
    <div class="status-line planning">${icon.flag}<span>Planning ${isToday ? 'today' : 'tomorrow'}</span></div>
    <p class="lead">${store.habits().length ? 'To-dos that repeat are already here. ' : ''}Add your to-dos, put everything in order, then lock the plan.
      You won't be able to change it after that.</p>
    ${planListHTML(key)}
    <div class="finish-bar"><div>
      <button type="button" class="btn block" data-action="lock">${icon.lock} Finish planning</button>
    </div></div>`;
}

function lockedTodayHTML(key) {
  const { total } = store.dayStats(key);
  const { current } = store.streaks();
  return html`
    ${header(key)}
    <section class="card plan-card">
      <div class="text">
        <p class="big">${total ? `${total} thing${total === 1 ? '' : 's'} planned` : 'Rest day'}</p>
        <p class="small">${icon.lock} Your plan is locked. Mark what you did when you finish the day.</p>
      </div>
      ${current ? html`<div class="streak" title="Days in a row you finished"><strong>${current}</strong><span>day streak</span></div>` : ''}
    </section>
    ${lockedListHTML(key)}
    <div class="stack-btns">
      <button type="button" class="link-btn undo-link" data-action="unlock">${icon.undo} Undo, back to planning</button>
    </div>
    <div class="finish-bar"><div>
      <button type="button" class="btn block" data-action="finish">Finish day</button>
    </div></div>`;
}

function readyHTML(key) {
  return html`
    ${header(key)}
    ${todayResultHTML()}
    <div class="status-line ready">${icon.lock}<span>Tomorrow is planned</span></div>
    <p class="lead">This is your list for tomorrow. It stays exactly like this until you finish that day.</p>
    ${lockedListHTML(key)}
    <div class="stack-btns">
      <button type="button" class="link-btn" data-action="unlock">Edit tomorrow's plan</button>
    </div>`;
}

export default {
  title: 'Today',

  render(el) {
    const key = store.activeDay();
    const pending = store.pendingDays();
    const state = !store.isPlanned(key) ? 'planning' : key === todayKey() ? 'locked' : 'ready';

    el.innerHTML = html`
      ${pending.length ? pendingHTML(pending) : ''}
      ${state === 'planning' ? planningHTML(key) : state === 'locked' ? lockedTodayHTML(key) : readyHTML(key)}`;

    // Put the banner, the quote and any tip cards under the title
    const top = el.querySelector('.top');
    top.insertAdjacentHTML('afterend', String(quoteHTML()) + tipCardsHTML());
    const banner = el.querySelector('.banner');
    if (banner) top.after(banner);
    reserveQuoteHeight(el);
    mountQuote(el);
    if (state === 'planning') mountLists(el);
  },

  actions: {
    ...planActions(() => store.activeDay()),
    lock() {
      const key = store.activeDay();
      store.lockPlan(key);
      window.scrollTo({ top: 0 });
      // The locked screen also keeps an Undo link until the day is finished
      toast(key === todayKey() ? 'Plan locked. Have a good day!' : 'Tomorrow is planned. Good night!', {
        action: 'Undo',
        onAction: () => store.unlockPlan(key),
      });
    },
    unlock() { store.unlockPlan(store.activeDay()); },
    'week-open'() { openWeek(weekToReview(todayKey())); },
    'week-dismiss'(btn) {
      store.markWeekSeen(weekToReview(todayKey()));
      dismissCard(btn, () => this.rerender());
    },
    async 'backup-now'(btn) {
      try {
        const res = await backupNow();
        if (!res) return; // share sheet closed
        toast(backupToast(res));
        dismissCard(btn, () => this.rerender());
      } catch (err) {
        toast(`Backup failed: ${err.message}`);
      }
    },
    'backup-later'(btn) {
      dismissCard(btn, () => store.snoozeBackup(3));
      toast('I’ll remind you again in 3 days');
    },
    finish() { openReview(todayKey()); },
    'reopen-today'() {
      const backup = store.exportJSON();
      store.reopenDay(todayKey());
      toast('Today reopened. Finish it again when you’re ready.', {
        action: 'Undo',
        onAction: () => store.importJSON(backup),
      });
    },
    'review-pending'() {
      const [first] = store.pendingDays();
      if (first) openReview(first);
    },
    'skip-pending'() {
      const pending = store.pendingDays();
      const backup = store.exportJSON();
      store.skipDays(pending);
      toast(pending.length > 1 ? `Skipped ${pending.length} days` : 'Day skipped', {
        action: 'Undo',
        onAction: () => store.importJSON(backup),
      });
    },
  },

  onKeydown(e) { handleQuickAdd(e, store.activeDay()); },
};
