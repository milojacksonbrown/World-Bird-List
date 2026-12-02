// Fetches how the bird families are related, from the Open Tree of Life (https://opentreeoflife.org), and writes
// docs/data/tree.json for Field notes' tree and the bird wheel.
//
// Open Tree's synthetic tree joins thousands of published studies into one tree of life (its data are CC0: free
// to use, no strings). For each AviList family this takes one well-placed species (the family's first, which is
// usually its "type"), finds it in Open Tree (TNRS name matching), then asks for the tree that joins them all
// (induced_subtree). The answer is one tip per family, so the tree is the families' family tree.
//
// Run:  node tools/fetch-tree.js        (a minute or so; answers are kept in private/opentree-cache.json)
//       node tools/fetch-tree.js --rebuild   (rewrite tree.json from the kept answers, without fetching)

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const API = 'https://api.opentreeoflife.org/v3';
const CACHE = path.join(root, 'private/opentree-cache.json');
const OUT = path.join(root, 'docs/data/tree.json');

const ctx = vm.createContext({});
for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
const checklist = vm.runInContext('loadChecklist_', ctx)(JSON.parse(fs.readFileSync(path.join(root, 'docs/data/avilist.json'), 'utf8')));
const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
const saveCache = () => fs.writeFileSync(CACHE, JSON.stringify(cache));

async function post(endpoint, body) {
  for (let tries = 0; tries < 4; tries++) {
    const res = await fetch(API + endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const text = await res.text();
    if (res.ok) return JSON.parse(text);
    if (res.status === 400) return { error: text };                  // e.g. a name Open Tree can't place
    await new Promise(r => setTimeout(r, 2000 * (tries + 1)));
  }
  throw new Error('Open Tree didn\'t answer ' + endpoint);
}

/** Each family's species, in AviList's order (living ones first). */
function families() {
  const out = new Map();
  checklist.species.forEach(sp => {
    if (!out.has(sp.family)) out.set(sp.family, { family: sp.family, familyEn: sp.familyEn, order: sp.order, species: [] });
    out.get(sp.family).species.push(sp);
  });
  out.forEach(f => f.species.sort((a, b) => (a.extinct - b.extinct) || a.i - b.i));
  return [...out.values()];
}

/** Open Tree ids for names (cached), in batches. */
async function match(names) {
  const want = names.filter(n => !(n in (cache.ott || {})));
  cache.ott = cache.ott || {};
  for (let k = 0; k < want.length; k += 250) {
    const reply = await post('/tnrs/match_names', { names: want.slice(k, k + 250), context_name: 'Birds', do_approximate_matching: false });
    (reply.results || []).forEach(r => { const m = (r.matches || [])[0]; cache.ott[r.name] = m && !m.is_synonym_only_match ? m.taxon.ott_id : null; });
    (reply.unmatched_names || []).forEach(n => { cache.ott[n] = null; });
    want.slice(k, k + 250).forEach(n => { if (!(n in cache.ott)) cache.ott[n] = null; });
    saveCache();
  }
  return names.map(n => cache.ott[n]);
}

/** A Newick tree as nested arrays: a tip is its label, a clade is [children…]. */
function parseNewick(s) {
  let i = 0;
  const label = () => { let t = ''; while (i < s.length && !',();:'.includes(s[i])) t += s[i++]; return t.replace(/^'|'$/g, ''); };
  const skipLength = () => { if (s[i] === ':') { i++; while (i < s.length && !',();'.includes(s[i])) i++; } };
  const node = () => {
    if (s[i] === '(') {
      i++;
      const kids = [node()];
      while (s[i] === ',') { i++; kids.push(node()); }
      i++;                                                          // ')'
      label(); skipLength();                                        // an inner node's name (an mrca id): not needed
      return kids;
    }
    const t = label(); skipLength();
    return t;
  };
  return node();
}

async function main() {
  const fams = families();
  if (!process.argv.includes('--rebuild')) {
    // A species for each family that Open Tree knows: the first that matches
    for (const f of fams) {
      for (const sp of f.species.slice(0, 6)) {
        const [id] = await match([sp.sci]);
        if (id) { f.rep = sp.sci; f.ott = id; break; }
      }
    }
    cache.reps = Object.fromEntries(fams.filter(f => f.ott).map(f => [f.family, [f.rep, f.ott]]));
    saveCache();
    // The tree joining them; any Open Tree can't place are left out (and listed)
    let ids = Object.values(cache.reps).map(r => r[1]);
    for (let tries = 0; tries < 5; tries++) {
      const reply = await post('/tree_of_life/induced_subtree', { ott_ids: ids, label_format: 'id' });
      if (reply.newick) { cache.newick = reply.newick; saveCache(); break; }
      const bad = ((reply.error || '').match(/ott\d+/g) || []).map(x => +x.slice(3));
      if (!bad.length) throw new Error('induced_subtree: ' + String(reply.error).slice(0, 300));
      console.log('Left out (not in the synthetic tree):', bad.join(', '));
      ids = ids.filter(x => !bad.includes(x));
    }
  }
  if (!cache.newick) throw new Error('No tree yet: run without --rebuild');
  // Tips are ott ids: back to family names
  const byOtt = new Map(Object.entries(cache.reps).map(([fam, [, ott]]) => ['ott' + ott, fam]));
  const named = t => (Array.isArray(t) ? t.map(named).filter(x => x !== null && !(Array.isArray(x) && !x.length)) : byOtt.get(t) || null);
  const simplify = t => (Array.isArray(t) ? (t.length === 1 ? simplify(t[0]) : t.map(simplify)) : t);
  const tree = simplify(named(parseNewick(cache.newick.trim().replace(/;$/, ''))));
  const placed = new Set(JSON.stringify(tree).match(/[A-Z][a-z]+idae/g) || []);
  const missing = fams.map(f => f.family).filter(f => !placed.has(f));
  fs.writeFileSync(OUT, JSON.stringify({
    source: 'Open Tree of Life synthetic tree (https://opentreeoflife.org), via its API: the tree joining one species of each AviList family. CC0.',
    citation: 'OpenTree et al. (2025). Open Tree of Life synthetic tree (opentree16.1). Hinchliff, C.E. et al. (2015) Synthesis of phylogeny and taxonomy into a comprehensive tree of life. PNAS 112: 12764–12769.',
    fetched: new Date().toISOString().slice(0, 10), missing, tree,
  }) + '\n');
  console.log('Wrote ' + path.relative(root, OUT) + ': ' + placed.size + ' families placed' + (missing.length ? '; not placed: ' + missing.join(', ') : ''));
}
main().catch(e => { console.error(e.message); process.exit(1); });
