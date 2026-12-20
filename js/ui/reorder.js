/*
  Drag-to-reorder for lists. Grab a row by its handle (≡) and move it.

  We never move DOM elements while dragging. We measure every row once, then
  only *translate* them (transform is cheap and smooth). When you let go we hand
  the new order of ids to onReorder, the store saves it, and the list redraws.

  Keyboard: focus a handle and press ↑ / ↓.
*/

export function enableReorder(list, onReorder) {
  const rowsOf = () => [...list.querySelectorAll(':scope > [data-id]')];

  list.addEventListener('pointerdown', e => {
    const handle = e.target.closest('.handle');
    if (!handle || !list.contains(handle)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rows = rowsOf();
    const row = handle.closest('[data-id]');
    if (rows.length < 2 || !row) return;

    e.preventDefault();
    try { handle.setPointerCapture(e.pointerId); } catch {}

    const from = rows.indexOf(row);
    const rects = rows.map(r => r.getBoundingClientRect());
    const height = rects[from].height;
    const startY = e.clientY;
    const minDy = rects[0].top - rects[from].top;
    const maxDy = rects.at(-1).bottom - rects[from].bottom;
    let to = from;

    list.classList.add('reordering');
    row.classList.add('dragging');

    function move(ev) {
      const dy = Math.min(maxDy, Math.max(minDy, ev.clientY - startY));
      row.style.transform = `translateY(${dy}px)`;
      const center = rects[from].top + height / 2 + dy;

      // New index = how many other rows have their middle above our middle
      to = rects.filter((r, i) => i !== from && center > r.top + r.height / 2).length;

      rows.forEach((r, i) => {
        if (i === from) return;
        let shift = 0;
        if (from < to && i > from && i <= to) shift = -height;
        if (from > to && i >= to && i < from) shift = height;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    }

    function up() {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);

      // Glide the dragged row into its new slot before saving
      let target = 0;
      if (to > from) for (let i = from + 1; i <= to; i++) target += rects[i].height;
      else for (let i = to; i < from; i++) target -= rects[i].height;
      row.style.transition = 'transform .2s var(--ease-out), scale .2s';
      row.style.transform = `translateY(${target}px)`;

      setTimeout(() => {
        list.classList.remove('reordering');
        row.classList.remove('dragging');
        rows.forEach(r => { r.style.transform = ''; r.style.transition = ''; });
        if (to !== from) {
          const ids = rows.map(r => r.dataset.id);
          ids.splice(to, 0, ids.splice(from, 1)[0]);
          onReorder(ids);
        }
      }, 200);
    }

    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });

  list.addEventListener('keydown', e => {
    if (!e.target.classList?.contains('handle')) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const ids = rowsOf().map(r => r.dataset.id);
    const id = e.target.closest('[data-id]').dataset.id;
    const from = ids.indexOf(id);
    const to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    onReorder(ids);
    // The list was redrawn, so find the handle again and keep focus on it
    document.querySelector(`[data-id="${CSS.escape(id)}"] .handle`)?.focus();
  });
}
