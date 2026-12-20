/*
  A tiny templating helper.

  We build screens with template strings because they read like HTML. The danger:
  if you type a habit called "<img src=x onerror=alert(1)>", plain string-building
  would run it as code. html`` escapes every value automatically; only things
  wrapped in raw() (our own trusted markup, like icons) go in unescaped.
*/

class Raw {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

export const raw = value => new Raw(value);

export function esc(value) {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// null/undefined print nothing; true/false print as text, which is what
// attributes like aria-pressed="${isOn}" need.
function format(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(format).join('');
  if (value instanceof Raw) return value.value;
  return esc(value);
}

// Usage: html`<p>${userText}</p>` -> safe markup you can nest inside other html``
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += format(v) + strings[i + 1]; });
  return raw(out);
}

// A short buzz on phones that support it (Android). Silently does nothing elsewhere.
export function buzz(ms = 8) {
  try { navigator.vibrate?.(ms); } catch {}
}

// Restarts a CSS animation class (removing and re-adding it alone does nothing)
export function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // forces the browser to notice the removal
  el.classList.add(cls);
}
