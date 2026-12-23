/*
  Service worker: lets the app open without internet, like a real app.

  A service worker is a small script the browser keeps next to your site. It
  sits between the app and the network:
    - on install it saves a copy of every app file in a cache
    - on every request it tries the network first (so you always get the
      newest version when you're online), and falls back to the saved copy
      when you're offline or the network takes longer than 3 seconds

  When you change the app, bump VERSION so old caches are cleaned up.
  Your data isn't here: it lives in localStorage and is never touched by this file.
*/
const VERSION = 'v6';
const CACHE = `habit-tracker-${VERSION}`;

const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/components.css',
  'js/app.js', 'js/store.js', 'js/storage.js', 'js/dates.js', 'js/backup.js', 'js/insights.js', 'js/counts.js', 'js/affirmations.js', 'js/links.js', 'js/pwa.js',
  'js/ui/dom.js', 'js/ui/icons.js', 'js/ui/ring.js', 'js/ui/sheet.js', 'js/ui/swipe.js', 'js/ui/reorder.js', 'js/ui/toast.js', 'js/ui/rating.js',
  'js/views/today.js', 'js/views/history.js', 'js/views/week.js', 'js/views/notes.js', 'js/views/quotes.js', 'js/views/hacks.js', 'js/views/journal.js',
  'js/views/remember.js', 'js/views/habits.js', 'js/views/doneChart.js', 'js/views/extra.js', 'js/views/settings.js', 'js/views/editor.js', 'js/views/review.js', 'js/views/dayList.js', 'js/views/results.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // One by one, so a single missing file can't break the whole install
    await Promise.allSettled(FILES.map(f => cache.add(new Request(f, { cache: 'reload' }))));
    await self.skipWaiting(); // use the new version right away
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/tests/')) return; // the test page always comes fresh from the network

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([fetch(req), timeout(3000)]);
      if (res.ok) cache.put(req, res.clone()); // keep the saved copy up to date
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true })
        ?? (req.mode === 'navigate' ? await cache.match('index.html') : undefined);
      return hit ?? Response.error();
    }
  })());
});
