// The notebook: every bird you've named in The Hide, and how many tries it took, kept on this device from one day to the next. Only a day's first watch goes
// in it: once a day has an entry, any more watches that day are practice. A day's entry is written as it goes (when the shutter
// opens, and after each bird named), so leaving part way still counts as that day's watch, with what you'd found by then.
(function (root) {
  'use strict';
  const KEY = 'lifelist.hide.notebook';
  // The notebook's edition: a book from before (the test of The Hide, before it opened on 24 Dec 2026) is started afresh, once
  const EDITION = 1;

  /** The notebook from `store` (localStorage, or anything like it): { days: { '2026-12-22': { place, birds: [ids], tries: { id: tries } } } } (older days may have points too, from before medals). */
  function load(store) {
    try {
      const book = JSON.parse(store.getItem(KEY));
      if (book && book.days && typeof book.days === 'object' && book.edition === EDITION) return book;
    } catch (e) { /* none yet, no storage, or something else's mess */ }
    return { edition: EDITION, days: {} };
  }
  function save(store, book) {
    try { store.setItem(KEY, JSON.stringify(book)); return true; } catch (e) { return false; }
  }
  /** Has `date` had its watch? Then another watch that day is practice. */
  const watched = (book, date) => Object.prototype.hasOwnProperty.call(book.days, date);
  /** Writes down where things stand on `date`: in `place`, the birds named so far, and how many tries each took
   *  (`tries`: { a bird's id: 1 for first time, 2 for second... }). */
  function jot(book, date, place, birds, tries) {
    book.days[date] = { place, birds: [...birds], tries: Object.assign({}, tries) };
    return book;
  }
  /** The medal for naming a bird in so many tries: gold first time, silver second, bronze third, then a wooden one. */
  const medal = tries => (!tries ? null : tries === 1 ? 'gold' : tries === 2 ? 'silver' : tries === 3 ? 'bronze' : 'wood');

  /** What the notebook says about each bird: how often it's been seen, the first day, in which habitats, and its best try. */
  function tally(book) {
    const out = new Map();
    for (const date of Object.keys(book.days).sort()) {
      const { place, birds, tries } = book.days[date];
      for (const id of birds || []) {
        const t = out.get(id) || { times: 0, first: date, places: [], best: null };
        t.times += 1;
        if (place && !t.places.includes(place)) t.places.push(place);
        const n = tries && tries[id];
        if (n && (!t.best || n < t.best)) t.best = n;
        out.set(id, t);
      }
    }
    return out;
  }
  /** The watches so far, and the most birds found in one. */
  function summary(book) {
    const days = Object.values(book.days);
    return { watches: days.length, best: days.reduce((m, d) => Math.max(m, (d.birds || []).length), 0) };
  }
  /** The book's tabs: one for each habitat (`habitats`, in order) with every bird that lives there, seen or not, commons first,
   *  then scarce, then rare (so the red seals are the last pages to fill); then Vagrants,
   *  the birds you've seen somewhere they don't live, in the order you first saw them. Each entry: { bird, seen } (`seen` as
   *  tally gives it, or null). */
  function tabs(book, birds, habitats) {
    const seen = tally(book), entry = b => ({ bird: b, seen: seen.get(b.id) || null });
    const rank = b => ({ scarce: 1, rare: 2 })[b.rarity] || 0;
    const away = b => { const t = seen.get(b.id); return t && t.places.some(p => !(b.habitats || []).includes(p)); };
    return habitats.map(h => ({ id: h.id, name: h.name, birds: birds.filter(b => (b.habitats || []).includes(h.id)).sort((p, q) => rank(p) - rank(q)).map(entry) }))
      .concat({ id: 'vagrants', name: 'Vagrants', birds: birds.filter(away).map(entry).sort((p, q) => (p.seen.first < q.seen.first ? -1 : p.seen.first > q.seen.first ? 1 : 0)) });
  }

  root.HideNotebook = { KEY, EDITION, load, save, watched, jot, medal, tally, summary, tabs };
  if (typeof module === 'object') module.exports = root.HideNotebook;
})(typeof window === 'object' ? window : globalThis);
