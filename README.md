# Habit Tracker

A daily habit and to-do tracker in plain HTML, CSS and JavaScript. No build step, no libraries.
Data is saved in your browser's localStorage.

## Run it

**Double-click `Open Habit Tracker.cmd`.** It starts a small local server and opens http://localhost:5500
in your browser. Keep the black window open while you use the app.

Why not just double-click `index.html`? JavaScript modules don't load from `file://`, so you'd only see
the background and the tab bar. Other ways to serve the folder:

- **PowerShell:** `powershell -ExecutionPolicy Bypass -File serve.ps1`, then open http://localhost:5500
- **VS Code:** right-click `index.html` → "Open with Live Server"

## Put it on your phone

The app is only static files, so any free static host works. Hosting gives it an `https://` address,
which is what lets phones install it and run it offline.

**Easiest: Netlify Drop (2 minutes, no account needed to try)**
1. Go to https://app.netlify.com/drop
2. Drag the whole `habit-tracker` folder onto the page.
3. You get an address like `https://something-random.netlify.app`. Open it on your phone.
   (Without an account the site is deleted after an hour; sign up for free to keep it, and to rename the address.)

**GitHub Pages (free, permanent)**
1. Create a GitHub account and a new **public** repository, e.g. `habit-tracker`.
2. Upload the contents of this folder (index.html at the top level) with "Add file → Upload files".
3. Repository **Settings → Pages**: Source "Deploy from a branch", branch `main`, folder `/ (root)`, Save.
4. After a minute it's live at `https://<your-username>.github.io/habit-tracker/`.

To update: upload the changed files again (Netlify: drag the folder again). The app picks up the new
version the next time it's opened online.

**Then install it:**
- **iPhone / iPad (Safari):** Share button → **Add to Home Screen** → Add.
- **Android (Chrome):** menu ⋮ → **Install app** (or Habits → Settings → *Install the app*).
- **Computer (Chrome / Edge):** the install icon in the address bar, or Habits → Settings → *Install the app*.

Installed, it opens full-screen from its own icon and works without internet.

⚠️ **Each device has its own data.** Your phone and your PC don't share anything until accounts and a
database are added. To move your data over: *Back up now* on one device, then *Restore from a backup*
on the other.

## Keeping your data safe

Everything lives in the browser, so the app helps you keep copies:
- **Reminder:** a card on Today when your last backup is 10 days old (*Later* waits 3 days).
- **Back up now** (Habits → Settings → Backup): on a phone it opens the share sheet (*Save to Files*, Google Drive,
  email…); on a computer it downloads a `.json` file.
- **Backup folder** (Chrome / Edge on a computer): pick a folder once, and the app saves a copy there
  by itself once a day while it's open. Put the folder inside OneDrive / Google Drive / Dropbox and you
  also have a copy in the cloud.
- **Protect storage:** asks the browser not to clear the app's data when space runs low. Installed apps
  usually get this automatically. Safari also clears website data after 7 days of not opening it, but not
  for apps added to the Home Screen: on iPhone, installing matters.

## How it works

The **Today** tab runs a daily cycle:

| Step | What you see | What you do |
|---|---|---|
| Plan | Editable list (to-dos that repeat are added automatically) | Add to-dos, reorder, then **Finish planning** |
| The day | The locked list, read-only | Nothing to tick: just do the things |
| End of day | **Finish day**: one card per item | Swipe right = done, left = not done. A left swipe asks (optionally) what got in the way. Missed to-dos move to the next day. Then rate the day 1–5 |
| Evening | Planning for tomorrow | Plan, then **Finish planning**. Tomorrow's locked list appears; it becomes Today's list in the morning |

Your quotes loop at the top of Today: each stays about 9 seconds (the thin bar fills up), in shuffled
order, every quote once per round. Swipe to skip ahead; hovering or holding the bubble pauses it.

No quotes yet? The Quotes tab offers 5 optional starter quotes (you can edit or delete them).

**Theme:** by default it goes by the clock: light (bright morning blues and soft yellow) from
07:00 to 17:00, dark (deep navy night) from 17:00 to 07:00, switching by itself with a short fade.
You can pick System, Light or Dark instead under Habits → Settings → Appearance.
Behind the see-through cards, four color blobs drift slowly (colors at the end of `css/tokens.css`).
With "reduce motion" turned on in your system settings they stay still.

