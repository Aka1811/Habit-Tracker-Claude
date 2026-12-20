/*
  Journal: the tab that holds Notes and Quotes. Both stay their own screens
  (#notes and #quotes, so links keep working); this draws the shared top:
  the "Journal" title and the Notes | Quotes switch.
*/
import { html } from '../ui/dom.js';

export function journalTop(active, eyebrow, extra = '') {
  return html`
    <header class="top">
      <div><p class="eyebrow">${eyebrow}</p><h1>Journal</h1></div>
      ${extra}
    </header>
    <nav class="segmented journal-seg" aria-label="Journal sections">
      <a href="#notes" ${active === 'notes' ? 'aria-current="page"' : ''}>Notes</a>
      <a href="#quotes" ${active === 'quotes' ? 'aria-current="page"' : ''}>Quotes</a>
    </nav>`;
}
