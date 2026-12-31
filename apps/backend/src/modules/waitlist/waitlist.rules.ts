/** Words that say "this is a housing society", not which one. */
const FILLER = new Set([
  'the', 'society', 'societies', 'housing', 'cooperative', 'coop', 'co', 'op', 'operative', 'chs', 'chsl',
  'apartment', 'apartments', 'apt', 'apts', 'ltd', 'limited',
  'and', // "&" is dropped as punctuation, so the word goes too: "Rose & Lily" is "Rose and Lily"
]);

/** Names a city is still called by, next to its current one. */
const CITY_ALIASES: Record<string, string> = {
  bangalore: 'bengaluru',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  gurgaon: 'gurugram',
  madras: 'chennai',
  newdelhi: 'delhi',
  poona: 'pune',
};

const words = (text: string): string[] =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[.'’]/g, '') // "C.H.S." is CHS, "Mary's" is Marys
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/**
 * The longest each half of a key gets. Folding can make text longer (one Arabic ligature becomes
 * eighteen letters), and the admin's filters and cursors only take keys up to 200.
 */
const KEY_NAME_MAX = 80;
const KEY_CITY_MAX = 60;
/** By whole characters: half a surrogate pair cannot be stored. */
const cut = (text: string, max: number): string => Array.from(text).slice(0, max).join('');

/**
 * One key for the ways people write the same society (FEAT-057, ADR-0067): "Green Park Society,
 * Bangalore" and "greenpark, Bengaluru" are one. Only spelling is folded; two societies whose
 * names differ by a word ("Green Park Phase 2") stay apart. The rows keep what was written.
 */
export function societyKeyOf(society: string, city: string): string {
  const all = words(society);
  const telling = all.filter((word) => !FILLER.has(word));
  const name = (telling.length > 0 ? telling : all).join('');
  const place = words(city.split(',')[0] ?? '').join('');
  return `${cut(name, KEY_NAME_MAX)}|${cut(CITY_ALIASES[place] ?? place, KEY_CITY_MAX)}`;
}

/** The slug the page sends for a service we do not list. */
export const OTHER_SERVICE = 'other';

/** What to call a slug the catalog does not know (any more): "sofa-shampoo" → "Sofa shampoo". */
export function serviceNameFromSlug(slug: string): string {
  if (slug === OTHER_SERVICE) return 'Something else';
  const text = slug.replace(/-+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
