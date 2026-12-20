/*
  A tiny test runner, so the tests need nothing installed.

      test('adds two days', () => { eq(addDays('2026-12-30', 2), '2027-01-01'); });

  Open http://localhost:5500/tests/ to run everything. Each test runs on its
  own; one failing test doesn't stop the others.
*/
const tests = [];
let group = '';

export function describe(name, fn) { group = name; fn(); group = ''; }
export function test(name, fn) { tests.push({ group, name, fn }); }

class AssertionError extends Error {}
const show = v => (typeof v === 'string' ? `"${v}"` : JSON.stringify(v));

export function eq(actual, expected, msg = '') {
  if (!Object.is(actual, expected)) throw new AssertionError(`${msg ? `${msg}: ` : ''}expected ${show(expected)}, got ${show(actual)}`);
}
export function deep(actual, expected, msg = '') {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new AssertionError(`${msg ? `${msg}: ` : ''}expected ${b}, got ${a}`);
}
export function ok(value, msg = 'expected a true value') {
  if (!value) throw new AssertionError(`${msg} (got ${show(value)})`);
}
export function near(actual, expected, tolerance = 1e-9, msg = '') {
  if (Math.abs(actual - expected) > tolerance) throw new AssertionError(`${msg ? `${msg}: ` : ''}expected ≈${expected}, got ${actual}`);
}
export function throws(fn, msg = 'expected it to throw') {
  try { fn(); } catch { return; }
  throw new AssertionError(msg);
}

export async function run(root) {
  const results = [];
  for (const t of tests) {
    const started = performance.now();
    try {
      await t.fn();
      results.push({ ...t, pass: true, ms: performance.now() - started });
    } catch (err) {
      results.push({ ...t, pass: false, error: err instanceof AssertionError ? err.message : `${err.name}: ${err.message}\n${err.stack ?? ''}` });
    }
  }

  const failed = results.filter(r => !r.pass);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const groups = [...new Set(results.map(r => r.group))];
  root.innerHTML = `
    <h1 class="${failed.length ? 'bad' : 'good'}">${failed.length ? `✗ ${failed.length} of ${results.length} failed` : `✓ All ${results.length} tests passed`}</h1>
    ${groups.map(g => `
      <section>
        <h2>${esc(g || 'Other')}</h2>
        <ul>${results.filter(r => r.group === g).map(r => `
          <li class="${r.pass ? 'pass' : 'fail'}">${r.pass ? '✓' : '✗'} ${esc(r.name)}${r.pass ? '' : `<pre>${esc(r.error)}</pre>`}</li>`).join('')}
        </ul>
      </section>`).join('')}`;

  // For the command-line runner (tests/run-tests.ps1), which reads the page's HTML
  document.body.dataset.result = failed.length ? 'fail' : 'pass';
  document.body.dataset.counts = `${results.length - failed.length}/${results.length}`;
  document.title = failed.length ? `✗ ${failed.length} failed` : `✓ ${results.length} passed`;
  return { passed: results.length - failed.length, failed: failed.length, failures: failed.map(f => `${f.group} › ${f.name}: ${f.error}`) };
}
