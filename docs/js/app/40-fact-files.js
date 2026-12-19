  // ===== Part: Fact files: sounds, names in other languages, About the bird, the range map, the size comparison. (docs/js/app/40-fact-files.js) =====
  // ---------- Bird sounds: recordings from xeno-canto, streamed from there when played ----------
  let soundsLoading = null, soundsData = null;           // soundsData: set once loaded
  const loadSounds = () => (soundsLoading = soundsLoading || fetch('data/sounds.json')
    .then(r => (r.ok ? r.json() : null)).then(j => (soundsData = (j && j.species) || {})).catch(() => (soundsData = {})));
  /** A player for one recording, with its credit (required by its licence). */
  const soundPlayer = r => {
    const s = soundInfo_(r);
    return '<div class="sound"><div class="sound-label">' + esc(s.label) + '</div>' +
      '<audio controls preload="none" src="' + esc(s.file) + '"></audio>' +
      '<div class="sound-credit"><a href="' + esc(s.page) + '">' + esc(s.credit.split(',')[0]) + '</a>,' + esc(s.credit.slice(s.credit.indexOf(',') + 1)).replace(/(CC [A-Z-]+ [\d.]+)$/, s.licenceUrl ? '<a href="' + esc(s.licenceUrl) + '">$1</a>' : '$1') + '</div></div>';
  };
  // Only one recording plays at a time, anywhere on the page
  document.addEventListener('play', e => { document.querySelectorAll('audio').forEach(a => { if (a !== e.target) a.pause(); }); }, true);

  // ---------- Bird names in other languages (IOC World Bird List, via huashu-bird-sticker) ----------
  // Pick a language and every bird's name in it is shown beside the English one: in the lifer
  // list, answers, fact files and the quiz (where typed answers in it count too). One small file
  // per language (docs/data/names/), fetched when chosen; the choice is kept in this browser.
  const NAMES_KEY = 'lifelist.namesLang';
  const names = { lang: '', label: '', list: null, langs: [] };
  const localName = i => (names.list && i !== undefined && i !== null && names.list[i]) || '';
  const localNameHtml = i => (localName(i) ? ' <span class="local-name" lang="' + esc(names.lang) + '">' + esc(localName(i)) + '</span>' : '');
  async function setNamesLang(code) {
    const l = names.langs.find(x => x.code === code);
    if (!l) { Object.assign(names, { lang: '', label: '', list: null }); }
    else {
      try {
        const res = await fetch('data/names/' + encodeURIComponent(code) + '.json');
        const data = await res.json();
        if (data.count !== checklist.species.length) throw new Error('names file out of date');
        Object.assign(names, { lang: code, label: l.english, list: data.names });
      } catch (e) { status('Sorry, the ' + l.english + ' names could not be loaded (' + e.message + ').'); return; }
    }
    try { localStorage.setItem(NAMES_KEY, names.lang); } catch (e) { /* not remembered */ }
    $('#names-lang').value = names.lang;
    if (current) { renderLifers(); renderAsk(); }
    if ($('#factfile').open && factOpener) openFactFile(factOpener.dataset.sci, factOpener);
  }
  fetch('data/names/languages.json').then(r => (r.ok ? r.json() : null)).then(data => {
    if (!data) return;
    names.langs = data.languages;
    $('#names-lang').insertAdjacentHTML('beforeend', data.languages.map(l =>
      '<option value="' + esc(l.code) + '">' + esc(l.english) + (l.native && l.native !== l.english ? ' · ' + esc(l.native) : '') + '</option>').join(''));
    $('.names-lang').hidden = false;
    let saved = '';
    try { saved = localStorage.getItem(NAMES_KEY) || ''; } catch (e) { /* none */ }
    if (saved) setNamesLang(saved);
  }).catch(() => {});
  $('#names-lang').addEventListener('change', e => setNamesLang(e.target.value));

  // ---------- Fact files: click a bird for everything known about it ----------
  let rangesLoading = null, rangesData = null;           // rangesData: set once loaded
  const loadRanges = () => (rangesLoading = rangesLoading || fetch('data/ranges.json')
    .then(r => r.ok ? r.json() : null).then(j => (rangesData = (j && j.ranges) || {})).catch(() => (rangesData = {})));
  let factOpener = null;                 // the button that opened it, to return focus there

  async function openFactFile(sci, opener) {
    const sp = checklist.species[checklist.bySci.get(String(sci).toLowerCase())];
    if (!sp || !current) return;
    factOpener = opener || null;
    const dlg = $('#factfile');
    $('#factfile-body').innerHTML = '<p class="working">Opening the fact file…</p>' + skeleton('text', 5);
    if (!dlg.open) dlg.showModal();
    // The sizes and facts are needed to draw it; AviList's range text (1.9 MB) and the sounds (4 MB)
    // are slotted in when they arrive, so the fact file never waits for them. (They're usually
    // here already: warmUp fetches them while the visitor looks at the dashboard.)
    const [data, other] = await Promise.all([askTables(), loadOtherNames()]);
    const row = data.species.find(r => r.scientific === sp.sci);
    const lifer = current.d.lifers.find(l => l.sci === sp.sci);
    const f = factFile_(sp, row, { lifer, range: (rangesData && rangesData[sp.sci]) || '', stickers });
    $('#factfile-body').innerHTML = factFileHtml(f, row, (soundsData && soundsData[sp.sci]) || [], other.splitFrom[sp.sci]);
    $('#factfile-body').dataset.sci = sp.sci;
    fitFactFileBird(f, row);
    const st = current.d.stats && current.d.stats.species && current.d.stats.species[sp.i];
    // Your first sighting, starred on the map (the earliest record with a position)
    const first = lifer ? firstSighting_(current.rows, { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() }, sp.i) : null;
    if (first) first.label = 'First seen ' + date(new Date(first.date + 'T12:00:00')) + (first.loc ? ', ' + first.loc : '');
    drawRangeMap(sp, st && st.points ? [...st.points.values()] : [], first);
    const stillOpen = () => dlg.open && $('#factfile-body').dataset.sci === sp.sci;
    if (!rangesData) loadRanges().then(ranges => {
      const text = factFile_(sp, row, { lifer, range: ranges[sp.sci] || '', stickers }).range;
      if (stillOpen() && $('#ff-range-slot')) $('#ff-range-slot').innerHTML = rangeBlock(text);
    });
    wikiFor(sp).then(w => {
      if (!stillOpen() || !$('#ff-wiki')) return;
      if (!w) {                                             // no article that's surely this bird: just the habits
        $('#ff-wiki').remove();
        if (!$('.ff-about .ff-habits')) $('.ff-about').remove();
        return;
      }
      $('#ff-wiki').innerHTML = '<p>' + esc(w.text) + '</p><p class="ff-credit">From Wikipedia: <a href="' + esc(w.url) + '">' + esc(w.title) + '</a>, ' +
        '<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>';
      // How to recognise it: the same article's Description or Identification section (none, and it isn't shown)
      recogniseFor(sp, w).then(r => {
        if (!r || !stillOpen() || !$('#ff-recognise-slot')) return;
        const link = w.url.replace(/#.*$/, '') + '#' + encodeURIComponent(r.heading.replace(/ /g, '_'));
        $('#ff-recognise-slot').outerHTML = '<section class="ff-block ff-recognise"><h3>How to recognise it</h3><p>' + esc(r.text) + '</p>' +
          '<p class="ff-credit">Shortened from Wikipedia: <a href="' + esc(link) + '">' + esc(w.title) + ', “' + esc(r.heading) + '”</a>, ' +
          '<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p></section>';
      });
    });
    if (!soundsData) loadSounds().then(sounds => {
      if (stillOpen() && $('#ff-sounds-slot')) $('#ff-sounds-slot').innerHTML = soundsBlock(sounds[sp.sci] || []);
    });
  }

  /**
   * "About the bird": Wikipedia's summary (slotted in when it arrives) and the habits paragraph,
   * written by code from the trait data. Grey lines hold Wikipedia's place while it loads.
   */
  const aboutBlock = f => '<section class="ff-block ff-about"><h3>About the bird</h3><div id="ff-wiki" class="ff-wiki">' + skeleton('text', 3) + '</div>' +
    (f.habits ? '<p class="ff-habits">' + esc(f.habits) + ' <span class="src">BIRDBASE · AVONET</span></p>' : '') + '</section>';

  // Wikipedia's summary of a species: asked for by its scientific name (which also finds renamed
  // species), then by its English name if that didn't find this bird. Remembered for the visit.
  // Only the species' name goes to Wikipedia. wikiSummary_ checks the article really is this bird.
  const wikiCache = new Map();
  function wikiFor(sp) {
    if (wikiCache.has(sp.sci)) return wikiCache.get(sp.sci);
    const ask = title => fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')) + '?redirect=true')
      .then(r => (r.ok ? r.json() : null)).catch(() => null);
    const p = ask(sp.sci).then(page => wikiSummary_(sp, page) || ask(sp.common).then(page2 => wikiSummary_(sp, page2)));
    wikiCache.set(sp.sci, p);
    p.then(w => { if (!w) wikiCache.delete(sp.sci); });      // nothing found (or offline): try again next time
    return p;
  }

  // The article's plain text, for How to recognise it: asked for by the title wikiFor found (so it's surely this bird),
  // only once that's known. Its Description or Identification section is picked out by wikiRecognise_ (tested).
  const recogniseCache = new Map();
  function recogniseFor(sp, w) {
    if (recogniseCache.has(sp.sci)) return recogniseCache.get(sp.sci);
    const p = fetch('https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&formatversion=2&origin=*&titles=' +
        encodeURIComponent(w.title)).then(r => (r.ok ? r.json() : null))
      .then(j => { const page = j && j.query && j.query.pages && j.query.pages[0]; return page && page.extract ? wikiRecognise_(page.extract) : null; })
      .catch(() => null);
    recogniseCache.set(sp.sci, p);
    return p;
  }

  /** The fact file's "Where it lives" (AviList's range text) and "Sounds" sections. */
  const rangeBlock = text => (text ? '<section class="ff-block ff-range"><h3>Where it lives</h3><p>' + esc(text) + ' <span class="src">AviList</span></p></section>' : '');
  const soundsBlock = recs => (recs.length ? '<section class="ff-block ff-sounds"><h3>Sounds</h3><div class="sounds">' + recs.map(soundPlayer).join('') + '</div>' +
    '<p class="ff-credit">Recordings from <a href="https://xeno-canto.org">xeno-canto</a>, shared by their recordists.</p></section>' : '');

  // ---------- Getting ready for what's likely next ----------
  // Once the dashboard has drawn, while the visitor looks at it: fetch what fact files and
  // questions need (about 1 MB, compressed), build the question tables, and wake Lyrebird.
  // Apps Script takes a few seconds to answer its first request after a quiet spell; a plain
  // visit to its address (no AI, nothing counted) gets that wait over before anyone asks.
  let warmedUp = false;
  function warmUp() {
    if (warmedUp) return;
    warmedUp = true;
    const later = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 4000 }) : f => setTimeout(f, 2000);
    later(() => {
      // (Only Apps Script needs waking; the Cloudflare Worker, when there is one, answers straight away.)
      if (LYREBIRD_URL && !LYREBIRD_FAST_URL) fetch(LYREBIRD_URL, { mode: 'no-cors' }).catch(() => {});
      askTables().catch(() => {});
      loadOtherNames(); loadRanges();              // (not the 4 MB of recordings: they're fetched when Test yourself or a fact file is opened)
      loadCoarseWorld().catch(() => {});        // for fact files' range maps
    });
  }

  // ---------- The range map: GBIF records by season, drawn in the page's own colours ----------
  // GBIF (gbif.org) gathers bird records from eBird, museums and other surveys. Its map service
  // sends the records for a species and months as a grid of cells (vector tiles); zoom 1 is four
  // tiles, cells of about 150 km. Two seasons, so eight small requests, made only when a fact file opens.
  // Only eBird's records are asked for: eBird's reviewers check unusual sightings (a Hobby in
  // December, say), so far fewer mistakes and wrong dates get through than in GBIF's other sources.
  // A species with no eBird records on GBIF falls back to every source.
  const GBIF = 'https://api.gbif.org/';
  const EBIRD_ON_GBIF = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e';     // "EOD – eBird Observation Dataset"
  const gbifKeys = new Map(), rangeCache = new Map();
  // Some AviList species are under another name on GBIF (renamed, or spelled differently), or are
  // recent splits GBIF still files under the species they were split from: tools/build-other-names.js
  let otherNamesLoading = null;
  const loadOtherNames = () => (otherNamesLoading = otherNamesLoading || fetch('data/other-names.json')
    .then(r => (r.ok ? r.json() : null)).catch(() => null).then(j => j || { renamed: {}, splitFrom: {} }));
  /** GBIF's key for one name, by strict match; asked again as a bird if the name is also a plant or insect. */
  const gbifMatch = name => ['', '&kingdom=Animalia&class=Aves'].reduce((found, extra) => found.then(key => key ||
    fetch(GBIF + 'v1/species/match?rank=SPECIES&strict=true' + extra + '&name=' + encodeURIComponent(name))
      .then(r => (r.ok ? r.json() : null))
      .then(m => (m && m.usageKey && m.rank === 'SPECIES' && m.matchType === 'EXACT' ? m.acceptedUsageKey || m.usageKey : null))), Promise.resolve(null));
  /** { key, as }: GBIF's key for a species, and the other name it was found under (if any). */
  async function gbifKey(sci) {
    if (!gbifKeys.has(sci)) {
      gbifKeys.set(sci, (async () => {
        const key = await gbifMatch(sci);
        if (key) return { key, as: '' };
        const other = (await loadOtherNames()).renamed[sci];
        const otherKey = other ? await gbifMatch(other) : null;
        return { key: otherKey, as: otherKey ? other : '' };
      })());
    }
    return gbifKeys.get(sci);
  }
  async function seasonTiles(key, months, dataset) {
    const tiles = await Promise.all([[0, 0], [0, 1], [1, 0], [1, 1]].map(async ([x, y]) => {
      const res = await fetch(GBIF + 'v2/map/occurrence/adhoc/1/' + x + '/' + y + '.mvt?taxonKey=' + key + '&' + months +
        (dataset ? '&datasetKey=' + dataset : '') +
        '&basisOfRecord=HUMAN_OBSERVATION&occurrenceStatus=PRESENT&hasGeospatialIssue=false&mode=GEO_CENTROID&srs=EPSG:3857');
      if (!res.ok) throw new Error('GBIF ' + res.status);
      const buf = new Uint8Array(await res.arrayBuffer());
      return buf.length ? readMvtPoints_(buf).points : [];
    }));
    return tiles.flat();
  }
  // Range maps already drawn are remembered in this browser for a month (the 40 most recent),
  // so opening the same bird again needs no GBIF requests. Only the grid squares are kept.
  const RANGE_STORE = 'lifelist.rangeMaps.v1', RANGE_KEEP = 40, RANGE_DAYS = 30;
  const rangeStore = () => { try { return JSON.parse(localStorage.getItem(RANGE_STORE) || '{}'); } catch (e) { return {}; } };
  function savedRange(sci) {
    const r = rangeStore()[sci];
    if (!r || Date.now() - r.t > RANGE_DAYS * 864e5) return null;
    const cells = r.cells.map(([hash, season, total]) => ({ hash, box: geohashBox_(hash), season, total })).filter(c => c.box);
    return { cells, key: r.key, ebird: r.ebird, as: r.as };
  }
  function saveRange(sci, range) {
    if (!range.key) return;                                  // not found on GBIF: ask again next time
    try {
      const all = rangeStore();
      all[sci] = { t: Date.now(), key: range.key, ebird: range.ebird, as: range.as, cells: range.cells.map(c => [c.hash, c.season, c.total]) };
      const keep = Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(0, RANGE_KEEP);
      localStorage.setItem(RANGE_STORE, JSON.stringify(Object.fromEntries(keep.map(k => [k, all[k]]))));
    } catch (e) { /* storage full or blocked: the map is just fetched again next time */ }
  }
  function loadRange(sci) {
    const saved = !rangeCache.has(sci) && savedRange(sci);
    if (saved) rangeCache.set(sci, Promise.resolve(saved));
    if (!rangeCache.has(sci)) {
      const p = gbifKey(sci).then(async ({ key, as }) => {
        if (!key) return { cells: [], key: null };
        const seasons = dataset => Promise.all([seasonTiles(key, 'month=6,7', dataset), seasonTiles(key, 'month=12&month=1', dataset)]);
        let [june, december] = await seasons(EBIRD_ON_GBIF), ebird = true;
        if (!june.length && !december.length) { [june, december] = await seasons(null); ebird = false; }
        return { cells: seasonCells_(june, december), key, ebird, as };
      });
      p.then(r => saveRange(sci, r), () => rangeCache.delete(sci));   // remembered; or, if it failed, tried again next time
      rangeCache.set(sci, p);
    }
    return rangeCache.get(sci);
  }
  let worldShapes = null;
  const loadWorld = () => (worldShapes = worldShapes || (countryShapes ? Promise.resolve(countryShapes)
    : fetch(WORLD_URL).then(r => r.json())));
  let coarseWorld = null;
  const loadCoarseWorld = () => (coarseWorld = coarseWorld || fetch(COARSE_WORLD_URL).then(r => r.json()));

  async function drawRangeMap(sp, sightings, first) {
    const box = $('#ff-map');
    if (!box) return;
    try {
      const [range, world, other] = await Promise.all([loadRange(sp.sci), loadCoarseWorld(), loadOtherNames()]);
      if ($('#ff-map') !== box) return;                      // another bird was opened meanwhile
      // A recent split: GBIF still files its records under the species it was split from
      const parent = !range.cells.length && other.splitFrom[sp.sci];
      const parentSp = parent && checklist.species[checklist.bySci.get(parent.toLowerCase())];
      const splitNote = parent ? 'No range map yet: this species was recently split from ' +
        (parentSp ? esc(parentSp.common) + ' (<i>' + esc(parent) + '</i>)' : '<i>' + esc(parent) + '</i>') +
        ', and GBIF still files its records under that species.' : '';
      if (!range.cells.length && !sightings.length) {
        box.innerHTML = '<p class="ai-note">' + (splitNote || 'No mapped records for this species on GBIF.') + '</p>';
        return;
      }
      box.innerHTML = rangeMapSvg_(range.cells, world, sightings, first);
      if (first) $('#ff-first') && ($('#ff-first').hidden = false);
      if (splitNote) $('#ff-map-credit').innerHTML = splitNote + ' Only your own sightings are shown.';
      else if (range.key) $('#ff-map-credit').innerHTML = (range.ebird ? 'eBird records' : 'Records (none from eBird, so from all sources)') +
        ', via <a href="https://www.gbif.org/species/' + range.key + '">GBIF.org</a>' +
        (range.as ? ', where it\'s listed as <i>' + esc(range.as) + '</i>' : '') + '. ' +
        'June–July is winter in the south.';
    } catch (e) {
      if ($('#ff-map') === box) box.innerHTML = '<p class="ai-note">The map couldn\'t be loaded just now (' + esc(e.message) + ').</p>';
    }
  }

  /** For a recent split with no measurements of its own: why, in place of a gap. */
  function splitSizeNote(f, parent) {
    if (!parent || f.size.some(x => x.label === 'Wingspan' || x.label === 'Folded wing')) return '';
    const p = checklist.species[checklist.bySci.get(parent.toLowerCase())];
    return '<p class="ai-note">' + (f.size.length ? 'No measurements' : 'No size facts') + ' yet: it was recently split from ' +
      (p ? esc(p.common) : '<i>' + esc(parent) + '</i>') + ', and the data still counts them as one.</p>';
  }

  /** Nest types, each with its drawing (nest-icons.js) where it has one. */
  const nestWithIcons = types => types.map(t => '<span class="with-nest">' +
    (NEST_ICONS_[t] ? '<span class="icon nest" title="' + esc(NEST_ICONS_[t].label) + '">' + nestIconSvg_(t, 20) + '</span>' : '') + esc(t) + '</span>');

  // ---------- Size comparison: the bird beside a person, or beside a hand if it's small ----------
  const PERSON_MM = 1750, HAND_MM = 190;
  const PERSON = '<circle cx="30" cy="11" r="9.5"/><path d="M19 24c5-2.5 17-2.5 22 0 3 1.2 4.6 3.8 5 7l4 30c.4 3.2-3.6 4.2-4.6 1.2L41 37v24l-1.6 63c-.1 3.4-6.8 3.4-7 0L30.6 74h-1.2l-1.8 50c-.2 3.4-6.9 3.4-7 0L19 61V37l-4.4 25.2c-1 3-5 2-4.6-1.2l4-30c.4-3.2 2-5.8 5-7Z"/>';     // 128 tall
  // An open hand, palm on, fingers spread a little (one smooth outline): about 100 wide, 128 tall
  const HAND = '<path d="M36 128 C27 126 21 116 19 104 C17 96 12 86 7 77 C2 68 -2 60 1 55 C4 50 9 51 12 56 C16 63 21 72 25 79 C27 82 29 80 30 74 L17.6 19.6 A6.6 6.6 0 0 1 30.4 16.4 L43 62 Q44.5 65 46 60 L43.2 6.4 A6.8 6.8 0 0 1 56.8 5.6 L60 59 Q61.5 63 63 60 L69.6 13.1 A6.5 6.5 0 0 1 82.4 14.9 L76 63 Q77.5 67 79 64 L89.2 27.4 A6 6 0 0 1 100.8 30.6 L91 68 C92 80 92 98 88 111 C83 122 73 128 60 128 C50 128 43 129 36 128Z"/>';

  // Where the bird is inside a sticker (the pictures have transparent space around the bird), as
  // fractions of the picture: { l, t, r, b }. Measured once per bird from its small thumbnail.
  const birdBoxes = new Map();
  function birdBox(thumb) {
    if (!birdBoxes.has(thumb)) {
      birdBoxes.set(thumb, new Promise(done => {
        const img = new Image();
        img.onload = () => {
          try {
            const n = img.naturalWidth, m = img.naturalHeight, c = document.createElement('canvas');
            c.width = n; c.height = m;
            const g = c.getContext('2d'); g.drawImage(img, 0, 0);
            const a = g.getImageData(0, 0, n, m).data;
            let l = n, r = -1, t = m, b = -1;
            for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
              if (a[(y * n + x) * 4 + 3] > 24) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
            }
            done(r < 0 ? null : { l: l / n, t: t / m, r: (r + 1) / n, b: (b + 1) / m, aspect: m / n });   // aspect: the picture's height ÷ width
          } catch (e) { done(null); }
        };
        img.onerror = () => done(null);
        img.src = thumb;
      }));
    }
    return birdBoxes.get(thumb);
  }

  // The size comparison. box: where the bird is in its picture (birdBox), so its feet can stand on
  // the ground line and its length can be measured from the bird, not the picture.
  function sizeComparison(f, row, box) {
    const len = estimateLength_(row, birdShape_(f.familyLatin, f.order));
    if (!len || !f.sticker) return '';
    const bb = box || { l: 0.1, t: 0.1, r: 0.9, b: 0.95, aspect: 1 };   // a guess until it's measured
    const small = len <= 200, refMm = small ? HAND_MM : PERSON_MM, H = 150;   // a hand only for birds of 20 cm or less
    const px = H / refMm;                                      // pixels per millimetre
    const w = Math.max(6, pictureWidth_(len, bb, f.familyLatin) * px);   // picture width that makes the bird itself to scale (no taller than it stands)
    const h = w * bb.aspect;                                   // the pictures aren't square
    const inset = small ? Math.round(5 * H / 128) : 0;        // room for the hand's thumb, which reaches left
    const refW = (small ? 103 : 64) * H / 128 + inset;
    const tall = Math.max(H, (bb.b - bb.t) * h), ground = tall + 4;   // room for whichever is taller, so nothing is cut off
    const birdX = refW + 14 - bb.l * w, birdY = ground - bb.b * h;   // the bird's feet on the ground line
    const cm = len >= 1000 ? (len / 1000).toFixed(1).replace(/\.0$/, '') + ' m' : Math.round(len / 10) + ' cm';
    // Just the picture: the length is in its label for screen readers, and in a tooltip
    return '<figure class="ff-size" title="About ' + esc(cm) + ' long (estimated)">' +
      '<svg viewBox="0 ' + Math.round(ground - tall - 2) + ' ' + Math.round(refW + 18 + Math.max((bb.r - bb.l) * w, 40)) + ' ' + Math.round(tall + 6) + '" preserveAspectRatio="xMinYMax meet"' +
        ' role="img" aria-label="' + esc(f.common) + ', about ' + esc(cm) + ' long, to scale beside ' + (small ? 'a hand' : 'a person') + '">' +
        '<g class="ref" transform="translate(' + inset + ' ' + Math.round(ground - H) + ') scale(' + (H / 128).toFixed(3) + ')">' + (small ? HAND : PERSON) + '</g>' +
        '<image href="' + esc(f.sticker.full) + '" x="' + birdX.toFixed(1) + '" y="' + birdY.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '"/>' +
        '<line class="ground" x1="0" x2="100%" y1="' + ground + '" y2="' + ground + '"/>' +
      '</svg></figure>';
  }

  // Once the bird's place in its picture is measured: redraw the size comparison with its feet on
  // the line, and lift the fact file's picture so the bird's head lines up with its name
  async function fitFactFileBird(f, row) {
    if (!f.sticker) return;
    const box = await birdBox(f.sticker.thumb);
    const body = $('#factfile-body');
    if (!box || !body || !body.querySelector('#factfile-title') || $('#factfile-title').textContent !== f.common) return;   // another bird is open
    const size = body.querySelector('.ff-size');
    if (size) size.outerHTML = sizeComparison(f, row, box);
    const pic = body.querySelector('.ff-picture img');
    if (pic) {
      const h = pic.getBoundingClientRect().height || 260;
      pic.style.marginTop = -Math.round(box.t * h) + 'px';
      pic.style.marginBottom = -Math.round((1 - box.b) * h) + 'px';
    }
  }

  function factFileHtml(f, row, recordings, splitFrom) {
    const list = (title, facts) => facts.length ? '<section class="ff-block"><h3>' + esc(title) + '</h3><dl>' +
      facts.map(x => '<div><dt>' + esc(x.label) + '</dt><dd>' +
        (x.label === 'Main habitat' && HABITAT_ICONS_[x.value] ? '<span class="icon habitat">' + habitatIconSvg_(x.value, 20) + '</span>' + esc(x.value)
          : x.nest ? nestWithIcons(x.nest).join(' <span class="or">or</span> ')
            : x.sites ? x.sites.map((st, i) => '<span class="with-nest">' + (NEST_SITE_ICONS_[st] ? '<span class="icon nest" title="' + esc(NEST_SITE_ICONS_[st].label) + '">' +
                nestSiteIconSvg_(st, 20) + '</span>' : '') + esc(nestSiteWords_(st, i > 0)) + '</span>').join(' <span class="or">or</span> ') + ' <span class="or">(type not recorded)</span>'
            : x.missing ? '<span class="not-recorded">' + esc(x.value) + '</span>'
            : esc(x.value)) +
        (x.source ? ' <span class="src">' + esc(x.source) + '</span>' : '') + '</dd></div>').join('') + '</dl></section>' : '';
    const rec = f.records;
    const records = rec
      ? '<section class="ff-block ff-mine"><h3>Your records</h3><dl>' +
        '<div><dt>First seen</dt><dd>' + esc(date(new Date(rec.firstSeen + 'T12:00:00'))) +
          (rec.firstPlace ? ' · ' + (rec.checklist ? '<a href="https://ebird.org/checklist/' + encodeURIComponent(rec.checklist) + '">' + esc(rec.firstPlace) + '</a>' : esc(rec.firstPlace)) : '') + '</dd></div>' +
        '<div><dt>On your checklists</dt><dd>' + num(rec.checklists) + '</dd></div>' +
        (rec.countries.length ? '<div><dt>Countries</dt><dd>' + esc(rec.countries.join(', ')) + '</dd></div>' : '') +
        (rec.places.length ? '<div><dt>Places</dt><dd>' + esc(rec.places.slice(0, 12).join(', ')) + (rec.places.length > 12 ? ' and ' + num(rec.places.length - 12) + ' more' : '') + '</dd></div>' : '') +
        '</dl></section>'
      : '<section class="ff-block ff-mine"><h3>Your records</h3><p class="ai-note">Not on your list yet.</p></section>';
    const regions = f.worldwide ? 'Found worldwide' : f.regions.join(', ');
    return '<div class="ff-top">' +
        '<figure class="ff-picture">' + (f.sticker
          ? '<img src="' + esc(f.sticker.full) + '" alt="Illustration of a ' + esc(f.common) + '" width="320" height="320">' +
            '<figcaption><span class="ai-label">AI illustration</span> ' + esc(stickers.credit.replace(/, CC BY 4.0$/, '')) +
              ' · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></figcaption>'
          : '<div class="ff-none">' + birdIconSvg_(birdShape_(f.familyLatin, f.order), 96) + '<p class="ai-note">No illustration for this species.</p></div>') +
        '</figure>' +
        '<div class="ff-head"><h2 id="factfile-title">' + esc(f.common) + '</h2>' +
          (localName(f.i) ? '<p class="ff-local" lang="' + esc(names.lang) + '">' + esc(localName(f.i)) + ' <span class="src">' + esc(names.label) + '</span></p>' : '') +
          '<p class="sci">' + esc(f.sci) + '</p>' +
          '<p class="ff-family">' + esc(f.family) + ' · <span class="sci">' + esc(f.familyLatin) + '</span> · ' + esc(f.order) + '</p>' +
          (f.iucn ? '<p class="ff-iucn">' + iucnBadge(f.iucn) + ' ' + esc(f.iucnName) + ' <span class="src">IUCN Red List</span></p>' : '') +
          (f.tags.length ? '<p class="ff-tags">' + f.tags.map(t => '<span class="tag">' + esc(t) + '</span>').join('') + '</p>' : '') +
          (regions ? '<p class="ff-regions"><strong>Regions:</strong> ' + esc(regions) + '</p>' : '') +
        '</div></div>' +
      aboutBlock(f) + '<div id="ff-recognise-slot"></div>' +
      '<div id="ff-range-slot">' + rangeBlock(f.range) + '</div>' +
      '<section class="ff-block"><h3>Range map</h3><div id="ff-map" class="ff-map"><p class="working">Loading the map…</p></div>' +
        '<ul class="ff-legend"><li><span class="sw june"></span>Recorded in June–July</li><li><span class="sw december"></span>December–January</li>' +
        '<li><span class="sw both"></span>Year-round</li>' + (f.seen ? '<li><span class="sw mine"></span>Your sightings</li><li id="ff-first" hidden><span class="sw first">★</span>Your first sighting</li>' : '') + '</ul>' +
        '<p id="ff-map-credit" class="ff-credit"></p></section>' +
      nearBlock(f) +
      '<div class="ff-grid"><div>' + list('Size', f.size) + splitSizeNote(f, splitFrom) + sizeComparison(f, row) + '</div>' + list('Life', f.life) + '</div>' +
      '<div id="ff-sounds-slot">' + soundsBlock(recordings || []) + '</div>' +
      records + mediaBlock(f) +
      (f.links.length ? '<p class="ff-links">More: ' + f.links.map(l => '<a href="' + esc(l.url) + '">' + esc(l.label) + '</a>').join(' · ') + '</p>' : '') +
      '<p class="ff-share"><button type="button" class="button small" data-bird-link="' + esc(f.common) + '">Copy a link to this bird</button>' +
        (navigator.share ? ' <button type="button" class="button small" data-bird-send="' + esc(f.common) + '">' + SHARE_ICON + 'Send…</button>' : '') +
        ' <span class="ff-share-note ai-note" aria-live="polite"></span></p>';
  }

  // ---------- Your own photos and recordings, from the Macaulay Library numbers in your eBird file ----------
  // The pictures load from the Macaulay Library itself (Cornell); a recording (or anything without a picture) shows as a link.
  const ML_SHOW = 6;
  let mediaFile = null, mediaCache = new Map();
  function mediaBlock(f) {
    if (!current) return '';
    if (mediaFile !== current) { mediaFile = current; mediaCache = new Map(); }
    const i = checklist.bySci.get(String(f.sci || '').toLowerCase());
    if (i === undefined) return '';
    if (!mediaCache.has(i)) mediaCache.set(i, mediaFor_(current.rows, { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() }, i));
    const list = mediaCache.get(i);
    if (!list.length) return '';
    return '<section class="ff-block ff-media"><h3>Your photos and sounds</h3><ul class="ff-media-list">' + list.slice(0, ML_SHOW).map(m =>
      '<li><a href="https://macaulaylibrary.org/asset/' + m.id + '" target="_blank" rel="noopener">' +
        '<img class="ff-ml" src="https://cdn.download.ams.birds.cornell.edu/api/v2/asset/' + m.id + '/320" alt="Your ' + esc(f.common) + (m.date ? ', ' + esc(date(new Date(m.date + 'T12:00:00'))) : '') + '" loading="lazy" width="160" height="120">' +
        '<span class="ff-ml-cap">' + (m.date ? esc(date(new Date(m.date + 'T12:00:00'))) : 'ML' + m.id) + '</span></a></li>').join('') + '</ul>' +
      (list.length > ML_SHOW ? '<p class="ai-note">And ' + num(list.length - ML_SHOW) + ' more on the <a href="https://macaulaylibrary.org" target="_blank" rel="noopener">Macaulay Library</a>.</p>' : '') +
      '<p class="ff-credit">Your own uploads to eBird, from the Macaulay Library (Cornell Lab of Ornithology). A recording opens there to play.</p></section>';
  }
  // A recording (or a picture that won't load): the box says what it is and still links to it
  document.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('ff-ml')) return;
    const span = document.createElement('span');
    span.className = 'ff-ml-sound';
    span.textContent = '♪ Recording or video';
    img.replaceWith(span);
  }, true);

  // ---------- Where to see it near you: eBird's recent sightings of this bird within 50 km, nearest first ----------
  // Asked only when you press the button; your position is rounded to about a kilometre and goes only to eBird
  // (through Lyrebird), as for Explore's Around me. Remembered for ten minutes, so another fact file doesn't ask again.
  const FF_NEAR_KM = 50;
  let ffHere = null;                        // { lat, lng, at }
  function nearBlock(f) {
    const sp = checklist.species[checklist.bySci.get(String(f.sci || '').toLowerCase())];
    if (!sp || !sp.code || sp.extinct) return '';
    return '<section class="ff-block ff-near"><h3>Where to see it near you</h3>' +
      '<p class="ai-note">Reported to eBird within ' + FF_NEAR_KM + ' km of you in the last 30 days. Your position is rounded to about a kilometre.</p>' +
      '<button type="button" class="button small" data-ff-near="' + esc(sp.code) + '">' + PIN_ICON + 'Find it near me</button><div class="ff-near-out" aria-live="polite"></div></section>';
  }
  const herePos = () => new Promise((resolve, reject) => {
    if (ffHere && Date.now() - ffHere.at < 10 * 60 * 1000) { resolve(ffHere); return; }
    if (!navigator.geolocation) { reject(new Error('This browser can\'t tell where you are')); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      const round = x => Math.round(x * 100) / 100;
      ffHere = { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude), at: Date.now() };
      resolve(ffHere);
    }, err => reject(new Error(err.code === 1 ? 'No problem: your location stays private' : 'Your location couldn\'t be found just now')), { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-ff-near]');
    if (!b) return;
    const out = b.parentNode.querySelector('.ff-near-out');
    b.disabled = true;
    out.innerHTML = '<p class="working">Finding where you are, then asking eBird…</p>';
    try {
      const here = await herePos();
      const reply = await askLyrebird({ action: 'recent', near: { lat: here.lat, lng: here.lng, km: FF_NEAR_KM }, species: b.dataset.ffNear });
      if (!reply || !reply.ok || !Array.isArray(reply.places)) throw new Error((reply && reply.message) || 'no answer');
      const places = reply.places.filter(p => isFinite(p.lat) && isFinite(p.lng)).map(p => Object.assign({ km: kmBetween_(here, { lat: Number(p.lat), lng: Number(p.lng) }) }, p))
        .sort((x, y) => x.km - y.km);
      const km = k => (k < 10 ? (Math.round(k * 10) / 10).toFixed(1) : Math.round(k)) + ' km';
      out.innerHTML = places.length
        ? '<ol class="ff-near-list">' + places.slice(0, 8).map(p => '<li><strong>' + esc(km(p.km)) + '</strong> · ' + esc(p.loc || 'A reported sighting') +
            ' <span class="explore-when">' + esc(date(new Date(p.date + 'T12:00:00'))) + '</span> ' +
            '<a href="https://www.google.com/maps/search/?api=1&amp;query=' + Number(p.lat) + ',' + Number(p.lng) + '" target="_blank" rel="noopener">Map</a></li>').join('') + '</ol>' +
          (places.length > 8 ? '<p class="ai-note">And ' + num(places.length - 8) + ' more places further away.</p>' : '')
        : '<p class="ai-note">Not reported within ' + FF_NEAR_KM + ' km of you in the last ' + (reply.days || 30) + ' days.</p>';
    } catch (err) {
      out.innerHTML = '<p class="ai-note">' + esc(err.message) + '.</p>';
    } finally { b.disabled = false; }
  });

  // ---------- A link to a bird's fact file: ?bird=Common-Kingfisher ----------
  const birdLink = common => location.origin + location.pathname + '?bird=' + encodeURIComponent(String(common).replace(/ /g, '-'));
  document.addEventListener('click', async e => {
    const copy = e.target.closest('[data-bird-link]'), send = e.target.closest('[data-bird-send]');
    if (!copy && !send) return;
    const note = $('#factfile .ff-share-note'), name = (copy || send).dataset[copy ? 'birdLink' : 'birdSend'], url = birdLink(name);
    if (send) { try { await navigator.share({ title: name, text: name + ' on Life List', url }); } catch (err) { /* closed */ } return; }
    try { await navigator.clipboard.writeText(url); note.textContent = 'Link copied: it opens this fact file.'; } catch (err) { note.textContent = url; }
  });
  // A link opened: the bird's fact file opens as soon as a list is loaded (it shows your own records beside it)
  let pendingBird = new URLSearchParams(location.search).get('bird');
  if (pendingBird) {
    history.replaceState(null, '', location.pathname + location.hash);              // out of the address
    const invite = $('#friend-invite');
    invite.textContent = 'Someone sent you the fact file for ' + pendingBird.replace(/-/g, ' ') + '. Load your eBird file (or try the sample) and it opens, with your own records of it.';
    invite.hidden = false;
  }
  /** Called once a list is drawn: opens a linked bird's fact file, if a link was opened. */
  function openPendingBird() {
    if (!pendingBird || !current) return;
    if ($('#names-dialog').open) { $('#names-dialog').addEventListener('close', openPendingBird, { once: true }); return; }   // after Names to check
    const i = birdByName_(pendingBird, checklist);
    pendingBird = null;
    if (i >= 0) { $('#friend-invite').hidden = true; openFactFile(checklist.species[i].sci); }
  }

  // Any bird name button on the page opens its fact file
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.bird-link');
    if (b) openFactFile(b.dataset.sci, b);
  });
  $('#factfile-close').addEventListener('click', () => $('#factfile').close());
  $('#factfile').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });   // a click outside the card
  $('#factfile').addEventListener('close', () => {
    // Closing the card (button, Esc or a click outside) silences any recording still playing in it
    $('#factfile').querySelectorAll('audio').forEach(a => a.pause());
    if (factOpener && document.contains(factOpener)) factOpener.focus();
  });

