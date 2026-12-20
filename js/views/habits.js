// Habits: manage your habits, plus settings (appearance, backup).
import * as store from '../store.js';
import { scheduleText } from '../dates.js';
import { html } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { enableReorder } from '../ui/reorder.js';
import { confirmSheet, openSheet } from '../ui/sheet.js';
import { backupNow, backupToast, canUseFolder, chooseFolder, forgetFolder, getFolder, lastBackupText } from '../backup.js';
import { storageProtected, protectStorage } from '../storage.js';
import { installState, promptInstall, onInstallChange } from '../pwa.js';
import { toast } from '../ui/toast.js';
import { openEditor } from './editor.js';

function habitRow(h) {
  const streak = store.habitStreak(h);
  return html`
    <li class="row" data-id="${h.id}">
      <span class="lead-ic habit">${icon.repeat}</span>
      <button type="button" class="row-main" data-action="edit">
        <span class="row-title">${h.title}</span>
        <span class="row-meta">${scheduleText(h.days)}${streak ? ` · ${streak} in a row` : ''}</span>
      </button>
      <button type="button" class="handle" aria-label="Reorder ${h.title}. Use the up and down arrow keys.">${icon.grip}</button>
    </li>`;
}

function emptyHTML() {
  return html`
    <section class="card empty">
      ${icon.art}
      <h2>Build your first habit</h2>
      <p>Habits repeat on the days you choose and show up on your Today list automatically.</p>
      <div class="stack-btns">
        <button type="button" class="btn" data-action="new">${icon.plus} New habit</button>
        <button type="button" class="link-btn" data-action="sample">Or explore with sample data</button>
      </div>
    </section>`;
}

function settingsHTML() {
  const theme = store.getSettings().theme;
  return html`
    <h2 class="section-label">Appearance</h2>
    <div class="card seg-row">
      <div class="segmented" role="group" aria-label="Theme">
        ${[['time', 'By time'], ['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([v, label]) =>
          html`<button type="button" data-action="theme" data-v="${v}" aria-pressed="${theme === v}">${label}</button>`)}
      </div>
    </div>
    <p class="form-hint">${{
      time: 'Light from 07:00 to 17:00, dark from 17:00 to 07:00. Switches by itself.',
      system: 'Follows your device’s light or dark setting.',
      light: 'Always light.',
      dark: 'Always dark.',
    }[theme] ?? ''}</p>

    ${appHTML()}

    <h2 class="section-label">Backup</h2>
    <ul class="list">
      <li class="row link"><span class="lead-ic habit">${icon.download}</span>
        <button type="button" class="row-main" data-action="backup">
          <span class="row-title">Back up now</span>
          <span class="row-meta">${backupMeta()}</span>
        </button></li>
      ${canUseFolder() ? html`
      <li class="row link"><span class="lead-ic habit">${icon.folder}</span>
        <button type="button" class="row-main" data-action="folder">
          <span class="row-title">${info.folder ? `Backup folder: ${info.folder}` : 'Choose a backup folder'}</span>
          <span class="row-meta">${info.folder ? 'A copy is saved here once a day. Tap to change.' : 'Saves a copy there by itself, once a day'}</span>
        </button>
        ${info.folder ? html`<button type="button" class="small-btn" data-action="forget">Remove</button>` : ''}</li>` : ''}
      <li class="row link"><span class="lead-ic habit">${icon.upload}</span>
        <label class="row-main" for="import-file" style="cursor:pointer"><span class="row-title">Restore from a backup</span><span class="row-meta">Replace everything with a backup file</span></label>
        <input id="import-file" class="file-input" type="file" accept="application/json,.json"></li>
      <li class="row"><span class="lead-ic habit" style="${info.protected ? 'color:var(--green);background:color-mix(in srgb,var(--green) 14%,transparent)' : ''}">${icon.shield}</span>
        <button type="button" class="row-main" data-action="protect" ${info.protected ? 'disabled' : ''}>
          <span class="row-title">${info.protected ? 'Storage protected' : 'Protect storage'}</span>
          <span class="row-meta">${info.protected
            ? 'The browser won’t clear this app’s data to free up space'
            : 'Ask the browser not to clear this app’s data'}</span>
        </button></li>
    </ul>
    <p class="footnote">Your data lives in this browser only. A weekly backup keeps it safe if the browser is ever cleared.</p>

    <h2 class="section-label">Data</h2>
    <ul class="list">
      <li class="row link"><span class="lead-ic habit">${icon.sparkle}</span>
        <button type="button" class="row-main" data-action="sample"><span class="row-title">Load sample data</span><span class="row-meta">Ten weeks of example history to explore</span></button></li>
      <li class="row danger"><span class="lead-ic todo" style="color:var(--red);background:color-mix(in srgb,var(--red) 13%,transparent)">${icon.trash}</span>
        <button type="button" class="row-main" data-action="erase"><span class="row-title">Erase all data</span></button></li>
    </ul>
    <p class="footnote"><a href="tests/" class="mini-link">Run the app’s self-tests</a></p>`;
}

/* ---------- Install + backup info (read asynchronously, then redraw) ---------- */

const info = { folder: null, protected: false };

async function refreshInfo(view) {
  const [folder, prot] = await Promise.all([getFolder(), storageProtected()]);
  const next = { folder: folder?.name ?? null, protected: prot };
  if (next.folder !== info.folder || next.protected !== info.protected) {
    Object.assign(info, next);
    if (location.hash === '#habits') view.rerender?.();
  }
}

