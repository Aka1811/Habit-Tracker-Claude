/*
  Bottom sheet (a centred dialog on desktop). Used for every form.

  openSheet({ label, render, onMount, onClose }) returns a close() function.
  - render()  -> the HTML inside the sheet
  - onMount(sheetEl, close) -> hook up buttons and inputs
  On phones you can drag the sheet down by its top to dismiss it.
*/
import { html } from './dom.js';

const phone = window.matchMedia('(max-width: 699px)');

export function openSheet({ label = 'Dialog', render, onMount, onClose }) {
  const root = document.getElementById('overlay-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', label);
  sheet.innerHTML = `<div class="grabber" aria-hidden="true"></div>${render()}`;

  const returnFocus = document.activeElement;
  root.append(backdrop, sheet);
  document.body.classList.add('locked');

  // Read layout once so the browser applies the starting position,
  // then add .open so the CSS transition animates to the final one.
  sheet.getBoundingClientRect();
  backdrop.classList.add('open');
  sheet.classList.add('open');

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    backdrop.classList.remove('open');
    sheet.classList.remove('open');
    sheet.style.transform = '';
    sheet.style.transition = '';
    setTimeout(() => {
      backdrop.remove();
      sheet.remove();
      if (!document.querySelector('.sheet, .review')) document.body.classList.remove('locked');
      returnFocus?.focus?.({ preventScroll: true });
      onClose?.();
    }, 380);
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', close);
  enableDragToDismiss(sheet, close);

  onMount?.(sheet, close);
  return close;
}

function enableDragToDismiss(sheet, close) {
  sheet.addEventListener('pointerdown', e => {
    if (!phone.matches) return;
    const zone = e.target.closest('.grabber, .sheet-head');
    if (!zone || e.target.closest('button, input')) return;
    const startY = e.clientY;
    const startT = e.timeStamp;
    let dy = 0;
    sheet.style.transition = 'none';
    zone.setPointerCapture(e.pointerId);

    const move = ev => {
      dy = Math.max(0, ev.clientY - startY);
      sheet.style.transform = `translateY(${dy}px)`;
    };
    const up = ev => {
      zone.removeEventListener('pointermove', move);
      zone.removeEventListener('pointerup', up);
      zone.removeEventListener('pointercancel', up);
      const speed = dy / Math.max(1, ev.timeStamp - startT); // px per ms
      sheet.style.transition = '';
      if (dy > 120 || speed > 0.6) close();
      else sheet.style.transform = '';
    };
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', up);
    zone.addEventListener('pointercancel', up);
  });
}

// A friendly replacement for window.confirm(). Resolves to true or false.
export function confirmSheet({ title, message = '', confirmLabel = 'Confirm', danger = false }) {
  return new Promise(resolve => {
    let answer = false;
    openSheet({
      label: title,
      render: () => String(html`
        <div class="confirm">
          <h2>${title}</h2>
          ${message ? html`<p>${message}</p>` : ''}
          <button type="button" class="btn block ${danger ? 'danger-solid' : ''}" data-ok>${confirmLabel}</button>
          <button type="button" class="btn secondary block" data-cancel>Cancel</button>
        </div>`),
      onMount(el, close) {
        el.querySelector('[data-ok]').addEventListener('click', () => { answer = true; close(); });
        el.querySelector('[data-cancel]').addEventListener('click', close);
        el.querySelector('[data-cancel]').focus();
      },
      onClose: () => resolve(answer),
    });
  });
}
