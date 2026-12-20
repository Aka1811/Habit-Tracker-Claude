/*
  Installing the app ("Add to Home Screen") and keeping it working offline.

  - registers the service worker (sw.js)
  - Chrome / Edge / Android fire "beforeinstallprompt": we keep that event so
    an "Install app" button in Settings can show the real install dialog later
  - iPhone/iPad Safari has no install button for websites: we show how to do
    it by hand (Share → Add to Home Screen)
*/

let deferredPrompt = null;
const listeners = new Set();
const changed = () => listeners.forEach(fn => fn());

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function setupPWA() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Offline mode unavailable', err));
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // don't show the browser's mini-bar; we offer our own button
    deferredPrompt = e;
    changed();
  });
  window.addEventListener('appinstalled', () => { deferredPrompt = null; changed(); });
}

// True when running as an installed app (opened from the home screen / app icon)
export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// 'installed' | 'prompt' (we can show the dialog) | 'ios' (manual steps) | 'none'
export function installState() {
  if (isInstalled()) return 'installed';
  if (deferredPrompt) return 'prompt';
  if (isIOS()) return 'ios';
  return 'none';
}

export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  changed();
  return outcome === 'accepted';
}