function backupMeta() {
  const s = store.getSettings();
  const last = lastBackupText();
  if (last === 'never') return 'You haven’t made a backup yet';
  const where = { folder: 'to your folder', share: 'shared', download: 'downloaded' }[s.lastBackupWhere] ?? '';
  return `Last backup ${last}${where ? `, ${where}` : ''}`;
}

function appHTML() {
  const st = installState();
  if (st === 'none') return '';
  const text = {
    installed: ['Installed', 'You’re using the app version. It works offline too.'],
    prompt: ['Install the app', 'Get an app icon, a full-screen window and offline use'],
    ios: ['Add to Home Screen', 'Get an app icon, a full-screen window and offline use'],
  }[st];
  return html`
    <h2 class="section-label">App</h2>
    <ul class="list">
      <li class="row ${st === 'installed' ? '' : 'link'}"><span class="lead-ic habit">${icon.phone}</span>
        <button type="button" class="row-main" data-action="install" ${st === 'installed' ? 'disabled' : ''}>
          <span class="row-title">${text[0]}</span><span class="row-meta">${text[1]}</span>
        </button></li>
    </ul>`;
}

function iosInstallSheet() {
  openSheet({
    label: 'Add to Home Screen',
    render: () => String(html`
      <div class="confirm install-steps">
        <h2>Add to Home Screen</h2>
        <ol>
          <li>Tap the <b>Share</b> button <span class="inline-ic">${icon.share}</span> in Safari’s toolbar.</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
          <li>Tap <b>Add</b>. The app opens full-screen from its icon, even offline.</li>
        </ol>
        <p>Installing also keeps your data safe: Safari can clear data of websites you haven’t opened for a week, but not of apps on your Home Screen.</p>
        <button type="button" class="btn block" data-ok>Got it</button>
      </div>`),
    onMount(el, close) { el.querySelector('[data-ok]').addEventListener('click', close); },
  });
}

// Undo for big changes: keep a copy of everything and put it back on demand
function withUndo(message, change) {
  const backup = store.exportJSON();
  change();
  toast(message, { action: 'Undo', onAction: () => store.importJSON(backup) });
}

export default {
  title: 'Habits',

  render(el) {
    const list = store.habits();
    el.innerHTML = html`
      <header class="top">
        <div><p class="eyebrow">${list.length ? `${list.length} habit${list.length > 1 ? 's' : ''}` : 'Get started'}</p><h1>Habits</h1></div>
        <button type="button" class="icon-btn" data-action="new" aria-label="New habit">${icon.plus}</button>
      </header>
      ${list.length ? html`<ul class="list" data-list>${list.map(habitRow)}</ul>` : emptyHTML()}
      ${settingsHTML()}`;

    const ul = el.querySelector('[data-list]');
    if (ul) enableReorder(ul, ids => store.reorder(ids));

    refreshInfo(this);
    this.offInstall ??= onInstallChange(() => { if (location.hash === '#habits') this.rerender?.(); });
  },

  actions: {
    new() { openEditor({ type: 'habit' }); },
    edit(btn) {
      const item = store.getItem(btn.closest('[data-id]').dataset.id);
      if (item) openEditor({ item });
    },
    theme(btn) { store.setTheme(btn.dataset.v); },
    async backup() {
      try {
        const res = await backupNow();
        if (res) toast(backupToast(res));
      } catch (err) {
        toast(`Backup failed: ${err.message}`);
      }
    },
    async folder() {
      try {
        const dir = await chooseFolder();
        info.folder = dir.name;
        const res = await backupNow(); // first copy right away
        toast(res ? `Saved to “${dir.name}”. A copy goes there once a day.` : `Backups will go to “${dir.name}”`);
        this.rerender();
      } catch (err) {
        if (err.name !== 'AbortError') toast(`Couldn’t use that folder: ${err.message}`);
      }
    },
    async forget() {
      await forgetFolder();
      info.folder = null;
      this.rerender();
      toast('Backup folder removed. Your files in it stay.');
    },
    async protect() {
      const ok = await protectStorage();
      info.protected = ok;
      this.rerender();
      toast(ok ? 'Storage protected' : installState() === 'installed'
        ? 'The browser said no for now. Regular backups keep you safe.'
        : 'The browser said no for now. Installing the app usually allows it.');
    },
    async install() {
      const st = installState();
      if (st === 'prompt') {
        if (await promptInstall()) toast('Installed! Open it from its app icon.');
      } else if (st === 'ios') {
        iosInstallSheet();
      }
    },
    async sample() {
      if (store.getState().items.length) {
        const ok = await confirmSheet({
          title: 'Replace with sample data?',
          message: 'Your current habits, to-dos and history will be replaced. You can undo right after.',
          confirmLabel: 'Load sample data',
        });
        if (!ok) return;
      }
      withUndo('Sample data loaded', () => store.loadSample());
    },
    async erase() {
      const ok = await confirmSheet({
        title: 'Erase all data?',
        message: 'This removes every habit, to-do and your whole history from this browser.',
        confirmLabel: 'Erase everything',
        danger: true,
      });
      if (ok) withUndo('All data erased', () => store.resetAll());
    },
  },

  async onChange(e) {
    if (e.target.id !== 'import-file') return;
    const file = e.target.files?.[0];
    e.target.value = ''; // so choosing the same file again still fires "change"
    if (!file) return;
    const ok = await confirmSheet({
      title: 'Import this backup?',
      message: `Everything here will be replaced with the contents of ${file.name}.`,
      confirmLabel: 'Import',
    });
    if (!ok) return;
    try {
      const text = await file.text();
      withUndo('Backup imported', () => store.importJSON(text));
    } catch (err) {
      toast(err instanceof SyntaxError ? "That file isn't valid JSON." : err.message);
    }
  },
};
