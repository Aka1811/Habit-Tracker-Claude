/*
  Swipe gesture for the finish-day cards.

  Pointer Events (pointerdown/move/up) are one API for mouse, touch and pen,
  so we write the gesture once instead of separate touch and mouse code.
  setPointerCapture keeps sending moves to the card even if your finger leaves it.

  While dragging we turn off CSS transitions so the card sticks to your finger.
  On release we turn them back on: either it springs back (didn't go far enough)
  or flies off-screen. A quick flick counts even if the distance is short,
  which is what makes it feel natural.
*/

export function makeSwipeable(card, { onDrag, onSwipe }) {
  const THRESHOLD = 0.32; // share of the card width you must drag
  let pointerId = null;
  let startX = 0, startY = 0, dx = 0, dy = 0;
  let lastX = 0, lastT = 0, velocity = 0;
  let done = false;

  const width = () => card.offsetWidth || 320;

  function position(x, y) {
    card.style.transform = `translate(${x}px, ${y}px) rotate(${x * 0.05}deg)`;
    onDrag?.(Math.max(-1, Math.min(1, x / (width() * THRESHOLD))));
  }

  card.addEventListener('pointerdown', e => {
    if (done || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('button, a, input, textarea')) return; // let controls inside work normally
    pointerId = e.pointerId;
    startX = lastX = e.clientX;
    startY = e.clientY;
    lastT = e.timeStamp;
    dx = dy = velocity = 0;
    try { card.setPointerCapture(pointerId); } catch {}
    card.style.transition = 'none';
    card.classList.add('grabbing');
  });

  card.addEventListener('pointermove', e => {
    if (e.pointerId !== pointerId) return;
    dx = e.clientX - startX;
    dy = (e.clientY - startY) * 0.35; // vertical movement is damped
    const dt = e.timeStamp - lastT;
    if (dt > 0) velocity = 0.7 * ((e.clientX - lastX) / dt) + 0.3 * velocity;
    lastX = e.clientX;
    lastT = e.timeStamp;
    position(dx, dy);
  });

  function release(e) {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    card.classList.remove('grabbing');
    const far = Math.abs(dx) > width() * THRESHOLD;
    const flick = Math.abs(velocity) > 0.55 && Math.abs(dx) > 24 && Math.sign(velocity) === Math.sign(dx);
    if (far || flick) {
      fling(dx > 0 ? 'right' : 'left');
    } else {
      card.style.transition = 'transform .55s var(--ease-spring)';
      card.style.transform = '';
      onDrag?.(0);
    }
  }
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);

  // Also used by the ✓ / ✕ buttons and arrow keys
  function fling(direction) {
    if (done) return;
    done = true;
    const sign = direction === 'right' ? 1 : -1;
    const distance = window.innerWidth / 2 + width() * 1.2;
    card.classList.add('leaving');
    card.style.transition = 'transform .5s cubic-bezier(.2, .8, .3, 1), opacity .5s';
    card.style.transform = `translate(${sign * distance}px, ${dy + 30}px) rotate(${sign * 24}deg)`;
    card.style.opacity = '0';
    onDrag?.(sign);
    onSwipe(direction);
  }

  return { fling };
}
