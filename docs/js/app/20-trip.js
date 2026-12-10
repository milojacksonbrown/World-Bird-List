  // ===== Part: The trip generator: stickers fitted into circles, the trip report and its route map. (docs/js/app/20-trip.js) =====
  // ---------- Stickers fitted into their circles ----------
  // The stickers are square pictures with the bird filling about 95% of the square, so a circle cuts its
  // corners off: spread wings and long tails were pressed against the edge or clipped. And the picture is
  // centred by its outline, so a long tail or neck pulls the body to one side (a parrot's sits up to 17% off).
  // So each sticker is measured once when it loads: it's nudged most of the way back to the middle by its
  // weight (the centre of its opaque pixels), then shrunk until its furthest point sits inside the circle.
  // The same numbers place it in the saved picture. (Lists without circles are left as they are.)
  const BALANCE_PULL = 0.7;                  // how much of the way back to the middle (all the way can crop a long tail)
  const FIT_RADIUS = 0.5;                    // the furthest point of the bird, as a share of the picture's width (inside the circle, with a margin)
  const stickerBalance = new Map();          // image address -> { x, y, scale }: x and y as fractions of its width
  function balanceOf(img) {
    const key = img.currentSrc || img.src;
    if (stickerBalance.has(key)) return stickerBalance.get(key);
    let out = { x: 0, y: 0, scale: 1 };
    try {
      const n = 48, c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d', { willReadFrequently: true });
      // The pictures aren't square (from 1.85 times wider than tall to 0.6): measured as the page shows them,
      // whole and in proportion in a square box (object-fit: contain), never stretched
      const f = containIn(img, n);
      g.drawImage(img, f.x, f.y, f.w, f.h);
      const d = g.getImageData(0, 0, n, n).data;
      let sx = 0, sy = 0, sa = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = d[(y * n + x) * 4 + 3]; sx += x * a; sy += y * a; sa += a; }
      if (sa) {
        // Where the middle will be (as a fraction of the picture), after the nudge
        const mx = 0.5 + ((sx / sa + 0.5) / n - 0.5) * BALANCE_PULL, my = 0.5 + ((sy / sa + 0.5) / n - 0.5) * BALANCE_PULL;
        let far = 0;                         // the bird's furthest point from it
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          if (d[(y * n + x) * 4 + 3] > 40) far = Math.max(far, Math.hypot((x + 0.5) / n - mx, (y + 0.5) / n - my));
        }
        const scale = far > FIT_RADIUS ? FIT_RADIUS / far : 1;
        out = { x: (0.5 - mx) * scale, y: (0.5 - my) * scale, scale };
      }
    } catch (e) { /* a picture from elsewhere can't be read: left as it is */ }
    stickerBalance.set(key, out);
    return out;
  }
  /** Where a picture sits, whole and in proportion, in a square of the given size: { x, y, w, h }. */
  function containIn(img, size) {
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1, k = size / Math.max(iw, ih);
    return { x: (size - iw * k) / 2, y: (size - ih * k) / 2, w: iw * k, h: ih * k };
  }
  const balanceImg = img => {
    const b = balanceOf(img);
    if (b.x || b.y || b.scale !== 1) img.style.transform = 'translate(' + (b.x * 100).toFixed(1) + '%, ' + (b.y * 100).toFixed(1) + '%) scale(' + b.scale.toFixed(3) + ')';
  };
  // Load events don't bubble: listen on the way down, for stickers in circles
  document.addEventListener('load', e => {
    if (e.target.tagName === 'IMG' && e.target.closest && e.target.closest('.day-family .icon.sticker, .share-bird .icon.sticker')) balanceImg(e.target);
  }, true);

  // A sticker that fails to load is swapped for the silhouette (error events don't bubble, so this listens on the way down)
  document.addEventListener('error', e => {
    const box = e.target.closest && e.target.closest('.icon.sticker');
    if (!box) return;
    box.classList.remove('sticker');
    box.innerHTML = birdIconSvg_(box.dataset.shape, Number(box.dataset.size) || 26);
  }, true);

  /** An IUCN Red List category as a coloured badge (green for Least Concern through to red for Critically Endangered). */
  const IUCN_CODES = ['LC', 'NT', 'VU', 'EN', 'CR', 'EW', 'EX', 'DD'];
  const iucnBadge = code => {
    const c = String(code || '').split(' ')[0].toUpperCase();
    return IUCN_CODES.includes(c) ? '<span class="iucn iucn-' + c + '" title="' + esc(IUCN_NAMES_[c]) + '">' + c + '</span>' : esc(code);
  };

  /** A bird's name as a button that opens its fact file. */
  /**
   * Grey shapes where results are about to appear (a list of birds, or lines of text), so the page
   * doesn't jump when they arrive. Decoration only: the words beside them say what's happening.
   */
  const skeleton = (kind, n) => '<div class="skeleton ' + kind + '" aria-hidden="true">' + Array.from({ length: n }, (_, k) => kind === 'rows'
    ? '<div class="sk-row"><span class="sk-dot"></span><span class="sk-lines"><span class="sk-bar" style="width:' + (55 + (k * 17) % 35) + '%"></span><span class="sk-bar short"></span></span></div>'
    : '<span class="sk-bar" style="width:' + (k === n - 1 ? 60 : 92 + (k * 3) % 8) + '%"></span>').join('') + '</div>';
  const birdButton = (sci, inner) => '<button type="button" class="bird-link" data-sci="' + esc(sci) + '">' + inner + '</button>';

  function liferItem(l) {
    return '<li><span class="date">' + esc(date(l.date)) + '</span>' +
      '<span class="who">' + birdIcon(l.sci, l.familyLatin, l.order, 30) +
        '<span>' + birdButton(l.sci, '<span class="name">' + esc(l.common) + '</span>') + localNameHtml(l.i) + ' <span class="sci">' + esc(l.sci) + '</span></span></span>' +
      // Link only real eBird checklist IDs ("S123…"); the sample data's are made up
      '<span class="where">' + (/^S\d+$/.test(l.checklist)
        ? '<a href="https://ebird.org/checklist/' + encodeURIComponent(l.checklist) + '">' + esc(l.place || 'eBird checklist') + '</a>'
        : esc(l.place)) + '</span></li>';
  }

  function renderLifers() {
    const all = current ? current.d.lifers : [];
    const q = $('#lifer-search').value.trim();
    const matches = filterLifers_(all, q);
    const shown = q ? matches : matches.slice(0, lifersShown);   // a search shows every match
    $('#lifers').innerHTML = shown.map(liferItem).join('') ||
      '<li class="none">' + (q ? 'No lifers match “' + esc(q) + '”.' : 'No countable species found in this file.') + '</li>';
    $('#lifer-count').textContent = q
      ? num(matches.length) + ' lifer' + (matches.length === 1 ? '' : 's') + ' match “' + q + '”'
      : 'Showing ' + num(shown.length) + ' of ' + num(all.length) + ' lifers';
    // Below the list: longer lists to choose from, and Show fewer once it's longer than the first 10.
    // Show fewer is also at the top, so a long list can be closed without scrolling to its end.
    const longer = !q && shown.length > LIFERS_FIRST;
    const options = q ? [] : LIFERS_STEPS.filter(n => n > shown.length && n < all.length)
      .map(n => '<button type="button" class="button small" data-show="' + n + '" aria-controls="lifers">Show latest ' + n + '</button>')
      .concat(shown.length < all.length ? ['<button type="button" class="button small" data-show="all" aria-controls="lifers">Show all ' + num(all.length) + '</button>'] : []);
    $('#lifers-more').innerHTML = options.join('') +
      (longer ? '<button type="button" class="button small lifers-fewer" data-show="fewer" aria-controls="lifers">Show fewer</button>' : '');
    $('.lifer-tools .lifers-fewer').hidden = !longer;
  }

  $('#lifer-search').addEventListener('input', renderLifers);
  // One handler for every Show button, at the top and the bottom of the list
  $('#lifers-title').closest('section').addEventListener('click', e => {
    const b = e.target.closest('[data-show]');
    if (!b || !current) return;
    const v = b.dataset.show, total = current.d.lifers.length;
    lifersShown = v === 'fewer' ? LIFERS_FIRST : v === 'all' ? total : Number(v);
    renderLifers();
    redrawTrail();                                           // the page changed height
    // after collapsing a long list, bring the section back into view
    if (v === 'fewer') $('#lifers-title').scrollIntoView({ block: 'nearest' });
  });

  // ---------- Your trips: one day's checklists (or a trip's) put back together ----------
  // A picture of the day rather than a table: the stops on a map in the order you went, the species
  // adding up through the day, and every bird as its sticker, lifers ringed in gold. Worked out in the
  // browser from the export (dayReport_ in dashboard-data.js); only the optional write-up leaves it.
  let dayRange = null;                       // { from, to } being shown
  let dayData = null;                        // its report (dayReport_)
  let dayMap = null, dayMarkers = [];
  let dayStory = null;                       // { key, html }: the write-up for the range shown, if asked for
  let wallMode = 'all';                      // the sticker wall: every bird, or just the lifers

  const isoDate = s => new Date(s + 'T12:00:00');
  const longDay = s => isoDate(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDay = s => isoDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  /** "19th March – 22nd April 2026", "17th–23rd July 2026" or "9th May 2026": the share card's date line. */
  function ordinalRange(from, to) {
    if (wholeYear_(from, to)) return String(wholeYear_(from, to));            // a whole year: just the year
    const nth = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
    const a = isoDate(from), b = isoDate(to), month = d => d.toLocaleDateString('en-GB', { month: 'long' });
    if (from === to) return nth(a.getDate()) + ' ' + month(a) + ' ' + a.getFullYear();
    if (a.getFullYear() !== b.getFullYear()) return nth(a.getDate()) + ' ' + month(a) + ' ' + a.getFullYear() + ' – ' + nth(b.getDate()) + ' ' + month(b) + ' ' + b.getFullYear();
    if (a.getMonth() !== b.getMonth()) return nth(a.getDate()) + ' ' + month(a) + ' – ' + nth(b.getDate()) + ' ' + month(b) + ' ' + b.getFullYear();
    return nth(a.getDate()) + '–' + nth(b.getDate()) + ' ' + month(b) + ' ' + b.getFullYear();
  }
  /** "17–23 July 2026", "28 June – 3 July 2026", or one long date for a single day. */
  function rangeText(from, to) {
    if (from === to) return longDay(from);
    if (wholeYear_(from, to)) return String(wholeYear_(from, to));            // a whole year: just the year
    const a = isoDate(from), b = isoDate(to), month = d => d.toLocaleDateString('en-GB', { month: 'long' });
    if (a.getFullYear() !== b.getFullYear()) return shortDay(from) + ' – ' + shortDay(to);
    if (a.getMonth() !== b.getMonth()) return a.getDate() + ' ' + month(a) + ' – ' + b.getDate() + ' ' + month(b) + ' ' + b.getFullYear();
    return a.getDate() + '–' + b.getDate() + ' ' + month(b) + ' ' + b.getFullYear();
  }
  const hhmm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');
  const kmText = k => (k < 10 ? (Math.round(k * 10) / 10).toLocaleString('en-GB') : num(Math.round(k))) + ' km';
  const minsText = m => (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '') : m + ' min').trim();
  const stateName = code => (exploreRegions ? regionName(code) : code);
  /** A stop's place, for headlines: its county, else its state, else its country. */
  const placeOf = s => s.county || (s.state.length > 2 ? stateName(s.state) : '') || countryName(s.state.slice(0, 2));
  /** A location name without eBird's "(-36.83, 144.27)" coordinates at the end. */
  const tidyLoc = s => String(s || '').replace(/\s*\((-?\d+\.\d+,\s*-?\d+\.\d+|approx\.)\)\s*$/, '');
  /** A short name for labels: up to the first comma ("Epsom, Victoria, AU" -> "Epsom"). */
  const shortLoc = s => tidyLoc(s).split(',')[0].trim();

  /** Under "Distance travelled": its two parts (between stops, as the crow flies; on the checklists themselves, and how much of that was driven). */
  /** The share symbol (three linked dots), as used for sharing across phones and computers. */
  const SHARE_ICON = '<svg class="share-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/>' +
    '<circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8 15.7 6.3M8.3 13.2l7.4 4.5"/></svg>';

  const distanceNote = t => [t.kmBetween >= 0.5 ? kmText(t.kmBetween) + ' between stops' : '',
    t.kmLogged ? kmText(t.kmLogged) + ' on checklists' + (t.kmByCar >= 0.5 ? ' (' + kmText(t.kmByCar) + ' by car)' : '') : '']
    .filter(Boolean).join(' · ');

  function setupDayOut(d) {
    const days = (d.outings && d.outings.days) || [];
    $('#day-plate').hidden = !days.length;
    $('#section-nav a[href="#day-plate"]').hidden = !days.length;
    dayStory = null;
    if (!days.length) return;
    // Quick picks: your latest day, your biggest days (two lists or more if there are any) and your latest trips
    const multi = days.filter(x => x.lists >= 2);
    const biggest = (multi.length ? multi : days).slice().sort((a, b) => b.species - a.species || (a.date < b.date ? 1 : -1)).slice(0, 5);
    const trips = (d.outings.trips || []).slice(0, 5);
    const latest = days[0];                                   // the most recent day with a checklist
    // One dropdown, in three groups (the value is "from|to")
    const option = (from, to, text, species) => '<option value="' + from + '|' + to + '">' + esc(text) + ' · ' + num(species) + ' species</option>';
    $('#day-pick').innerHTML = '<option value="">Choose a day or trip</option>' +
      '<optgroup label="Your latest day">' + option(latest.date, latest.date, shortDay(latest.date), latest.species) + '</optgroup>' +
      '<optgroup label="Your biggest days">' + biggest.map(x => option(x.date, x.date, shortDay(x.date), x.species)).join('') + '</optgroup>' +
      (trips.length ? '<optgroup label="Your trips">' + trips.map(t => option(t.from, t.to, countryName(t.country) + ', ' + rangeText(t.from, t.to), t.species)).join('') + '</optgroup>' : '') +
      ((d.outings.years || []).length ? '<optgroup label="Your years">' + d.outings.years.map(y => option(y.from, y.to, y.year + ' in birds', y.species)).join('') + '</optgroup>' : '');
    const oldest = days[days.length - 1].date, newest = days[0].date;
    ['#day-from', '#day-to'].forEach(s => { $(s).min = oldest; $(s).max = newest; });
    clearDayOut();                                            // a new file clears the last one's report…
    const lastOut = latestOuting_(d.outings);                 // …and opens on your latest trip (or latest day out)
    if (lastOut) showDayOut(lastOut.from, lastOut.to);
  }

  // Reset: nothing chosen and nothing shown (no report, map or write-up), the dropdown and dates cleared
  /** The Your trips with nothing chosen: how it starts, and what Reset goes back to. */
  function clearDayOut() {
    dayMapRun++;                                         // a map still loading stops itself
    if (dayMap) { dayMap.remove(); dayMap = null; }
    dayMarkers = []; dayData = null; dayRange = null; dayStory = null; wallMode = 'all';
    $('#day-pick').value = '';
    $('#day-from').value = ''; $('#day-to').value = '';
    $('#day-report').innerHTML = '';
    redrawTrail();
  }
  $('#day-reset').addEventListener('click', clearDayOut);

  $('#day-pick').addEventListener('change', e => {
    const [from, to] = e.target.value.split('|');
    if (from) showDayOut(from, to);
  });
  $('#day-form').addEventListener('submit', e => {
    e.preventDefault();
    const from = $('#day-from').value, to = $('#day-to').value || from;
    if (from) showDayOut(from <= to ? from : to, from <= to ? to : from);
  });

  function showDayOut(from, to) {
    if (!current) return;
    dayRange = { from, to };
    $('#day-from').value = from;
    $('#day-to').value = from === to ? '' : to;
    // The dropdown shows the choice if it's one of its own, or "Choose a day or trip" for other dates
    const pick = $('#day-pick');
    pick.value = [...pick.options].some(o => o.value === from + '|' + to) ? from + '|' + to : '';
    const liferAt = new Map(current.d.lifers.map(l => [l.i, l.checklist]));
    const index = { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: getFixes() };
    dayData = dayReport_(current.rows, index, from, to, liferAt);
    renderDayOut(dayData);
  }

  function renderDayOut(r) {
    const box = $('#day-report');
    if (!r.stops.length) {
      box.innerHTML = '<p class="ai-note">No checklists on ' + esc(rangeText(r.from, r.to)) + '. Try one of your biggest days above.</p>';
      redrawTrail();
      return;
    }
    const t = r.totals, h = r.highlights, single = r.from === r.to;
    const days = current.d.outings.days;
    const at = days.findIndex(x => x.date === r.from);
    const older = single && at >= 0 ? days[at + 1] : null, newer = single && at > 0 ? days[at - 1] : null;
    // The title is the place: "A to B", or "A day out in A" if it all happened in one place. A trip is named
    // after its one county (or province) if every list was in it ("A trip in Suffolk"), else its country
    const countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const first = r.stops[0], last = r.stops[r.stops.length - 1];
    const area = single ? null : tripArea_(r.stops), year = wholeYear_(r.from, r.to);
    const where = year ? year + ' in birds' : !single ? 'A trip in ' + (area ? area.county || stateName(area.state) : countries.map(cc => countryInSentence_(cc, countryName(cc))).join(' and '))
      : placeOf(first) === placeOf(last) ? 'A day out in ' + placeOf(first) : placeOf(first) + ' to ' + placeOf(last);
    // Under it: the states or provinces (up to four) and the country, for a trip as for a day; across
    // several countries just the countries (up to six), as states from all over read as a jumble
    const regions = countries.length > 1 ? [] : [...new Set(r.stops.map(s => s.state).filter(s => s.length > 2))].slice(0, 4).map(stateName);
    const whereLine = regions.join(', ') + (regions.length ? ', ' : '') + countries.slice(0, countries.length > 6 ? 5 : 6).map(countryName).join(', ') +
      (countries.length > 6 ? ' and ' + num(countries.length - 5) + ' more' : '');
    const story = dayStory && dayStory.key === r.from + '|' + r.to ? dayStory.html : '';
    const stat = (n, label, of, kind) => '<div class="stat kind-' + kind + '"><span class="n">' + n + '</span><span class="label">' + esc(label) + '</span>' + (of ? '<span class="of">' + esc(of) + '</span>' : '') + '</div>';
    const birdName = i => checklist.species[i].common;

    // Highlights: a few things worth knowing, in words
    const cards = [];
    if (h.best !== null) cards.push(['place', 'Best stop', shortLoc(r.stops[h.best].loc) + ' · ' + num(r.stops[h.best].species.length) + ' species', h.best]);
    if (h.firstLifer) {
      const s = r.stops[h.firstLifer.stop];
      cards.push(['lifer', t.lifers > 1 ? 'First lifer' : 'Lifer', birdName(h.firstLifer.i) + ' · ' + shortLoc(s.loc) + (s.time !== null ? ', ' + hhmm(s.time) : ''), h.firstLifer.stop]);
    }
    if (h.bestDay) cards.push(['time', 'Best day', shortDay(h.bestDay.date) + ' · ' + num(h.bestDay.species) + ' species']);
    else if (h.start !== null) cards.push(['time', 'In the field', hhmm(h.start) + ' to ' + hhmm(h.end) + (t.fieldMinutes ? ' · ' + minsText(t.fieldMinutes) + ' of checklists' : '')]);

    // Every bird, as its sticker, by family (in checklist order); lifers ringed in gold
    const families = new Map();
    r.species.slice().sort((a, b) => a.i - b.i).forEach(x => {
      const sp = checklist.species[x.i];
      if (!families.has(sp.family)) families.set(sp.family, { name: sp.familyEn || sp.family, latin: sp.family, birds: [] });
      families.get(sp.family).birds.push(x);
    });
    const wall = [...families.values()].map(f => '<section class="day-family' + (f.birds.some(x => x.lifer) ? ' has-lifer' : '') + '"><h4>' + esc(f.name) + '</h4><ul>' + f.birds.map(x => {
      const sp = checklist.species[x.i];
      return '<li' + (x.lifer ? ' class="lifer"' : '') + ' data-stops="' + x.stops.join(' ') + '">' + birdButton(sp.sci, birdIcon(sp.sci, sp.family, sp.order, 64) +
        '<span class="day-bird-name">' + esc(sp.common) + localNameHtml(sp.i) + '</span>' + (x.lifer ? '<span class="visually-hidden"> (lifer)</span>' : '')) + '</li>';
    }).join('') + '</ul></section>').join('');

    box.innerHTML =
      '<div class="day-head"><div><p class="day-when">' + esc(rangeText(r.from, r.to)) + (whereLine ? ' · ' + esc(whereLine) : '') + '</p>' +
        '<h3 class="day-title">' + esc(where) + '</h3></div>' +
        (single ? '<div class="day-nav">' +
          (older ? '<button type="button" class="button small" data-go="' + older.date + '" aria-label="Previous day out, ' + esc(shortDay(older.date)) + '">‹ ' + esc(shortDay(older.date).replace(/ \d{4}$/, '')) + '</button>' : '') +
          (newer ? '<button type="button" class="button small" data-go="' + newer.date + '" aria-label="Next day out, ' + esc(shortDay(newer.date)) + '">' + esc(shortDay(newer.date).replace(/ \d{4}$/, '')) + ' ›</button>' : '') + '</div>' : '') + '</div>' +
      '<div class="stats day-stats">' +
        stat(num(t.species), 'Species', '', 'species') +
        stat(num(t.lifers), t.lifers === 1 ? 'Lifer' : 'Lifers', t.lifers ? 'ringed in gold below' : '', 'lifer') +
        stat(num(t.stops), t.stops === 1 ? 'Stop' : 'Stops', [t.lists > t.stops ? 'from ' + num(t.lists) + ' checklists' : '', t.days > 1 ? 'over ' + t.days + ' days' : ''].filter(Boolean).join(' '), 'place') +
        stat(kmText(t.kmTravelled), 'Distance travelled', distanceNote(t), 'place') + '</div>' +
      '<div class="day-actions"><button type="button" class="button small" data-day-act="story">Write it up</button>' +
        '<button type="button" class="button small share-button" data-day-act="image">' + SHARE_ICON + 'Share trip</button></div>' +
      '<div class="day-story-box">' + story + '</div>' +
      // On wide screens the route stays in view beside the birds as they scroll (styles.css)
      '<div class="day-split"><figure class="day-route"><figcaption>The route <span class="day-base" role="group" aria-label="Under the route">' +
        ['map', 'satellite'].map(b => '<button type="button" class="text-button" data-base="' + b + '" aria-pressed="' + (dayBase === b) + '">' + (b === 'map' ? 'Map' : 'Satellite') + '</button>').join('') +
        '</span></figcaption><div id="day-map" class="day-map"></div>' +
        '<p class="map-hint">Stops are numbered in the order you visited them and joined by straight lines (eBird\'s export has no GPS tracks). ' +
        'Click a stop for its list' + (t.untimed ? '; ' + num(t.untimed) + ' list' + (t.untimed === 1 ? ' has' : 's have') + ' no start time, so ' + (t.untimed === 1 ? 'it comes' : 'they come') + ' last in ' + (t.days > 1 ? 'their day' : 'the day') : '') + '.</p></figure>' +
      '<div class="day-birds"><div class="day-highlights">' + cards.map(([tone, label, text, stop]) =>
        '<div class="day-card kind-' + tone + '"><span class="label">' + esc(label) + '</span>' +
        (stop !== undefined ? '<button type="button" class="text-button" data-stop="' + stop + '">' + esc(text) + '</button>' : '<span>' + esc(text) + '</span>') + '</div>').join('') + '</div>' +
      '<div class="day-sub-row"><h4 class="day-sub">Everything you saw <span>' + (t.lifers ? 'Lifers have a gold ring. ' : '') + 'Click a bird for its fact file.</span></h4>' +
        // All birds, or just the lifers (the same switch as the stickers' at the top of the page)
        (t.lifers ? '<div class="mode-switch day-wall-switch" role="radiogroup" aria-label="Show in the sticker wall" data-mode="' + (wallMode === 'lifers' ? 'lifers' : 'all') + '">' +
          '<button type="button" role="radio" data-mode="lifers" aria-checked="' + (wallMode === 'lifers') + '" tabindex="' + (wallMode === 'lifers' ? 0 : -1) + '">Lifers (' + num(t.lifers) + ')</button>' +
          '<button type="button" role="radio" data-mode="all" aria-checked="' + (wallMode !== 'lifers') + '" tabindex="' + (wallMode !== 'lifers' ? 0 : -1) + '">All birds (' + num(t.species) + ')</button></div>' : '') +
      '</div>' +
      '<div class="day-wall' + (t.lifers && wallMode === 'lifers' ? ' lifers-only' : '') + '" id="day-wall">' + wall + '</div></div></div>' +
      // And again at the end, once you've seen it all: the same card, from a bigger button
      '<div class="day-share-end"><button type="button" class="button primary share-button" data-day-act="image">' + SHARE_ICON + 'Share this ' +
        (single ? 'day' : 'trip') + '</button><p>A card for your phone, or a poster to print.</p></div>';
    // Its map: now if Your trips is open; otherwise when it's first looked at (the latest trip is set up as the page
    // loads, and its map needs the world's outlines, a big file Home doesn't use)
    dayMapFor = r;
    if (!$('main').classList.contains('single') ? false : $('#day-plate').classList.contains('current')) drawPendingDayMap();
    redrawTrail();
  }

  $('#day-report').addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) { showDayOut(go.dataset.go, go.dataset.go); return; }
    const stop = e.target.closest('[data-stop]');
    if (stop && dayMarkers[Number(stop.dataset.stop)]) {
      const m = dayMarkers[Number(stop.dataset.stop)];
      if (!touchy()) $('#day-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
      dayMap.setView(m.getLatLng(), Math.max(dayMap.getZoom(), 11), { animate: false });   // still, so the popup can move the map to fit
      openPlace(m);                                           // its pop-up, or on a phone the sheet (68-mapkit)
      offerBack(stop.closest('li') || stop);
      return;
    }
    const base = e.target.closest('[data-base]');
    if (base) { setDayBase(base.dataset.base); return; }
    const mode = e.target.closest('.day-wall-switch button[data-mode]');
    if (mode) { setWallMode(mode.dataset.mode); return; }
    const act = e.target.closest('[data-day-act]');
    if (act && act.dataset.dayAct === 'story') writeDayStory(act);
    if (act && act.dataset.dayAct === 'image') saveDayImage(act);
  });

  /** The sticker wall: every bird, or just the lifers (kept as you move between days). */
  function setWallMode(mode) {
    wallMode = mode;
    const sw = $('#day-report .day-wall-switch'), wall = $('#day-wall');
    if (!sw || !wall) return;
    sw.dataset.mode = mode;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.mode === mode)); b.tabIndex = b.dataset.mode === mode ? 0 : -1; });
    wall.classList.toggle('lifers-only', mode === 'lifers');
    redrawTrail();
  }
  $('#day-report').addEventListener('keydown', e => {
    if (!e.target.closest('.day-wall-switch') || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setWallMode(wallMode === 'all' ? 'lifers' : 'all');
    $('#day-report .day-wall-switch [data-mode="' + wallMode + '"]').focus();
  });

  /** One stop's popup: when, how, what it added, and its checklist on eBird. */
  function stopPopup(r, s, n) {
    // A visit can be several lists at one place (Merlin saves each bird as its own): their time span and how many
    const how = [s.lists > 1 ? s.lists + ' checklists' : s.protocol, s.minutes ? minsText(s.minutes) : '', s.km !== null ? kmText(s.km) + (s.byCar ? ' (by car)' : '') : ''].filter(Boolean).join(', ');
    const MAX = 10, added = s.added.map(i => checklist.species[i].common);
    const when = s.time === null ? 'No start time' : hhmm(s.time) + (s.lists > 1 && s.endTime > s.time ? '–' + hhmm(s.endTime) : '');
    const real = s.subs.filter(x => /^S\d+$/.test(x));       // real eBird checklists (the sample's are made up)
    return '<div class="pin-popup"><strong>' + (n + 1) + '. ' + esc(tidyLoc(s.loc)) + '</strong>' +
      '<p>' + when + (r.totals.days > 1 ? ' · ' + esc(shortDay(s.date)) : '') + (how ? ' · ' + esc(how) : '') + '</p>' +
      '<p>' + num(s.species.length) + ' species' + (n ? ', ' + num(s.added.length) + ' new' : '') + (s.lifers.length ? ', ' + num(s.lifers.length) + ' lifer' + (s.lifers.length === 1 ? '' : 's') : '') + '</p>' +
      (n && added.length ? '<p class="day-pop-new">New here: ' + esc(added.slice(0, MAX).join(', ')) + (added.length > MAX ? ' and ' + num(added.length - MAX) + ' more' : '') + '</p>' : '') +
      (real.length === 1 ? '<p class="pin-links"><a href="https://ebird.org/checklist/' + encodeURIComponent(real[0]) + '" target="_blank" rel="noopener">The checklist on eBird</a></p>'
        : real.length ? '<p class="pin-links">The checklists on eBird: ' + real.map((x, k) => '<a href="https://ebird.org/checklist/' + encodeURIComponent(x) + '" target="_blank" rel="noopener">' + (k + 1) + '</a>').join(' · ') + '</p>' : '') + '</div>';
  }

  // What's under the route: a topographic map or satellite pictures, both from Esri, free to show with their
  // credits. (CARTO's street map, tried first, now needs a key.) The browser asks Esri for the area on screen.
  const DAY_BASES = {
    map: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      credit: 'Map © <a href="https://www.esri.com/">Esri</a> and its partners, OpenStreetMap contributors and the GIS User Community' },
    satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      credit: 'Imagery © <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics and the GIS User Community' },
  };
  let dayBase = 'map', dayTiles = null;
  try { if (localStorage.getItem('lifelist.dayBase') === 'satellite') dayBase = 'satellite'; } catch (e) { /* storage blocked: the street map */ }
  function setDayBase(name) {
    dayBase = name;
    try { localStorage.setItem('lifelist.dayBase', name); } catch (e) { /* not remembered */ }
    document.querySelectorAll('[data-base]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.base === name)));
    if (!dayMap || !dayTiles) return;
    // A new layer rather than setUrl: Leaflet's redraw after setUrl asks for tiles at the map's exact zoom
    // (8.25, with our quarter-step zooms), which the server doesn't have, so the map came back blank
    const map = dayMap;
    dayTiles.remove();
    dayTiles = addDayTiles(map, () => {});
  }

  /** The street map or satellite tiles under the route (onFail: what to draw if they won't load). */
  function addDayTiles(map, onFail) {
    const base = DAY_BASES[dayBase] || DAY_BASES.map;
    let failures = 0;
    return L.tileLayer(base.url, { attribution: base.credit, maxZoom: 18 })
      .on('tileerror', () => { if (++failures >= 4) onFail(); })
      .addTo(map).bringToBack();
  }

    /** The route: each stop numbered, sized by its species, joined in order, over a street map or satellite pictures. */
  let dayMapRun = 0;                         // goes up with each drawing, so a slower, older one stops itself
  let dayMapFor = null;                                         // the trip whose map is still to draw
  function drawPendingDayMap() {
    if (!dayMapFor) return;
    const r = dayMapFor;
    dayMapFor = null;
    drawDayMap(r).catch(e => console.error('Your trips: the map could not be drawn', e));
  }
  async function drawDayMap(r) {
    const run = ++dayMapRun;
    if (dayMap) { dayMap.remove(); dayMap = null; }
    if (!window.L || !$('#day-map')) return;
    // Everything the map needs first (the world, and the states of the countries visited), then draw it in one go
    const countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const [world, files] = await Promise.all([loadWorld().catch(() => null), Promise.all(countries.map(cc => regionFile(cc)))]);
    if (run !== dayMapRun || !$('#day-map')) return;
    const map = L.map('day-map', { minZoom: 1, maxZoom: 18, zoomSnap: 0.25, scrollWheelZoom: false });
    if (window.ResizeObserver) {                        // follows its box's size; stops once this map is replaced or cleared
      const watch = new ResizeObserver(() => { if (dayMap === map) map.invalidateSize(); else watch.disconnect(); });
      watch.observe($('#day-map'));
    }
    map.attributionControl.setPrefix(false);
    dayMap = map;
    // Leaflet needs a view before anything is drawn on it: the stops, with a margin
    const placed = r.stops.map((s, n) => ({ s, n })).filter(x => x.s.lat !== null && x.s.lng !== null);
    const pts = placed.map(x => [x.s.lat, x.s.lng]);
    if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 13 });
    else map.setView([20, 10], 1.25);
    wheelWhenWanted(map);
    // Fit the stops, full screen, a quieter credit (68-mapkit)
    mapControls(map, { fit: () => (pts.length ? L.latLngBounds(pts) : null), fitMax: 13, full: $('#day-map').closest('.day-route') || $('#day-map') });
    map.createPane('daystops').style.zIndex = 450;
    // Underneath: a street map or satellite pictures (your choice, remembered); the outlines if they can't load
    let outlined = false;
    const outlines = () => {
      if (outlined || dayMap !== map) return;
      outlined = true;
      if (world) L.geoJSON(world, { interactive: false, style: () => ({ color: css('--rule'), weight: 0.6, fillColor: css('--paper'), fillOpacity: 1 }) }).addTo(map).bringToBack();
      files.forEach(file => {
        if (!file) return;
        const tops = Object.values(file.regions).filter(x => !x.in && x.polys && x.polys.length);
        L.geoJSON({ type: 'FeatureCollection', features: tops.map(x => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: x.polys } })) },
          { interactive: false, style: () => ({ color: css('--rule'), weight: 0.8, fill: false }) }).addTo(map);
      });
    };
    dayTiles = addDayTiles(map, outlines);
    const most = Math.max(1, ...r.stops.map(s => s.species.length));
    if (placed.length > 1) L.polyline(placed.map(x => [x.s.lat, x.s.lng]), { color: css('--trail'), weight: 2, opacity: 0.8, dashArray: '5 6', interactive: false }).addTo(map);
    dayMarkers = [];
    placed.forEach(({ s, n }) => {
      const size = 22 + 12 * Math.sqrt(s.species.length / most);           // a bigger pin for more species
      const m = L.marker([s.lat, s.lng], { pane: 'daystops', keyboard: true, title: (n + 1) + '. ' + tidyLoc(s.loc),
        icon: pinIcon(size, css('--rust'), s.lifers.length ? '#c9a227' : '#fff', n + 1, s.lifers.length ? 2.6 : 1.6) });
      if (!touchy()) m.bindTooltip(esc((n + 1) + '. ' + tidyLoc(s.loc)) + ' · ' + num(s.species.length) + ' species', { direction: 'top' });
      // While a stop's details are open (a pop-up, or on a phone the sheet), its birds stand out in the sticker wall
      bindPlace(m, () => stopPopup(r, s, n), { maxWidth: 280 }, { onOpen: () => markWall(n), onClose: () => markWall(null) });
      m.addTo(map);
      dayMarkers[n] = m;
    });
  }
  function markWall(n) {
    const wall = $('#day-wall');
    if (!wall) return;
    wall.classList.toggle('filtered', n !== null);
    wall.querySelectorAll('li[data-stops]').forEach(li => li.classList.toggle('on', n !== null && li.dataset.stops.split(' ').includes(String(n))));
  }

  /** The summary the write-up is made from: only these go to Lyrebird (and on to an AI model). */
  function dayOutline(r) {
    const single = r.from === r.to, birds = r.species.map(x => checklist.species[x.i]);
    // The places, as specific as the title: a day's stops; a trip's one area if it had one, else its states; then the country
    const area = single ? null : tripArea_(r.stops), countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const places = [...new Set((single ? r.stops.map(placeOf) : area ? [area.county || stateName(area.state)]
      : r.stops.map(s => (s.state.length > 2 ? stateName(s.state) : ''))).concat(single ? [] : countries.map(countryName)))].filter(Boolean).slice(0, 8);
    return {
      when: rangeText(r.from, r.to).slice(0, 60), places: places.map(p => p.slice(0, 80)),
      species: r.totals.species, stops: r.totals.stops, days: r.totals.days, liferCount: r.totals.lifers,
      lifers: r.species.filter(x => x.lifer).slice(0, 20).map(x => checklist.species[x.i].common),
      birds: birds.filter(sp => THREATENED_.test(sp.iucn || '')).slice(0, 12).map(sp => sp.common),
      kmOnFoot: r.totals.kmOnFoot, kmBetween: Math.round(r.totals.kmBetween), kmTravelled: Math.round(r.totals.kmTravelled),   // Lyrebird rounds them as a person would
      best: r.highlights.best !== null ? { place: tidyLoc(r.stops[r.highlights.best].loc).slice(0, 80), species: r.stops[r.highlights.best].species.length } : null,
    };
  }

  /** Asks Lyrebird for a write-up of a trip; remembers it for the page (dayStory) and returns it. Throws if it can't. */
  async function aiStory(r) {
    const reply = await askLyrebird({ action: 'story', outing: dayOutline(r) });
    if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    if (reply.status !== 'story') throw new Error(reply.reason || 'the write-up couldn\'t be used');
    dayStory = { key: r.from + '|' + r.to, text: reply.story, html: '<blockquote class="day-story">' + esc(reply.story) + '</blockquote>' +
      '<p class="ai-note">Written by an AI model' + (reply.backup ? ' (the backup one)' : '') + ' from a short summary of this ' + (r.totals.days > 1 ? 'trip' : 'day') +
      ' (dates, places, totals and lifers; never your checklists), and checked to use only its numbers and names. Worth a read before you share it.</p>' };
    return reply.story;
  }

  async function writeDayStory(btn) {
    const r = dayData, box = $('#day-report .day-story-box');
    btn.disabled = true;
    box.innerHTML = '<p class="working">Writing it up…</p>' + skeleton('text', 3);
    try {
      await aiStory(r);
      if (dayData !== r) return;                      // another day was picked meanwhile
      box.innerHTML = dayStory.html;
    } catch (e) {
      if (dayData === r) box.innerHTML = '<p class="ai-note">Sorry, it couldn\'t be written just now (' + esc(e.message) + ').</p>';
    } finally {
      btn.disabled = false;
      redrawTrail();
    }
  }