Other tabs:
- **History**: streaks, 12-month heatmap, calendar (purple dot = that day has a note), each day's results,
  rating and note, a monthly day-ratings graph, and your most common reasons.
- **Weekly review** (History → Weekly review, or the card on Today on Sundays and Mondays):
  how much you did vs. the week before, your average mood, perfect days in a row, each habit's
  done/due, a note from the week, and patterns from your history, like
  *"You rate your days 1.1 points higher when you do Workout"* (last 90 days, needs 3+ rated days each way)
  or *"Most missed: Read 20 pages, usually 'too tired', on weekdays"* (last 30 days).
  Arrows go to earlier weeks.
- **Journal**: two parts, switched at the top:
  - *Notes*: one journal note per day, saved as you type. Arrows switch days; earlier notes are listed below.
  - *Quotes*: type in quotes (author optional). Tap one to edit or delete it.
  - *Hacks*: productivity tricks that work for you. *I'm stuck, show me one* deals them out one at a time.
- **Affirmations**: true, kind lines about your week ("You got 14 things done this week. Great job, keep going!") and
  honest ones ("You skipped “Gym” 3 times in the last 7 days. Look into it.") take turns with your quotes on Today.
- **Reminders**: small cards you scroll through ("dentist check-up", "clean the car"), shuffled on
  every visit. Type something or paste a link (YouTube, Instagram, anything). No schedule and
  no alarms: put a card on your to-do list when it reminds you, or tick it off.
- **Habits**: two parts, plus Settings behind the button at the top:
  - *Counts*: a line graph of how much you did each finished day, and every to-do that keeps coming back
    with how often you did it. Similar wording counts together ("1 block of code", "2 blocks of code");
    the rules are at the top of `js/counts.js`. Any to-do can be made to repeat, so it adds itself to the days you pick.
js/links.js           finds the link in pasted text, and YouTube preview pictures
  - *Extra*: things you did that weren't on the list. They count in the graph and the counts, not in the streak.

**Streak:** every day you finish with *Finish day* adds one, however much of the list got done. Skipping or
forgetting a day ends it; reviewing a forgotten day later (up to a week) brings it back.

## Tests

The rules that are easiest to break by accident (dates, streaks, carry-over, backups, counting,
old saves, weekly insights) have 75 automated tests. Two ways to run them:
- open http://localhost:5500/tests/ (or Habits → Settings → *Run the app's self-tests*), or
- in a terminal: `powershell -ExecutionPolicy Bypass -File tests\run-tests.ps1` (uses a hidden Edge window;
  exit code 0 = all passed).

They run on made-up data kept in memory, so they never touch your real data. Add a test next to the
others in `tests/*.test.js` whenever you change one of those rules.

## Files

```
index.html            the page shell + tab bar
manifest.webmanifest  app name, icons and colors for installing
sw.js                 service worker: keeps a copy of the app files so it opens offline
icons/                app icons (made by tools/make-icons.ps1)
tests/                self-tests (open tests/ in the browser, or run tests/run-tests.ps1)
css/tokens.css        every color, radius, shadow (light + dark)
css/base.css          page layout, headers, tab bar
css/components.css    cards, lists, sheet, swipe deck, calendar, heatmap
js/app.js             picks the screen from the #hash, redraws on changes
js/storage.js         the ONLY file that touches localStorage
js/store.js           all data + rules (lockPlan, finishDay, reasons, streaks, carry-over, notes, quotes, hacks, remember, extras…)
js/dates.js           "YYYY-MM-DD" day keys and date formatting
js/counts.js          finds to-dos that repeat and counts them (read-only, easy to test)
js/insights.js        weekly review numbers and patterns (read-only, easy to test)
js/backup.js          back up to a folder / share sheet / download, daily automatic copy
js/pwa.js             installing the app, registering the service worker
js/views/*.js         one file per screen, plus the editor, deck and shared list
js/ui/*.js            reusable pieces: html templating, sheet, toast, swipe, reorder, ring, rating
```

## Adding accounts and a database later

1. Replace `loadState` / `saveState` in `js/storage.js` with calls to your server.
2. Because those become async, make the boot in `app.js` wait for the first load.
3. Nothing in `views/` needs to change: screens only talk to `store.js`.

When you change app files, bump `VERSION` at the top of `sw.js` so old offline copies get cleaned up.
