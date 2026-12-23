// The done / not-done list for a finished day. Used by History and the summary.
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

const mark = status => html`<i>${status === 'done' ? icon.check : icon.x}</i>`;

export function resultsListHTML(results, { editable = false, carried = [] } = {}) {
  if (!results.length) return html`<p class="note">Nothing was planned for this day.</p>`;
  return html`
    <ul class="list">
      ${results.map(r => html`
        <li class="row result ${r.status}">
          ${editable
            ? html`<button type="button" class="status-btn" data-action="flip" data-id="${r.itemId}"
                aria-label="${r.title}: ${r.status === 'done' ? 'done' : 'not done'}. Change">${mark(r.status)}</button>`
            : html`<span class="status-ic">${mark(r.status)}</span>`}
          <div class="row-main static">
            <span class="row-title">${r.title}</span>
            <span class="row-meta">${r.type === 'habit' ? 'Repeating to-do' : 'To-do'}${carried.includes(r.itemId) ? ' · moved to the next day' : ''}</span>
            ${r.status === 'missed' && r.reason ? html`<span class="row-reason">“${r.reason}”</span>` : ''}
          </div>
        </li>`)}
    </ul>`;
}
