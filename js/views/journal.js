/*
  Journal: the tab that holds Notes, Quotes and Hacks. Each stays its own
  screen (#notes, #quotes, #hacks, so links keep working); this draws the shared top:
  the "Journal" title and the Notes | Quotes | Hacks switch.
*/
import { html } from '../ui/dom.js';

export function journalTop(active, eyebrow, extra = '') {
  return html`
    <header class="top">
      <div><p class="eyebrow">${eyebrow}</p><h1>Journal</h1></div>
      ${extra}
    </header>
    <nav class="segmented journal-seg" aria-label="Journal sections">
      <a href="#notes" aria-current="${active === 'notes' ? 'page' : 'false'}">Notes</a>
      <a href="#quotes" aria-current="${active === 'quotes' ? 'page' : 'false'}">Quotes</a>
      <a href="#hacks" aria-current="${active === 'hacks' ? 'page' : 'false'}">Hacks</a>
    </nav>`;
}
