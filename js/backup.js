/*
  Backups: get your data out of the browser, so clearing it can't lose anything.

  Three ways, best first:
    1. A folder you choose (Chrome / Edge on a computer). After you pick it once,
       "Back up now" writes habit-tracker-YYYY-MM-DD.json straight into it, and
       the app does it by itself once a day while it's allowed to. Put the folder
       in OneDrive / Google Drive / Dropbox and you also have it in the cloud.
    2. Share sheet (phones). Opens the system "Share" menu with the file, so you
       can pick "Save to Files", Google Drive, email it to yourself…
    3. A normal download (everything else).

  The chosen folder is remembered in IndexedDB (the browser's other storage,
  the only place that can keep a folder "handle"). It holds no data of yours.
*/
import * as store from './store.js';
import { todayKey } from './dates.js';

/* ---------- Tiny IndexedDB helper (one key-value table) ---------- */

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('habit-tracker', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode);
      const req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { open.result.close(); resolve(req?.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}
const kvGet = key => idb('readonly', s => s.get(key));
const kvSet = (key, value) => idb('readwrite', s => s.put(value, key));
const kvDel = key => idb('readwrite', s => s.delete(key));

/* ---------- What this browser can do ---------- */

// Never in the tests or the simulated-year demo: they must not touch your real backup folder
export const canUseFolder = () => !globalThis.__HT_TEST__ && typeof window.showDirectoryPicker === 'function';

const fileName = () => `habit-tracker-${todayKey()}.json`;
const makeFile = () => new File([store.exportJSON()], fileName(), { type: 'application/json' });

// Phones and tablets: share sheet. (On computers the share sheet is clumsy for files.)
const prefersShare = () =>
  matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [makeFile()] });

/* ---------- The backup folder ---------- */

let folder = null; // FileSystemDirectoryHandle, once known
let loaded = false;

export async function getFolder() {
  if (!loaded && canUseFolder()) {
    loaded = true;
    try { folder = (await kvGet('backupFolder')) ?? null; } catch { folder = null; }
  }
  return folder;
}

export async function chooseFolder() {
  const handle = await window.showDirectoryPicker({ id: 'habit-backups', mode: 'readwrite', startIn: 'documents' });
  folder = handle;
  loaded = true;
  await kvSet('backupFolder', handle).catch(() => {});
  return handle;
}

export async function forgetFolder() {
  folder = null;
  await kvDel('backupFolder').catch(() => {});
}

// 'granted' | 'prompt' | 'denied'. Only asks (shows a browser dialog) when ask = true,
// which must happen right after a tap.
async function folderPermission(ask) {
  const opts = { mode: 'readwrite' };
  let p = await folder.queryPermission(opts);
  if (p === 'prompt' && ask) p = await folder.requestPermission(opts);
  return p;
}

async function writeToFolder() {
  const name = fileName();
  const handle = await folder.getFileHandle(name, { create: true });
  const w = await handle.createWritable();
  await w.write(makeFile());
  await w.close();
  return name;
}

/* ---------- Backing up ---------- */

function download() {
  const url = URL.createObjectURL(makeFile());
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName() });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/*
  Call from a tap. Returns { where, name } on success, null if you cancelled.
    folder chosen → writes there (asks for permission again if the browser forgot)
    phone         → share sheet
    otherwise     → download
*/
export async function backupNow() {
  if (await getFolder()) {
    if ((await folderPermission(true)) === 'granted') {
      const name = await writeToFolder();
      store.markBackedUp('folder');
      return { where: 'folder', name, folder: folder.name };
    }
  }
  if (prefersShare()) {
    try {
      await navigator.share({ files: [makeFile()], title: 'Habit Tracker backup' });
      store.markBackedUp('share');
      return { where: 'share' };
    } catch (err) {
      if (err.name === 'AbortError') return null; // closed the share sheet
      // anything else: fall back to a download
    }
  }
  download();
  store.markBackedUp('download');
  return { where: 'download', name: fileName() };
}

// The toast text after backupNow()
export function backupToast(res) {
  if (res.where === 'folder') return `Backed up to “${res.folder}”`;
  if (res.where === 'share') return 'Backup shared';
  return 'Backup downloaded';
}

/*
  Runs when the app opens: if you picked a folder and the browser still allows
  writing to it (no dialog needed), save today's copy once a day, silently.
*/
export async function autoBackup() {
  try {
    if (!(await getFolder())) return false;
    const last = store.getSettings().lastBackupAt;
    if (last && new Date(last).toDateString() === new Date().toDateString()) return false;
    if ((await folderPermission(false)) !== 'granted') return false;
    await writeToFolder();
    store.markBackedUp('folder');
    return true;
  } catch (err) {
    console.warn('Automatic backup failed', err);
    return false;
  }
}

// "3 days ago", "today", "never"
export function lastBackupText() {
  const at = store.getSettings().lastBackupAt;
  if (!at) return 'never';
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
