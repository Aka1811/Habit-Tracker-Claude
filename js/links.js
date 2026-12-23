/*
  Finds a link in something you typed or pasted, for the Reminders tab.
  "funny dog https://youtu.be/abc" → { title: 'funny dog', url: 'https://youtu.be/abc', emoji: '▶️' }
*/

const SITES = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube video', '▶️'],
  [/(^|\.)instagram\.com$/, 'Instagram post', '📸'],
  [/(^|\.)tiktok\.com$/, 'TikTok video', '🎵'],
];
// A fitting icon for normal text, from a word in it (English and Serbian)
const WORDS = [
  [/dentist|teeth|tooth|zub/i, '🦷'], [/doctor|check-?up|blood test|doktor|lekar|pregled/i, '🩺'],
  [/\bcars?\b|\bauto\b|\bkola\b/i, '🚗'], [/cobweb|spider|pau[cč]in/i, '🕸️'], [/watch|movie|video|film|gleda/i, '📺'],
  [/clean|vacuum|tidy|dust|[cč]isti|usisa/i, '🧹'], [/call|pozov|zovi/i, '📞'], [/buy|shop|order|kupi/i, '🛒'],
  [/gift|present|birthday|poklon|ro[dđ]endan/i, '🎁'], [/haircut|[sš]i[sš]a/i, '💇'], [/\bbooks?\b|\bread\b|knjig|pro[cč]ita/i, '📖'],
  [/fix|repair|poprav/i, '🔧'], [/pay|bill|plati|ra[cč]un/i, '💳'], [/plant|flower|cve[cć]/i, '🌱'], [/mail|write to/i, '✉️'],
];
const iconFor = text => WORDS.find(([word]) => word.test(text))?.[1] ?? '📌';

const LINK = /(?:https?:\/\/|www\.|(?:[a-z]+\.)?(?:youtube\.com|youtu\.be|instagram\.com|tiktok\.com)\/)\S+/i;

// Only normal web links may be opened: anything else (like "javascript:…" in a
// tampered backup file) comes back as null.
export function safeUrl(text) {
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : null;
  } catch { return null; }
}

const siteOf = url => SITES.find(([host]) => host.test(new URL(url).hostname));

export function parseThing(text) {
  const found = text.match(LINK)?.[0];
  const url = safeUrl(found);
  if (!url) return { title: text.trim(), url: null, emoji: iconFor(text) };
  const site = siteOf(url);
  const rest = text.replace(found, ' ').replace(/\s+/g, ' ').trim();
  return { title: rest || site?.[1] || new URL(url).hostname.replace(/^www\./, ''), url, emoji: site?.[2] ?? '🔗' };
}

// The preview picture of a YouTube video, or null
export function thumbnail(url) {
  const safe = safeUrl(url);
  if (!safe || siteOf(safe)?.[1] !== 'YouTube video') return null;
  const u = new URL(safe);
  const id = u.hostname.endsWith('youtu.be') ? u.pathname.slice(1).split('/')[0]
    : u.searchParams.get('v') ?? u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
  return /^[\w-]{6,20}$/.test(id ?? '') ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}
