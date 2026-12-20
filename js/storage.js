/*
  Storage: the ONLY file that knows where data is kept.

  Today that's localStorage (in this browser only). When you add accounts and a
  database later, rewrite these two functions to call your server, e.g.

      export async function loadState() { return (await fetch('/api/state')).json(); }

  and nothing else in the app has to know.

  try/catch: localStorage can throw (private browsing, storage full, blocked),
  and a corrupted value would make JSON.parse throw. The app should still open.

  Tests: the test page sets globalThis.__HT_TEST__ before loading the app code.
  Then data is kept in memory only, so running the tests can never touch your
  real data.
*/

const KEY = 'habit-tracker:v1'; // "v1" lets us migrate the shape of the data later
const memory = globalThis.__HT_TEST__ ? new Map() : null;

const read = () => (memory ? memory.get(KEY) ?? null : localStorage.getItem(KEY));
const write = text => (memory ? memory.set(KEY, text) : localStorage.setItem(KEY, text));

// How big the saved data is (in characters), so the app can warn before storage runs out
let lastSize = 0;
export const savedSize = () => lastSize;

export function loadState() {
  try {
    const raw = read();
    lastSize = raw?.length ?? 0;
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn('Could not read saved data', err);
    return null;
  }
}

export function saveState(state) {
  try {
    const text = JSON.stringify(state);
    write(text);
    lastSize = text.length;
    return true;
  } catch (err) {
    console.warn('Could not save data', err);
    return false;
  }
}

/*
  "Persistent" storage. By default the browser may delete a site's data when
  the device runs low on space, and Safari deletes it for sites you haven't
  opened in 7 days. Asking for persistent storage tells the browser: keep this.
  Chrome and Safari decide by themselves (installed apps are usually allowed);
  Firefox may ask you.
*/
export async function storageProtected() {
  try { return (await navigator.storage?.persisted?.()) ?? false; } catch { return false; }
}

export async function protectStorage() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
