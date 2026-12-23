// The Reminders tab: pasted links, icons, and ticking cards off.
import { describe, test, eq, deep, ok } from './harness.js';
import * as store from '../js/store.js';
import { setClock } from '../js/dates.js';
import { parseThing, safeUrl, thumbnail } from '../js/links.js';

const on = key => { const [y, m, d] = key.split('-').map(Number); setClock(() => new Date(y, m - 1, d, 12)); };

describe('Reminders: links', () => {
  test('a pasted link gets a name and an icon', () => {
    deep(parseThing('https://youtu.be/abc123xyz'), { title: 'YouTube video', url: 'https://youtu.be/abc123xyz', emoji: '▶️' });
    eq(parseThing('https://www.instagram.com/reel/abc/').title, 'Instagram post');
    eq(parseThing('instagram.com/reel/abc').url, 'https://instagram.com/reel/abc');
    eq(parseThing('https://www.example.com/page').title, 'example.com');
  });

  test('your own words next to a link become the title', () => {
    const t = parseThing('morning routine https://www.youtube.com/watch?v=abc123xyz watch this');
    deep([t.title, t.url], ['morning routine watch this', 'https://www.youtube.com/watch?v=abc123xyz']);
  });

  test('normal text stays normal text', () => {
    deep(parseThing('Sort the drawer'), { title: 'Sort the drawer', url: null, emoji: '📌' });
  });

  test('a word in the text picks the icon', () => {
    eq(parseThing('Dentist preventive check').emoji, '🦷');
    eq(parseThing('clean car interior').emoji, '🚗');
    eq(parseThing('take the cobweb out of corners').emoji, '🕸️');
    eq(parseThing('Kupi hleb').emoji, '🛒');
    eq(parseThing('Take care of the cards').emoji, '📌');
  });

  test('only web links can be opened', () => {
    eq(safeUrl('javascript:alert(1)'), null);
    eq(safeUrl('data:text/html,hi'), null);
    eq(safeUrl('not a link'), null);
    eq(safeUrl('example.com/a'), 'https://example.com/a');
  });

  test('YouTube preview pictures, also for shorts; none for other sites', () => {
    const pic = 'https://i.ytimg.com/vi/abc123xyz/hqdefault.jpg';
    for (const u of ['https://youtu.be/abc123xyz?t=5', 'https://m.youtube.com/watch?v=abc123xyz&x=1', 'https://youtube.com/shorts/abc123xyz']) eq(thumbnail(u), pic, u);
    eq(thumbnail('https://instagram.com/reel/abc123xyz'), null);
    eq(thumbnail('https://notyoutube.com/watch?v=abc123xyz'), null);
    eq(thumbnail(undefined), null);
  });
});

describe('Reminders: cards', () => {
  test('Done files a card away without deleting it; Undo and "Bring back" return it', () => {
    on('2026-12-01');
    store.resetAll();
    const c = store.addCard({ title: 'Watch this', url: 'https://youtu.be/abc123xyz' });
    const undo = store.setCardDone(c.id);
    on('2027-06-01');
    eq(store.cardStatus(c), 'done', 'it never comes back by itself');
    ok(store.getCard(c.id), 'still saved');
    undo();
    eq(store.cardStatus(c), 'now');
    store.setCardDone(c.id);
    store.setCardDone(c.id, null);
    eq(store.cardStatus(c), 'now');
  });

  test('typing something that was once a suggestion still makes a normal card', () => {
    eq(store.cardStatus(store.addCard({ title: 'Water the plants' })), 'now');
  });
});

test('cleanup', () => { setClock(); store.resetAll(); });
