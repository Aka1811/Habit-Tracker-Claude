/*
  "Finish day": a full-screen deck with one card per thing in the day's plan.
  Swipe right = done, left = not done. Buttons and ← → keys work too.
  After a left swipe a panel asks (optionally) what got in the way.

  Nothing is saved until the last card, so Cancel throws the review away.
  Finished by accident? Undo on the results screen (or in the toast after
  closing it) reopens the day and brings the last card back.
  Only the top 3 cards exist in the DOM at once, which keeps it fast even with
  a long list. Their stacking uses z-index rather than DOM order, because
  moving elements around in the DOM would cancel their CSS transitions.
*/
import * as store from '../store.js';
import { affirmations } from '../affirmations.js';
import { formatLong, todayKey, scheduleText, relativeDay } from '../dates.js';
import { html, buzz } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { ringSVG, setRing } from '../ui/ring.js';
import { makeSwipeable } from '../ui/swipe.js';
import { ratingPickerHTML, markRating } from '../ui/rating.js';
import { resultsListHTML } from './results.js';
import { toast } from '../ui/toast.js';

const VISIBLE = 3;
const QUICK_REASONS = ['No time', 'Too tired', 'Forgot', 'Plans changed', "Didn't feel like it"];
const finePointer = window.matchMedia('(pointer: fine)'); // mouse, not touch

