// The 1–5 day rating: labels, colors and the row of buttons used to pick one.
import { html } from './dom.js';

export const RATINGS = [
  { n: 1, label: 'Awful', color: 'var(--red)' },
  { n: 2, label: 'Bad', color: 'var(--orange)' },
  { n: 3, label: 'Okay', color: 'var(--yellow)' },
  { n: 4, label: 'Good', color: 'var(--lime)' },
  { n: 5, label: 'Great', color: 'var(--green)' },
];

export const ratingInfo = n => RATINGS.find(r => r.n === n);

// attr: the data-* attribute that marks the buttons, so each screen can listen for it
export function ratingPickerHTML(current, attr = 'data-rate') {
  return html`
    <div class="rater" role="radiogroup" aria-label="Rate the day">
      ${RATINGS.map(r => html`
        <button type="button" class="rate-btn ${current === r.n ? 'on' : ''}" style="--c:${r.color}"
          ${attr === 'data-rate' ? html`data-rate="${r.n}"` : html`data-action="rate" data-rate="${r.n}"`}
          role="radio" aria-checked="${current === r.n}" aria-label="${r.n}: ${r.label}">
          <b>${r.n}</b><span>${r.label}</span>
        </button>`)}
    </div>`;
}

// Update a picker in place (no redraw), so the tap animation plays
export function markRating(root, n) {
  root.querySelectorAll('.rate-btn').forEach(b => {
    const on = Number(b.dataset.rate) === n;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on);
  });
}
