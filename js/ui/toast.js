/*
  Toasts: small messages at the bottom, optionally with an action like "Undo".
  Offering Undo instead of "Are you sure?" pop-ups keeps things fast: you only
  slow down in the rare case you actually made a mistake.
*/
import { html } from './dom.js';

let current = null;

export function toast(message, { action, onAction, duration = 4500 } = {}) {
  current?.dismiss();
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = html`<span>${message}</span>${action ? html`<button type="button">${action}</button>` : ''}`;
  root.append(el);

  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    if (current?.el === el) current = null;
    el.classList.add('out');
    setTimeout(() => el.remove(), 260);
  };
  el.querySelector('button')?.addEventListener('click', () => { dismiss(); onAction?.(); });
  timer = setTimeout(dismiss, duration);
  current = { el, dismiss };
}