/*
  options:
    resume   { statuses, reasons, history } from an earlier run: start where it
             left off and bring the last card back (Undo after finishing)
    onCancel called if you close the deck without finishing
*/
export function openReview(key, { resume = null, onCancel = null } = {}) {
  if (document.querySelector('.review')) return;
  const queue = store.planFor(key); // [{ itemId, title, type }]
  const statuses = { ...resume?.statuses };
  const reasons = { ...resume?.reasons };
  const history = [...(resume?.history ?? [])]; // [{ entry, side }] for undo
  let index = history.length;
  let asking = null; // the plan entry we're asking a reason for
  const cards = new Map(); // itemId -> { el, swipe }
  let finished = false;

  const el = document.createElement('div');
  el.className = 'review';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Finish day');
  document.getElementById('overlay-root').append(el);
  document.body.classList.add('locked');

  const day = relativeDay(key);

  el.innerHTML = html`
    <div class="review-top">
      <button type="button" class="link-btn" data-r="cancel">Cancel</button>
      <div class="review-title"><strong>Finish ${day === 'Today' ? 'your day' : day.toLowerCase()}</strong><span>${formatLong(key)}</span></div>
      <button type="button" class="link-btn" data-r="undo" disabled>Undo</button>
    </div>
    <div class="review-progress"><i></i></div>
    <p class="review-count" aria-live="polite"></p>
    <div class="deck"></div>
    <div class="review-actions">
      <button type="button" class="round no" data-r="no" aria-label="Not done">${icon.x}</button>
      <button type="button" class="round yes" data-r="yes" aria-label="Done">${icon.check}</button>
    </div>
    <p class="hint">Swipe right if you did it, left if you didn't</p>

    <div class="reason-panel" role="dialog" aria-label="Reason" aria-hidden="true">
      <p class="reason-title">What got in the way?</p>
      <p class="reason-sub">Optional. <span data-reason-item></span></p>
      <div class="chips">${QUICK_REASONS.map(r => html`<button type="button" class="chip" data-reason="${r}">${r}</button>`)}</div>
      <div class="field"><input id="reason-input" type="text" maxlength="140" autocomplete="off" enterkeyhint="done"
        placeholder="Or write your own…" aria-label="Reason"></div>
      <div class="reason-btns">
        <button type="button" class="btn secondary" data-r="reason-skip">Skip</button>
        <button type="button" class="btn" data-r="reason-save">Save</button>
      </div>
    </div>`;

  const deck = el.querySelector('.deck');
  const panel = el.querySelector('.reason-panel');
  const input = el.querySelector('#reason-input');

  function cardHTML(entry) {
    const item = store.getItem(entry.itemId);
    return html`
      <span class="stamp yes">DONE</span><span class="stamp no">NOPE</span>
      <span class="kind ${entry.type}">${entry.type === 'habit' ? html`${icon.repeat} Repeats` : html`${icon.todo} To-do`}</span>
      <h2>${entry.title}</h2>
      <p class="meta">${entry.type === 'habit' ? (item ? scheduleText(item.days) : 'Repeating') : 'One-off'}</p>
      <p class="q">Did you do it?</p>`;
  }

  function createCard(entry, { fromSide } = {}) {
    const card = document.createElement('div');
    card.className = 'swipe-card';
    card.innerHTML = cardHTML(entry);
    const yes = card.querySelector('.stamp.yes');
    const no = card.querySelector('.stamp.no');
    const swipe = makeSwipeable(card, {
      onDrag(p) {
        // p goes from -1 (fully left) to 1 (fully right)
        yes.style.opacity = Math.max(0, p);
        no.style.opacity = Math.max(0, -p);
        card.style.setProperty('--glow', p > 0 ? 'var(--green)' : 'var(--red)');
        card.style.setProperty('--glow-o', Math.abs(p));
      },
      onSwipe: dir => decide(entry, dir === 'right' ? 'done' : 'missed', card),
    });
    if (fromSide) {
      // Undo: the card flies back in from the side it left
      const sign = fromSide === 'right' ? 1 : -1;
      card.style.transition = 'none';
      card.style.transform = `translateX(${sign * window.innerWidth}px) rotate(${sign * 20}deg)`;
    } else {
      card.classList.add('incoming');
    }
    deck.append(card);
    card.getBoundingClientRect(); // apply the start position before animating
    card.style.transition = '';
    card.style.transform = '';
    card.classList.remove('incoming');
    cards.set(entry.itemId, { el: card, swipe });
  }

  // Make sure the next few cards exist and sit at the right depth
  function sync(returnSide) {
    for (const [id, c] of cards) {
      const pos = queue.findIndex(e => e.itemId === id) - index;
      if (pos < 0 || pos >= VISIBLE) { c.el.remove(); cards.delete(id); }
    }
    for (let d = 0; d < VISIBLE && index + d < queue.length; d++) {
      const entry = queue[index + d];
      if (!cards.has(entry.itemId)) createCard(entry, { fromSide: d === 0 ? returnSide : null });
      const c = cards.get(entry.itemId).el;
      c.dataset.depth = d;
      c.style.zIndex = VISIBLE - d;
    }
    el.querySelector('[data-r="undo"]').disabled = index === 0;
    el.querySelector('.review-progress i').style.width = `${(index / Math.max(1, queue.length)) * 100}%`;
    el.querySelector('.review-count').textContent = index < queue.length ? `${index + 1} of ${queue.length}` : '';
  }

  function decide(entry, status, cardEl) {
    statuses[entry.itemId] = status;
    delete reasons[entry.itemId];
    history.push({ entry, side: status === 'done' ? 'right' : 'left' });
    buzz(status === 'done' ? 10 : 6);
    // The flying card leaves the map and removes itself after its animation
    cards.delete(entry.itemId);
    setTimeout(() => cardEl.remove(), 520);
    index++;
    sync();
    if (status === 'missed') askReason(entry);
    else if (index >= queue.length) setTimeout(finish, 380);
  }

  /* ----- Reason panel ----- */

  function askReason(entry) {
    asking = entry;
    el.querySelector('[data-reason-item]').textContent = `You didn't do “${entry.title}”.`;
    input.value = '';
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    el.classList.add('asking');
    // On a computer, jump straight into the text field. On phones we don't,
    // because the keyboard would cover the quick-reason chips.
    if (finePointer.matches) setTimeout(() => input.focus({ preventScroll: true }), 250);
  }

  function hidePanel() {
    asking = null;
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    el.classList.remove('asking');
    input.blur();
  }

  function answerReason(text) {
    if (!asking) return;
    const reason = (text ?? '').trim();
    if (reason) reasons[asking.itemId] = reason;
    hidePanel();
    if (index >= queue.length) setTimeout(finish, 300);
  }

  /* ----- Undo / finish / close ----- */

  function top() { return index < queue.length ? cards.get(queue[index].itemId) : null; }

  function undo() {
    const last = history.pop();
    if (!last || index === 0) return;
    if (asking) hidePanel();
    delete statuses[last.entry.itemId];
    delete reasons[last.entry.itemId];
    index--;
    sync(last.side);
  }

  function finish() {
    const record = store.finishDay(key, statuses, reasons);
    finished = true;
    showSummary(record);
  }

  // Undo a finished day: reopen it and go back into the deck, answers kept,
  // with the last card back on top
  function unfinish() {
    store.reopenDay(key);
    document.removeEventListener('keydown', onKey);
    el.remove();
    openReview(key, { resume: { statuses, reasons, history } });
  }

  function showSummary(record) {
    const total = record.results.length;
    const done = record.results.filter(r => r.status === 'done').length;
    const p = total ? done / total : 0;
    const headline = !total ? 'Rest day'
      : p === 1 ? 'Perfect day'
      : p >= 0.7 ? 'Great day'
      : p >= 0.4 ? 'Good effort'
      : 'Tomorrow is a new day';
    const streak = store.streaks().current;
    const extra = store.extrasOn(key).length;
    const [cheer] = affirmations(store.getState(), todayKey(), 0);
    const isToday = key === todayKey();

    el.innerHTML = html`
      <div class="summary">
        ${queue.length ? html`
          <div class="summary-top">
            <button type="button" class="link-btn" data-r="unfinish">${icon.undo} Undo</button>
          </div>` : ''}
        <div class="summary-hero">
          <div class="ring-wrap">${ringSVG(0, 148, 13)}<span class="pct">${Math.round(p * 100)}%</span></div>
          <h2>${headline}</h2>
          <p>${done} of ${total} done${extra ? ` + ${extra} extra` : ''}${record.carried.length ? ` · ${record.carried.length} to-do${record.carried.length > 1 ? 's' : ''} moved to the next day` : ''}</p>
          ${streak ? html`<p class="summary-streak">🔥 ${streak}-day streak</p>` : ''}
          ${cheer ? html`<p class="summary-cheer">${cheer.text}</p>` : ''}
        </div>
        <section class="card rate-card">
          <p class="rate-q">How was your day?</p>
          ${ratingPickerHTML(store.getRating(key))}
        </section>
        ${resultsListHTML(record.results, { carried: record.carried })}
        <div class="stack-btns">
          <button type="button" class="btn block" data-r="plan">${isToday ? 'Plan tomorrow' : 'Back to today'}</button>
        </div>
      </div>`;
    requestAnimationFrame(() => requestAnimationFrame(() => setRing(el.querySelector('.ring'), p)));
    if (p === 1) buzz([10, 60, 10]);
    el.querySelector('[data-r="plan"]').focus({ preventScroll: true });
  }

  function close() {
    document.removeEventListener('keydown', onKey);
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      if (!document.querySelector('.sheet, .review')) document.body.classList.remove('locked');
    }, 300);
    if (location.hash !== '#today') location.hash = '#today';
    window.scrollTo({ top: 0 });
    if (!finished) onCancel?.();
    else if (queue.length) {
      // One more chance after leaving the results screen
      toast('Day finished', {
        action: 'Undo',
        onAction: () => {
          if (store.getDay(key)?.finished) {
            store.reopenDay(key);
            setTimeout(() => openReview(key, { resume: { statuses, reasons, history } }), 320);
          }
        },
      });
    }
  }

  el.addEventListener('click', e => {
    const chip = e.target.closest('[data-reason]');
    if (chip) return answerReason(chip.dataset.reason);
    const rate = e.target.closest('[data-rate]');
    if (rate) {
      store.setRating(key, Number(rate.dataset.rate));
      markRating(el, store.getRating(key));
      buzz(8);
      return;
    }
    const b = e.target.closest('[data-r]');
    if (!b) return;
    switch (b.dataset.r) {
      case 'cancel': return close();
      case 'plan': return close();
      case 'undo': return undo();
      case 'unfinish': return unfinish();
      case 'reason-skip': return answerReason('');
      case 'reason-save': return answerReason(input.value);
      case 'yes': if (!asking) top()?.swipe.fling('right'); return;
      case 'no': if (!asking) top()?.swipe.fling('left'); return;
    }
  });

  function onKey(e) {
    if (asking) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); answerReason(input.value); }
      else if (e.key === 'Escape') answerReason('');
      return;
    }
    if (e.key === 'Escape') return close();
    if (!el.querySelector('.deck')) return; // summary is showing
    if (e.key === 'ArrowRight') top()?.swipe.fling('right');
    else if (e.key === 'ArrowLeft') top()?.swipe.fling('left');
    else if ((e.key === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'Backspace') { e.preventDefault(); undo(); }
  }
  document.addEventListener('keydown', onKey);

  if (!queue.length) finish(); // nothing was planned: straight to the summary
  else {
    index = Math.min(index, queue.length);
    sync();
    if (resume && history.length) undo(); // the last card flies back in
  }
}
