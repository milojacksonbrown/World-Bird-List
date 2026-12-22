// The notebook: every bird you've named in The Hide, kept on this device from one day to the next. Only a day's first watch goes
// in it: once a day has an entry, any more watches that day are practice. A day's entry is written as it goes (when the shutter
// opens, and after each bird named), so leaving part way still counts as that day's watch, with what you'd found by then.
(function (root) {
  'use strict';
  const KEY = 'lifelist.hide.notebook';

  /** The notebook from `store` (localStorage, or anything like it): { days: { '2026-12-22': { place, birds: [ids], points } } }. */
  function load(store) {
    try {
      const book = JSON.parse(store.getItem(KEY));
      if (book && book.days && typeof book.days === 'object') return book;
    } catch (e) { /* none yet, no storage, or something else's mess */ }
    return { days: {} };
  }
  function save(store, book) {
    try { store.setItem(KEY, JSON.stringify(book)); return true; } catch (e) { return false; }
  }
  /** Has `date` had its watch? Then another watch that day is practice. */
  const watched = (book, date) => Object.prototype.hasOwnProperty.call(book.days, date);
  /** Writes down where things stand on `date`: in `place`, the birds named so far, and the points. */
  function jot(book, date, place, birds, points) {
    book.days[date] = { place, birds: [...birds], points };
    return book;
  }

  /** What the notebook says about each bird: how often it's been seen, the first day, and in which habitats. */
  function tally(book) {
    const out = new Map();
    for (const date of Object.keys(book.days).sort()) {
      const { place, birds } = book.days[date];
      for (const id of birds || []) {
        const t = out.get(id) || { times: 0, first: date, places: [] };
        t.times += 1;
        if (place && !t.places.includes(place)) t.places.push(place);
        out.set(id, t);
      }
    }
    return out;
  }
  /** The watches so far, and the best score. */
  function summary(book) {
    const days = Object.values(book.days);
    return { watches: days.length, best: days.reduce((m, d) => Math.max(m, d.points || 0), 0) };
  }
  /** Its pages: a section for each habitat in turn (`habitats`, in order), then one for the rarities that live in none of them.
   *  Each bird is in the first of its habitats; the ones you've seen come first, in the order you first saw them. */
  function pages(book, birds, habitats) {
    const seen = tally(book), home = b => habitats.find(h => (b.habitats || []).includes(h.id));
    const sections = habitats.map(h => ({ id: h.id, name: h.name, birds: birds.filter(b => home(b) === h) }))
      .concat({ id: 'rarities', name: 'Rarities', birds: birds.filter(b => !home(b)) });
    return sections.filter(s => s.birds.length).map(s => {
      const met = s.birds.filter(b => seen.has(b.id)).map(b => Object.assign({ bird: b }, seen.get(b.id)))
        .sort((p, q) => (p.first < q.first ? -1 : p.first > q.first ? 1 : 0));
      return { id: s.id, name: s.name, seen: met, left: s.birds.length - met.length };
    });
  }

  root.HideNotebook = { KEY, load, save, watched, jot, tally, summary, pages };
  if (typeof module === 'object') module.exports = root.HideNotebook;
})(typeof window === 'object' ? window : globalThis);
