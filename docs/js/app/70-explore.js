  // ===== Part: Explore: its map, pins, search, rarities, hotspots and Around me. (docs/js/app/70-explore.js) =====
  // ---------- Explore: birds reported in a place lately that aren't on your list ----------
  // Pick a country, then a state and county if you like; Lyrebird asks eBird which species have
  // been reported there in the last 30 days, and the page lists the ones you haven't seen.
  let exploreRegions = null;
  const exploreLoading = fetch('data/explore-regions.json').then(r => (r.ok ? r.json() : null)).then(d => { exploreRegions = d; return d; }).catch(() => null);
  const optionsHtml = (list, first) => (first ? '<option value="">' + esc(first) + '</option>' : '') +
    list.map(([code, name]) => '<option value="' + esc(code) + '">' + esc(name) + '</option>').join('');

  /** Every country for a menu, the ones you bird in most first (your home, usually, then where you've travelled). */
  function countryOptions(all) {
    const mine = myCountries_(all, current && current.d.outings && current.d.outings.days);
    return mine.length ? '<optgroup label="Your countries">' + optionsHtml(mine) + '</optgroup><optgroup label="All countries">' + optionsHtml(all) + '</optgroup>' : optionsHtml(all);
  }

  async function setupExplore() {
    const R = await exploreLoading;
    if (!R || !current) { $('#explore-plate').hidden = !R; return; }
    renderSaved();                                   // your saved places, one press away
    // Start on the country of your most recent lifer
    const recent = current.d.lifers.find(l => l.place);
    const st = recent && current.d.stats && current.d.stats.species[recent.i];
    const lastState = st && [...(st.states || [])].pop();
    const cc = lastState ? lastState.slice(0, 2) : 'GB';
    $('#explore-country').innerHTML = countryOptions(R.countries);
    setPicker(R.countries.some(c => c[0] === cc) ? cc : R.countries[0][0]);
    if ($('#explore-plate').classList.contains('current')) exploreMapWorld();   // else drawn when Explore is first opened
  }

  // ---------- Explore's own map: click any country, then a state (and a county where eBird has them) ----------
  // Separate from the main map, which is about your list: this one is for choosing somewhere to explore.
  // The state shapes are the same files the main map zooms into (docs/data/regions/, Natural Earth);
  // their codes are the international ones eBird also uses, so most match directly, and the rest
  // (and counties) are matched by name. Every way of choosing a place (the map, the search box,
  // the menus, the trail, the main map's Explore links) goes through exploreGo, so they all agree.
  let xMap = null, xWorld = null, xStates = null;
  let xPins = null, xPinByKey = new Map();   // the sighting pins for the place being explored
  let xPinList = [];                         // the same pins' details, for the search box
  let xBirdPins = null, xBirdMarkers = [];   // one bird's other places ("See other places"), in green
  let xRange = null;                         // a bird searched for across the world: the squares where it's recorded
  let exploreRegion = '';                    // the eBird region code being shown
  let exploreSource = null;                  // how eBird was asked about it: { region } or { near: { lat, lng, km } }
  let exploreArea = null;                    // its outline and its neighbours', to keep only sightings inside it
  const tidyName = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
  const xStyle = { color: () => css('--rule'), base: () => css('--paper'), hover: () => css('--green-soft'), picked: () => css('--season-june') || '#e0a37c' };

  // Under the outlines: Esri's topographic map or satellite pictures, as under the trip's route (DAY_BASES),
  // with Explore's own Map | Satellite switch, remembered. The outlines are lines over it, not filled shapes,
  // so the background shows through; they still answer a click (a see-through fill), and the place you've
  // picked is tinted. Dark lines on the map, light ones on the pictures.
  let xBase = 'map', xTiles = null;
  try { if (localStorage.getItem('lifelist.exploreBase') === 'satellite') xBase = 'satellite'; } catch (e) { /* the map */ }
  const xLook = () => {
    const sat = xBase === 'satellite', line = sat ? 'rgba(255, 250, 235, 0.85)' : 'rgba(42, 39, 33, 0.45)';
    return {
      base: { color: line, weight: 0.8, opacity: 1, fill: true, fillColor: xStyle.base(), fillOpacity: 0 },
      faded: { color: line, weight: 0.6, opacity: 0.35, fill: true, fillColor: xStyle.base(), fillOpacity: 0 },
      hidden: { opacity: 0, fillOpacity: 0 },
      picked: { color: sat ? '#f4e6b0' : css('--green'), weight: 2.4, opacity: 1, fill: true, fillColor: xStyle.picked(), fillOpacity: sat ? 0.18 : 0.28 },
    };
  };
  // Close in, outlines drawn for a whole country look like big triangles. So the place's own outlines are swapped for
  // finer ones (finerShapes, below), and as you zoom in further every outline fades out: by then even the fine ones stray
  // from the coast in a satellite picture. The countries around it have no finer version, so they fade sooner.
  const fadeBetween = (from, to) => Math.max(0, Math.min(1, (to - xMap.getZoom()) / (to - from)));
  function fadeOutlines() {
    const place = fadeBetween(9.5, 11), around = fadeBetween(7, 8.5);
    xMap.getPane('overlayPane').style.setProperty('--outlines', place);
    xMap.getPane('xcountries').style.setProperty('--outlines', around);
    finerShapes();
  }
  let xRestyle = () => xWorld && xWorld.setStyle(xLook().base);   // how the outlines are drawn now: done again when the background changes
  const restyle = fn => { xRestyle = fn; fn(); };
  function addExploreTiles() {
    const base = DAY_BASES[xBase] || DAY_BASES.map;
    if (xTiles) xTiles.remove();                               // a new layer rather than setUrl (see setDayBase)
    xTiles = L.tileLayer(base.url, { attribution: base.credit, maxZoom: 18 }).addTo(xMap).bringToBack();
  }
  function setExploreBase(name) {
    xBase = name;
    try { localStorage.setItem('lifelist.exploreBase', name); } catch (e) { /* not remembered */ }
    document.querySelectorAll('[data-xbase]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.xbase === name)));
    $('#explore-map').classList.toggle('satellite', name === 'satellite');
    if (!xMap) return;
    addExploreTiles();
    xRestyle();
    if (xRange) xRange.restyle();                // a bird's range: its colours for the new background
  }
  document.querySelectorAll('[data-xbase]').forEach(b => b.addEventListener('click', () => setExploreBase(b.dataset.xbase)));

  /** Makes the Explore map the first time it's needed. False if it can't be drawn (no Leaflet, or no world shapes). */
  async function ensureXMap() {
    if (xMap) return true;
    if (!window.L || !$('#explore-map')) return false;
    const world = await loadWorld().catch(() => null);
    if (!world) { $('#explore-map').hidden = true; return false; }
    if (xMap) return true;                                 // made while this one waited
    xMap = L.map('explore-map', { worldCopyJump: true, minZoom: 1, maxZoom: 16, zoomSnap: 0.25, scrollWheelZoom: false });
    xMap.attributionControl.setPrefix(false);
    setExploreBase(xBase);                                 // the remembered background, and the switch showing it
    if (window.ResizeObserver) new ResizeObserver(() => xMap && xMap.invalidateSize()).observe($('#explore-map'));   // wider or narrower as results come and go
    xMap.createPane('xcountries').style.zIndex = 390;       // the countries, under the place's own outlines
    xMap.createPane('xcircle').style.zIndex = 420;          // the circle around you: not an outline, so it never fades
    xMap.createPane('xpins').style.zIndex = 450;            // pins above the shapes, however they're redrawn
    wheelWhenWanted(xMap);
    xWorld = L.geoJSON(world, {
      pane: 'xcountries',
      style: () => xLook().base,
      onEachFeature: (f, layer) => {
        const cc = countryCode_(f.properties);
        layer.bindTooltip(esc(countryName(cc)), { sticky: true });
        layer.on('click', e => landTap(xMap, e, countryName(cc), () => exploreGo(cc, { toMap: true })));   // (with fingers: offered first)
      },
    }).addTo(xMap);
    // Fit the pins, full screen, a quieter credit (68-mapkit); overlapping pins merged afresh at each zoom
    mapControls(xMap, { fit: pinBounds, fitMax: 12, full: $('.explore-mapcol') });
    xMap.on('zoomend', regroupPins);
    xMap.on('zoomend', fadeOutlines);
    return true;
  }

  /**
   * Zooming with the scroll wheel, without catching the page's scroll as it passes over a map:
   * a trackpad pinch (which browsers send as a scroll with Ctrl held), or a scroll with ⌘ or Ctrl,
   * zooms at once; a plain scroll zooms once the map has been clicked, until the pointer leaves it.
   */
  function wheelWhenWanted(m) {
    const box = m.getContainer();
    m.on('click', () => m.scrollWheelZoom.enable());
    box.addEventListener('mouseleave', () => m.scrollWheelZoom.disable());
    box.addEventListener('wheel', e => {
      if ((e.ctrlKey || e.metaKey) && !m.scrollWheelZoom.enabled()) {
        e.preventDefault();                                // not the browser's own page zoom
        m.scrollWheelZoom.enable();                        // the rest of the pinch zooms the map
      }
    }, { passive: false, capture: true });
  }

  /** The whole world again (from the trail, or Reset). Any results and pins stay. */
  async function exploreMapWorld() {
    if (!(await ensureXMap())) return;
    if (xStates) { xStates.remove(); xStates = null; }
    dropSubs();
    restyle(() => xWorld.setStyle(xLook().base));
    xMap.invalidateSize();
    xMap.fitBounds([[-55, -168], [78, 180]]);
    exploreTrail('');
  }

  async function regionFile(cc) {
    if (!regionFiles.has(cc)) {
      try { const res = await fetch('data/regions/' + cc + '.json'); regionFiles.set(cc, res.ok ? await res.json() : null); }
      catch (e) { regionFiles.set(cc, null); }
    }
    return regionFiles.get(cc);
  }

  /** eBird's code for a state on the map: the same code if eBird has it, else matched by name, else none. */
  function ebirdState(cc, code, name) {
    const states = exploreRegions.states[cc] || [];
    return (states.find(s => s[0] === code) || states.find(s => tidyName(s[1]) === tidyName(name)) || [])[0] || '';
  }

  /** The other way: the map file's [code, region] for an eBird state or county, by code, else by name. */
  function fileRegionFor(file, code) {
    if (!file) return null;
    const parts = code.split('-'), all = Object.entries(file.regions);
    const pick = (list, guess, name) => list.find(([k]) => k === guess) || list.find(([, r]) => tidyName(r.name) === tidyName(name)) || null;
    const state = pick(all.filter(([, r]) => !r.in), parts[0] + '-' + parts[1], regionName(parts[0] + '-' + parts[1]));
    if (parts.length === 2 || !state) return parts.length === 2 ? state : null;
    return pick(all.filter(([, r]) => r.in === state[0]), parts[0] + '-' + parts[2], regionName(code));
  }

  /** eBird's code for a shape clicked on the map (a county eBird doesn't list: its state). */
  function codeForShape(cc, file, parent, p) {
    if (!parent) return ebirdState(cc, p.code, p.name) || cc;
    const state = ebirdState(cc, parent, (file.regions[parent] || {}).name);
    const county = (exploreRegions.counties[state] || []).find(c => tidyName(c[1]) === tidyName(p.name));
    return county ? county[0] : state || cc;
  }

  // Outlines, worked out once each, for checking sightings are inside the place
  const polysOf = g => (!g ? [] : g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
  const areaCache = new WeakMap();
  const areaOfRegion = r => { if (!areaCache.has(r)) areaCache.set(r, areaOf_(r.polys || [])); return areaCache.get(r); };
  let worldAreas = null;
  async function countryAreas() {
    if (!worldAreas) {
      const world = await loadWorld();
      const polys = new Map();
      (world.features || []).forEach(f => { const cc = countryCode_(f.properties); polys.set(cc, (polys.get(cc) || []).concat(polysOf(f.geometry))); });
      worldAreas = new Map([...polys].map(([cc, p]) => [cc, areaOf_(p)]));
    }
    return worldAreas;
  }

  /**
   * Where an eBird code is: its outline (sightings must be inside it), its neighbours' (a sighting
   * inside one of those doesn't count), and how to draw it. Null parts where the map has no shape.
   */
  async function placeShape(code) {
    const parts = code.split('-'), cc = parts[0];
    const countries = await countryAreas().catch(() => new Map());
    const abroad = [...countries].filter(([c]) => c !== cc).map(([, a]) => a);
    const file = await regionFile(cc);
    // How far outside the outline a coastal sighting may be: outlines get coarser from county to country
    if (parts.length === 1) return { file, area: countries.get(cc) || null, neighbours: abroad, parent: null, picked: null, marginKm: 10 };
    const hit = fileRegionFor(file, code);
    if (!hit || !(hit[1].polys || []).length) return { file, area: null, neighbours: [], parent: null, picked: null };
    const [fcode, r] = hit, regions = Object.entries(file.regions).filter(([, x]) => (x.polys || []).length);
    // Neighbours are only the areas eBird lists separately: one it doesn't (the Isles of Scilly) is part of another (Cornwall)
    const ebStates = new Set((exploreRegions.states[cc] || []).map(s => tidyName(s[1])));
    const ebCounties = new Set((exploreRegions.counties[parts[0] + '-' + parts[1]] || []).map(c => tidyName(c[1])));
    const separate = ([k, x]) => (x.in ? ebCounties.has(tidyName(x.name)) : ebStates.has(tidyName(x.name)) || !!ebirdState(cc, k, x.name));
    if (parts.length === 2) {
      const hasCounties = (exploreRegions.counties[code] || []).length && regions.some(([, x]) => x.in === fcode);
      return { file, area: areaOfRegion(r), parent: hasCounties ? fcode : null, picked: hasCounties ? null : fcode, marginKm: 5,
        neighbours: regions.filter(([k, x]) => !x.in && k !== fcode && separate([k, x])).map(([, x]) => areaOfRegion(x)).concat(abroad) };
    }
    return { file, area: areaOfRegion(r), parent: r.in, picked: fcode, marginKm: 2,
      neighbours: regions.filter(([k, x]) => k !== fcode && k !== r.in && (x.in === r.in || !x.in) && separate([k, x])).map(([, x]) => areaOfRegion(x)).concat(abroad) };
  }

  /** Draws a country's states, or one state's counties, with one picked (filled in colour). */
  function drawShapes(cc, file, parent, picked) {
    const all = Object.entries(file.regions);
    const shapes = all.filter(([, r]) => (parent ? r.in === parent : !r.in) && !r.sub && r.polys && r.polys.length);
    if (xStates) xStates.remove();
    dropSubs();
    xStates = L.geoJSON({ type: 'FeatureCollection', features: shapes.map(([code, r]) =>
      ({ type: 'Feature', properties: { code, name: r.name }, geometry: { type: 'MultiPolygon', coordinates: r.polys } })) }, {
      style: f => (f.properties.code === picked ? xLook().picked : xLook().base),
      onEachFeature: (f, layer) => {
        layer.bindTooltip(esc(f.properties.name), { sticky: true });
        layer.on('click', e => landTap(xMap, e, f.properties.name, () => exploreGo(codeForShape(cc, file, parent, f.properties), { toMap: true })));
      },
    }).addTo(xMap);
    const states = xStates;
    xStates.cc = cc;
    finerShapes();
    restyle(() => {
      xWorld.setStyle(f => (countryCode_(f.properties) === cc ? xLook().hidden : xLook().faded));
      states.setStyle(f => (f.properties.code === picked ? xLook().picked : xLook().base));
    });
    return xStates;
  }

  // ---------- Smaller areas eBird has no list for (London's 33 boroughs): named on the map, and a filter ----------
  // Hovering one only highlights it (a list changing as the mouse passes over is jumpy, and phones can't hover);
  // clicking it shows just the birds last reported inside it, with a chip to say so. Clicking it again, the chip,
  // Escape or a new search shows them all again. (REDESIGN.md, block 3)
  let xSubs = null, subFilter = null, listFamilies = [];
  const subLook = () => {
    const sat = xBase === 'satellite', line = sat ? 'rgba(255, 250, 235, 0.9)' : css('--birding-deep') || '#1b4332';
    return {
      base: { color: line, weight: 1, opacity: 0.55, dashArray: '3 3', fill: true, fillColor: css('--birding-disc') || '#3f8460', fillOpacity: 0 },
      hover: { color: line, weight: 1.6, opacity: 0.9, dashArray: '', fill: true, fillColor: css('--birding-disc') || '#3f8460', fillOpacity: 0.12 },
      picked: { color: line, weight: 2.4, opacity: 1, dashArray: '', fill: true, fillColor: css('--birding-disc') || '#3f8460', fillOpacity: 0.22 },
    };
  };
  function dropSubs() {
    if (xSubs) { xSubs.remove(); xSubs = null; }
    clearSubFilter();
  }
  function drawSubs(file, parent) {
    dropSubs();
    const subs = Object.entries(file.regions).filter(([, r]) => r.sub && r.in === parent && (r.polys || []).length);
    if (!subs.length || !xMap) return;
    if (!xMap.getPane('xsubs')) xMap.createPane('xsubs').style.zIndex = 410;   // above the outlines (and never faded), under the pins
    const look = l => (subFilter && subFilter.code === l.feature.properties.code ? subLook().picked : subLook().base);
    xSubs = L.geoJSON({ type: 'FeatureCollection', features: subs.map(([code, r]) =>
      ({ type: 'Feature', properties: { code, name: r.name }, geometry: { type: 'MultiPolygon', coordinates: r.polys } })) }, {
      pane: 'xsubs',
      style: () => subLook().base,
      onEachFeature: (f, layer) => {
        layer.bindTooltip(esc(f.properties.name), { sticky: true });
        layer.on('mouseover', () => { if (!subFilter || subFilter.code !== f.properties.code) layer.setStyle(subLook().hover); });
        layer.on('mouseout', () => layer.setStyle(look(layer)));
        layer.on('click', () => setSubFilter(subFilter && subFilter.code === f.properties.code ? null : { code: f.properties.code, name: f.properties.name, area: areaOf_(f.geometry.coordinates) }));
      },
    }).addTo(xMap);
    const subsNow = xSubs;
    const prev = xRestyle;
    restyle(() => { prev(); subsNow.eachLayer(l => l.setStyle(look(l))); });   // and again when the background changes
  }
  /** Shows only the birds last reported inside the area (null: all of them again). */
  function setSubFilter(f) {
    subFilter = f;
    const out = $('#explore-result'), chip = $('#explore-sub');
    const inside = f ? exploreInArea_(listFamilies, f.area) : null;
    out.querySelectorAll('.explore-byfamily li[data-sci], .explore-byplace li[data-sci], .explore-nearest li[data-sci]').forEach(li => { li.hidden = !!inside && !inside.has(li.dataset.sci); });
    out.querySelectorAll('.explore-byfamily .explore-family, .explore-byplace .explore-family, .explore-nearest').forEach(sec => { sec.hidden = !!inside && !sec.querySelector('li[data-sci]:not([hidden])'); });
    chip.hidden = !f;
    // None inside: say so where the list was, rather than leave it blank
    let none = out.querySelector('.explore-sub-none');
    if (f && !inside.size) {
      if (!none) { none = document.createElement('p'); none.className = 'ai-note explore-sub-none'; (out.querySelector('.explore-nearsort') || out.lastElementChild || out).after(none); }
      none.textContent = 'None of these birds were last reported in ' + f.name + '. Click it again, or the chip above, to see them all.';
    } else if (none) none.remove();
    if (f) chip.querySelector('.explore-sub-what').textContent = f.name + ' · ' + num(inside.size) + ' bird' + (inside.size === 1 ? '' : 's');
    if (xSubs) xSubs.eachLayer(l => l.setStyle(f && f.code === l.feature.properties.code ? subLook().picked : subLook().base));
    redrawTrail();
  }
  function clearSubFilter() { if (subFilter) setSubFilter(null); }
  $('#explore-sub').addEventListener('click', () => setSubFilter(null));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && subFilter && !e.defaultPrevented && !document.querySelector('dialog[open]')) setSubFilter(null); });

  /**
   * Zoomed in far enough for the outlines' corners to show: the same shapes from the finer file (tools/build-regions.js),
   * put into the outlines already drawn. Fetched only then, as a big country's is up to 0.5 MB to download. Only the
   * drawing changes: whether a sighting is inside a place still uses the usual outlines. Without signal, they just stay.
   */
  const fineFiles = new Map();                             // cc -> its regions-fine file, on its way or here
  async function finerShapes() {
    const states = xStates;
    if (!states || states.fine || !xMap) return;
    // How far off the usual outlines can be (toleranceFor in build-regions.js, from the country's width), in pixels now
    const whole = L.latLngBounds([]);
    xWorld.eachLayer(l => { if (countryCode_(l.feature.properties) === states.cc) whole.extend(l.getBounds()); });
    const wide = whole.isValid() ? whole.getEast() - whole.getWest() : 360;
    const offBy = Math.min(0.05, Math.max(0.004, wide / 2000)) * 256 * 2 ** xMap.getZoom() / 360;
    if (offBy < 1) return;
    if (!fineFiles.has(states.cc)) {
      fineFiles.set(states.cc, fetch('data/regions-fine/' + states.cc + '.json').then(r => (r.ok ? r.json() : null)).catch(() => null));
    }
    const file = await fineFiles.get(states.cc);
    if (!file) { fineFiles.delete(states.cc); return; }    // tried again at the next zoom
    if (xStates !== states || states.fine) return;         // another place by now, or already done
    states.fine = true;
    states.eachLayer(l => {
      const r = file.regions[l.feature.properties.code];
      if (!r) return;
      const polys = (r.parts || []).reduce((all, code) => all.concat((file.regions[code] || {}).polys || []), r.polys || []);
      if (polys.length) l.setLatLngs(L.GeoJSON.coordsToLatLngs(polys, 2));
    });
  }

  /** The map for a place: its country's states (or its state's counties), it picked, zoomed to fit. */
  async function showPlaceOnMap(code, shape) {
    if (!(await ensureXMap())) return;
    const cc = code.slice(0, 2);
    xMap.invalidateSize();
    if (!shape || !shape.file) {                           // no states file: just the country, outlined
      if (xStates) { xStates.remove(); xStates = null; }
      dropSubs();
    dropSubs();
      restyle(() => xWorld.setStyle(f => (countryCode_(f.properties) === cc ? xLook().picked : xLook().faded)));
      if (xPinList.length) fitPinsIfLost();                 // this search's pins came first: they're what to show
      else xWorld.eachLayer(l => { if (countryCode_(l.feature.properties) === cc) xMap.fitBounds(l.getBounds(), { maxZoom: 6 }); });
      return;
    }
    const layer = drawShapes(cc, shape.file, shape.parent, shape.picked);
    if (shape.picked) drawSubs(shape.file, shape.picked);      // London: its boroughs, to name and to filter by
    const a = shape.area;
    const fit = code.length > 2 && a && isFinite(a.minX) ? L.latLngBounds([a.minY, a.minX], [a.maxY, a.maxX]) : layer.getBounds();
    // The place's outline; or, if this search's pins came first (a search clears the last one's before it asks), the pins,
    // rather than zooming back out over them
    if (xPinList.length) fitPinsIfLost();
    else if (fit.isValid()) xMap.fitBounds(fit, { padding: [16, 16], maxZoom: code.split('-').length === 3 ? 10 : 8 });
  }

  /**
   * Go to a place, by its eBird code (GB, GB-SCT or GB-SCT-EDH): the menus filled in, the trail,
   * the map drawn and zoomed to it, and its new birds asked for (all at once, not one after another).
   */
  let goRun = 0;
  async function exploreGo(code, opts) {
    if (!exploreRegions || !code || !current) return;
    opts = opts || {};
    const go = ++goRun;
    clearTimeout(pickerTimer);
    clearNearMe();
    setPicker(code);
    exploreTrail(code);
    if (!opts.keepSearch) { $('#explore-search').value = ''; hideSuggestions(); }
    if (opts.scroll) showSection('explore-plate', { push: true, scroll: true });
    const shapeP = placeShape(code).catch(() => null);
    // A bird searched for: its places in this area; otherwise the area's new birds
    const searching = opts.bird ? exploreBirdSearch(code, shapeP, opts.bird) : exploreSearch(code, shapeP);
    // On a phone: the place menus folded to one line (saying where), and, when the place was chosen from them or
    // the map, the map brought up to the top of the screen
    foldPlaces(code);
    if (opts.toMap && touchy()) $('#explore-map').scrollIntoView({ block: 'start', behavior: 'smooth' });
    const shape = await shapeP;
    if (go === goRun) await showPlaceOnMap(code, shape);
    return searching;
  }

  /** The country and state menus: open on a wide screen; on a phone, folded once a place is chosen, saying which. */
  function foldPlaces(code) {
    const box = $('#explore-places');
    $('#explore-places-now').textContent = code ? '· ' + (code.length > 2 ? regionName(code) + ', ' : '') + countryName(code.slice(0, 2)) : '';
    box.open = !touchy() || !code;
  }
  addEventListener('resize', () => { if (!touchy()) $('#explore-places').open = true; });

  // ---------- Sighting pins: where each new bird was last reported ----------
  // One pin per place, bigger with more new birds: an eBird hotspot, or a birder's own place (eBird's
  // "personal location"), shown as eBird shows it on the checklist but with no hotspot page to link to.
  const mapsLink = p => 'https://www.google.com/maps/search/?api=1&query=' + p.lat + ',' + p.lng;
  const hotspotLink = p => 'https://ebird.org/hotspot/' + encodeURIComponent(p.hotspot);
  function clearPins() {
    if (xPins) { xPins.remove(); xPins = null; }
    closeSheet();
    hideBack();
    xPinByKey = new Map();
    xPinList = [];
    clearBirdPins();
    $('#explore-search').placeholder = SEARCH_HINT;
  }
  // The search box's hint: once there are pins, it can find their hotspots too
  const SEARCH_HINT = $('#explore-search').placeholder;
  function clearBirdPins() {
    if (xBirdPins) { xBirdPins.remove(); xBirdPins = null; }
    if (xRange) { xRange.remove(); xRange = null; }
    xBirdMarkers = [];
  }
  const linksHtml = p => (p.personal ? '<p class="pin-personal">A birder\'s own eBird location, not a hotspot.</p>' : '') +
    '<p class="pin-links"><a href="' + esc(mapsLink(p)) + '" target="_blank" rel="noopener">Open in Google Maps</a>' +
    (p.hotspot ? ' · <a href="' + esc(hotspotLink(p)) + '" target="_blank" rel="noopener">eBird hotspot page</a>' : '') + '</p>';
  /** Moves the map to a pin, opens its details (pop-up or sheet), and brings the map into view. */
  function goToMarker(m) {
    if (!touchy()) $('#explore-map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    xMap.setView(m.getLatLng(), Math.max(xMap.getZoom(), 8), { animate: false });
    regroupPins();
    // Still inside a merged pin at this zoom: closer, until it stands on its own
    for (let z = xMap.getZoom() + 1; !m._map && xPinList.length && z <= xMap.getMaxZoom(); z++) { xMap.setView(m.getLatLng(), z, { animate: false }); regroupPins(); }
    if (!m._map) m.addTo(xMap);                              // (a bird's own pins aren't merged)
    openPlace(m);
  }
  let pinsRare = false;                      // the pins are rarities, not new birds
  const pinWhat = n => pinsRare ? rarities(n) : 'new bird' + (n === 1 ? '' : 's');
  function pinPopup(pin, sci) {
    const MAX = 8, shown = pin.birds.slice(0, MAX);
    return '<div class="pin-popup"><strong>' + esc(pin.loc || 'A reported sighting') + '</strong>' +
      '<p>' + num(pin.birds.length) + ' ' + pinWhat(pin.birds.length) + ' last reported here:</p><ul>' +
      shown.map(b => '<li' + (b.sci === sci ? ' class="pin-this"' : '') + '><button type="button" class="pin-bird" data-goto="' + esc(b.sci) + '">' + esc(b.common) + '</button></li>').join('') +
      (pin.birds.length > MAX ? '<li class="pin-more">and ' + num(pin.birds.length - MAX) + ' more</li>' : '') + '</ul>' +
      linksHtml(pin) + '</div>';
  }
  function drawPins(pins, rare) {
    clearPins();
    pinsRare = !!rare;
    xPinList = pins;
    if (pins.length) $('#explore-search').placeholder = 'Another place, hotspot, bird or pin on the map';
    if (!xMap || !pins.length) return;
    const most = pins[0].birds.length;
    pins.forEach(pin => {
      const m = L.marker([pin.lat, pin.lng], { pane: 'xpins', keyboard: true, title: pin.loc || 'A reported sighting',
        icon: pinIcon(18 + 10 * Math.sqrt(pin.birds.length / most), css('--rust') || '#9a4a26', '#fff') });
      if (!touchy()) m.bindTooltip(esc(pin.loc || 'A reported sighting') + ': ' + num(pin.birds.length) + (pinsRare ? ' ' + rarities(pin.birds.length) : ' new'), { direction: 'top' });
      bindPlace(m, () => pinPopup(pin, m.highlight || ''), { maxWidth: 260 }, { onOpen: wireGoto, onClose: () => { m.highlight = ''; } });
      xPinByKey.set(pin.key, m);
    });
    xPins = L.featureGroup().addTo(xMap);
    fitPinsIfLost();
    regroupPins();
  }
  /** Where the pins are (for "Fit the pins"): the bird's own places if one's shown, else the sightings. */
  function pinBounds() {
    if (xBirdMarkers.length) return L.latLngBounds(xBirdMarkers.map(m => m.getLatLng()));
    return xPinList.length ? L.latLngBounds(xPinList.map(p => [p.lat, p.lng])) : null;
  }
  /** After a search: the map zoomed to the pins if any are out of view, or if it could come at least one step closer
   *  and still show them all (a country's pins bunched in one corner, piling up); left alone if they already fill it. */
  function fitPinsIfLost() {
    const b = pinBounds();
    if (!b || !b.isValid()) return;
    const closer = Math.min(10, xMap.getBoundsZoom(b, false, L.point(56, 56))) - xMap.getZoom() >= 1;
    if (!xMap.getBounds().contains(b) || closer) xMap.fitBounds(b, { padding: [28, 28], maxZoom: 10 });
  }
  /**
   * Pins that would overlap at this zoom, merged into one round marker with how many places it holds; a tap zooms in
   * until they part. (26 pins over England, seen from the whole country, made 193 overlapping pairs: no finger
   * could pick one.) Worked out again at each zoom; the busiest places first, so a merged marker sits where most is.
   */
  function regroupPins() {
    if (!xPins || !xMap) return;
    xPins.clearLayers();
    const z = xMap.getZoom(), R = touchy() ? 58 : 40, taken = new Set();     // (wider than a merged marker, so none touch)
    const items = xPinList.map(p => ({ p, m: xPinByKey.get(p.key), at: xMap.project([p.lat, p.lng], z) }));
    items.forEach((a, i) => {
      if (taken.has(i)) return;
      const group = [a];
      taken.add(i);
      items.forEach((b, j) => { if (!taken.has(j) && a.at.distanceTo(b.at) < R) { group.push(b); taken.add(j); } });
      if (group.length === 1 || z >= xMap.getMaxZoom()) group.forEach(g => xPins.addLayer(g.m));
      else xPins.addLayer(mergedPin(group));
    });
  }
  function mergedPin(group) {
    const birds = new Set();
    group.forEach(g => g.p.birds.forEach(b => birds.add(b.sci)));
    const lat = group.reduce((t, g) => t + g.p.lat, 0) / group.length, lng = group.reduce((t, g) => t + g.p.lng, 0) / group.length;
    const size = Math.min(54, 36 + group.length * 2);
    const label = num(group.length) + ' places, ' + num(birds.size) + ' ' + pinWhat(birds.size) + ': tap to zoom in';
    const m = L.marker([lat, lng], { pane: 'xpins', keyboard: true, title: label, alt: label,
      icon: L.divIcon({ className: 'pin-merged', iconSize: [size, size], html: '<span>' + num(group.length) + '</span>' }) });
    m.on('click', () => {
      const b = L.latLngBounds(group.map(g => [g.p.lat, g.p.lng]));
      if (b.getNorthEast().equals(b.getSouthWest())) xMap.setView(b.getCenter(), xMap.getMaxZoom());
      else xMap.fitBounds(b, { padding: [48, 48], maxZoom: Math.min(xMap.getMaxZoom(), xMap.getZoom() + 4) });
    });
    return m;
  }
  /** A bird's name in a pin's details goes to that bird in the list. */
  function wireGoto(box) {
    box.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => { closeSheet(); scrollToBird(b.dataset.goto); }));
  }
  /** A bird's 📍 button: up to the map, centred on its pin, with its popup open and the bird marked. */
  function showPin(key, sci) {
    const m = xPinByKey.get(key);
    if (!m) return;
    m.highlight = sci;
    goToMarker(m);
  }

  // ---------- "See other places": everywhere one bird was reported in the place, in the last 30 days ----------
  // eBird's list of the place's birds gives each one's latest sighting only, so the rest are asked
  // for one bird at a time, when wanted (one request, not one per bird up front).
  /** One species' places from Lyrebird, kept to the area being explored (eBird sometimes files neighbouring ones under it). */
  function speciesPlaces(reply) {
    const places = reply.places.filter(insideHere);
    return { places, away: reply.places.length - places.length };
  }
  const exploreDate = d => { const t = new Date(String(d) + 'T12:00:00'); return isNaN(t) ? String(d || '') : date(t); };
  /** The list of a species' places, newest first, each with its 📍 (and the just-outside ones counted). */
  function placesListHtml(reply) {
    const { places, away } = speciesPlaces(reply);
    return (places.length
        ? '<p>Reported at ' + num(places.length) + ' place' + (places.length === 1 ? '' : 's') + ' in the last ' + reply.days + ' days' +
            (places.length > 1 ? ', latest first:' : ':') + '</p><ol>' +
          places.map((p, n) => '<li>' + esc(p.loc || 'A reported sighting') + ' <span class="explore-when">' + esc(exploreDate(p.date)) + '</span> ' +
            '<button type="button" class="text-button explore-pin" data-bpin="' + n + '" aria-label="Show ' + esc(p.loc || 'this place') + ' on the map">' + PIN_ICON + 'Map</button></li>').join('') + '</ol>'
        : '<p>No places to show.</p>') +
      (away && !(exploreSource || {}).near ? '<p class="explore-when">' + num(away) + ' more place' + (away === 1 ? '' : 's') + ' just outside ' + esc(inSentence(exploreRegion)) + ' not shown.</p>' : '');
  }
  /** Pins for a species' places (green for "See other places", rust for a bird searched for), the map fitted to them. */
  function markPlaces(places, common, colour, radius) {
    clearBirdPins();
    if (!xMap || !places.length) return;
    xBirdMarkers = places.map(p => {
      const m = L.marker([p.lat, p.lng], { pane: 'xpins', keyboard: true, title: p.loc || 'A reported sighting', icon: pinIcon(radius * 3, colour, '#fff') });
      if (!touchy()) m.bindTooltip(esc(p.loc || 'A reported sighting'), { direction: 'top' });
      return bindPlace(m, () => '<div class="pin-popup"><strong>' + esc(p.loc || 'A reported sighting') + '</strong><p>' + esc(common) + ' reported here ' + esc(exploreDate(p.date)) + '.</p>' + linksHtml(p) + '</div>', { maxWidth: 260 });
    });
    xBirdPins = L.featureGroup(xBirdMarkers).addTo(xMap);
    const b = xBirdPins.getBounds();
    if (b.isValid() && !xMap.getBounds().contains(b)) xMap.fitBounds(b, { padding: [20, 20], maxZoom: 9 });
  }

  // ---------- A bird searched for: where it's been reported in the area, in the last 30 days ----------
  let exploreBird = null;                    // the species being shown (a checklist species), or null
  async function exploreBirdSearch(region, shapeP, sp) {
    const run = ++exploreRun, out = $('#explore-result'), name = inSentence(region);
    exploreRegion = region; exploreArea = null; exploreSource = { region }; exploreBird = sp;
    out.innerHTML = '<p class="working">Finding where ' + esc(sp.common) + ' has been reported in ' + esc(name) + ' lately…</p>' + skeleton('rows', 4);
    clearPins();
    $('#explore-loading').hidden = false;
    try {
      let [reply, shape] = await Promise.all([askLyrebird({ action: 'recent', region, species: sp.code }), shapeP]);
      if (run !== exploreRun) return;
      if (!reply || !reply.ok || !Array.isArray(reply.places)) throw new Error((reply && reply.message) || 'no answer');
      exploreArea = shape && shape.area ? shape : null;
      // An area eBird files nothing under: ask around its outline instead (as for its new birds)
      const near = !reply.places.length && region.length > 2 && circleAround(exploreArea);
      if (near) {
        const around = await askLyrebird({ action: 'recent', near, species: sp.code });
        if (run !== exploreRun) return;
        if (around && around.ok && Array.isArray(around.places)) { reply = around; exploreSource = { near }; }
      }
      const { places } = speciesPlaces(reply);
      // Nothing here: offer the bigger areas it's in (the state, then the country, then the whole world)
      const parts = region.split('-'), wider = parts.slice(0, -1).map((_, k) => parts.slice(0, k + 1).join('-')).reverse();
      // In a card, as a family's birds are, not loose on the page
      out.innerHTML = '<section class="explore-family explore-one kind-lifer">' + birdHead(sp, 'in ' + name) +
        (places.length ? placesListHtml(reply)
          : '<p>No reports of ' + esc(sp.common) + ' in ' + esc(name) + ' in the last ' + reply.days + ' days.' +
            ' Try a bigger area: ' + wider.map(c => '<button type="button" class="text-button" data-bird-in="' + esc(c) + '">' +
              esc(inSentence(c)) + '</button>').concat('<button type="button" class="text-button" data-bird-world>the whole world</button>').join(' or ') + '.</p>') + '</section>';
      markPlaces(places, sp.common, css('--rust') || '#9a4a26', 7);
    } catch (err) {
      if (run !== exploreRun) return;
      out.innerHTML = '<p class="ai-note">Sorry, its sightings couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    } finally {
      if (run === exploreRun) $('#explore-loading').hidden = true;
      redrawTrail();
    }
  }

  // ---------- A bird searched for with the whole world showing ----------
  // eBird gives recent sightings for a country or smaller, never the world at once. So the world answer is where the bird
  // lives: its range from GBIF's eBird records (the fact file's range map, on this map), AviList's words, and the
  // countries it's recorded in, each a button for that country's last 30 days.
  /** The countries a range's squares are in, the one with most squares first (a square out at sea is in none). */
  function countriesOfCells(cells, areas) {
    const list = [...areas].filter(([cc]) => exploreRegions.countries.some(c => c[0] === cc)), count = new Map();
    cells.forEach(c => {
      const lat = (c.box.lat[0] + c.box.lat[1]) / 2, lng = (c.box.lon[0] + c.box.lon[1]) / 2;
      const hit = list.find(([, a]) => inArea_(a, lat, lng));
      if (hit) count.set(hit[0], (count.get(hit[0]) || 0) + 1);
    });
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([cc]) => cc);
  }
  // The range on the map: the squares as one shape (so no grid of lines between them, and no darker seams), and a line
  // round its outside only: an edge two squares share is inside the range, so it's left out. Green on the map; on the
  // satellite pictures, where dark green is lost (and pale colours look like haze, or like the cream country borders),
  // a bright coral, the app's red made lighter, edged in a pale tint of it.
  const rangeLook = () => xBase === 'satellite'
    ? { fill: { fillColor: '#ff7a59', fillOpacity: 0.5 }, line: { color: '#ffe1d6', weight: 1.8, opacity: 1 } }
    : { fill: { fillColor: css('--green') || '#1b4332', fillOpacity: 0.3 }, line: { color: css('--green') || '#1b4332', weight: 1.4, opacity: 0.85 } };
  function rangeLayer(cells) {
    const key = (lat, lng) => lat.toFixed(4) + ',' + lng.toFixed(4), edges = new Map();
    const squares = cells.map(({ box: { lat: [s, n], lon: [w, e] } }) => {
      [[[s, w], [s, e]], [[s, e], [n, e]], [[n, w], [n, e]], [[s, w], [n, w]]].forEach(ab => {
        const k = key(...ab[0]) + '|' + key(...ab[1]);
        edges.set(k, edges.has(k) ? null : ab);                // seen twice: shared, so inside
      });
      return [[[s, w], [s, e], [n, e], [n, w]]];                // one polygon of one ring
    });
    const look = rangeLook();
    const fill = L.polygon(squares, Object.assign({ pane: 'xcountries', className: 'x-range', stroke: false, interactive: false }, look.fill));
    const line = L.polyline([...edges.values()].filter(Boolean), Object.assign({ pane: 'xcountries', className: 'x-range-edge', interactive: false, lineCap: 'square' }, look.line));
    const group = L.featureGroup([fill, line]);
    group.restyle = () => { const l = rangeLook(); fill.setStyle(l.fill); line.setStyle(l.line); };
    return group;
  }
  const birdHead = (sp, where) => {
    const mine = current.d.lifers.find(l => l.i === sp.i);
    return '<div class="explore-bird-head">' + birdIcon(sp.sci, sp.family, sp.order, 56) + '<div><h3>' + birdButton(sp.sci, esc(sp.common)) + localNameHtml(sp.i) +
      ' <span class="sci">' + esc(sp.sci) + '</span></h3><p class="explore-when">' +
      (mine ? 'On your list since ' + esc(date(mine.date)) : 'Not on your list yet') + ' · ' + esc(where) + '</p></div></div>';
  };
  async function exploreBirdWorld(sp) {
    const run = ++exploreRun, out = $('#explore-result');
    goRun++;
    clearTimeout(pickerTimer);
    clearNearMe();
    exploreRegion = ''; exploreArea = null; exploreSource = null; exploreBird = sp; exploreLast = null;
    out.innerHTML = '<p class="working">Finding where ' + esc(sp.common) + ' lives…</p>' + skeleton('rows', 4);
    clearPins();
    $('#explore-loading').hidden = false;
    await exploreMapWorld();                 // the whole world, before the range is drawn on it
    if (run !== exploreRun) return;
    try {
      const [range, ranges, areas] = await Promise.all([loadRange(sp.sci).catch(() => ({ cells: [] })), loadRanges(), countryAreas()]);
      if (run !== exploreRun) return;
      const cells = (range.cells || []).filter(c => c.box), lives = (ranges || {})[sp.sci] || '';
      const all = countriesOfCells(cells, areas), MOST = 30;
      // Many countries (a Barn Swallow's are most of the world): the 30 with the most records, by name
      const shown = all.slice(0, MOST).sort((a, b) => countryName(a).localeCompare(countryName(b)));
      out.innerHTML = '<section class="explore-family explore-one kind-lifer">' + birdHead(sp, 'across the world') +
        (lives ? '<p><strong>Where it lives:</strong> ' + esc(lives) + ' <span class="src">AviList</span></p>' : '') +
        (shown.length
          ? '<p>Recorded in ' + num(all.length) + ' ' + (all.length === 1 ? 'country' : 'countries') + ', shaded on the map. ' +
              'eBird gives recent sightings one country at a time: choose one for the last 30 days.</p>' +
            '<p class="explore-countries">' + shown.map(cc => '<button type="button" class="home-chip" data-bird-in="' + esc(cc) + '">' + esc(countryName(cc)) + '</button>').join('') + '</p>' +
            (all.length > MOST ? '<p class="explore-when">The ' + MOST + ' with the most records. For the other ' + num(all.length - MOST) + ', choose a country on the map or in the menus, then search again.</p>' : '')
          : '<p>No mapped records for it on GBIF. Choose a country on the map or in the menus, then search again, to ask eBird.</p>') +
        (range.key ? '<p class="explore-when">Range from ' + (range.ebird ? 'eBird records' : 'records') + ', via <a href="https://www.gbif.org/species/' + range.key + '" target="_blank" rel="noopener">GBIF.org</a>.</p>' : '') +
        '</section>';
      if (xMap && cells.length) {
        xRange = rangeLayer(cells).addTo(xMap);
        const b = xRange.getBounds();
        if (b.isValid()) xMap.fitBounds(b, { padding: [20, 20], maxZoom: 5 });
      }
    } catch (err) {
      if (run !== exploreRun) return;
      out.innerHTML = '<p class="ai-note">Sorry, where it lives couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    } finally {
      if (run === exploreRun) $('#explore-loading').hidden = true;
      redrawTrail();
    }
  }

  async function showOtherPlaces(btn) {
    const li = btn.closest('li'), box = li.querySelector('.explore-places');
    const open = !box.hidden;
    document.querySelectorAll('#explore-result .explore-places').forEach(b => { b.hidden = true; b.innerHTML = ''; });
    document.querySelectorAll('#explore-result .explore-more').forEach(b => { b.setAttribute('aria-expanded', 'false'); b.textContent = 'See other places'; });
    clearBirdPins();
    if (open) return;                                    // the second click closes it
    const run = exploreRun, sci = btn.dataset.sci, common = btn.dataset.common;
    btn.setAttribute('aria-expanded', 'true');
    btn.textContent = 'Hide other places';
    box.hidden = false;
    box.innerHTML = '<p class="working">Finding everywhere it\'s been reported…</p>' + skeleton('text', 3);
    try {
      const reply = await askLyrebird(Object.assign({ action: 'recent', species: btn.dataset.code }, exploreSource || { region: exploreRegion }));
      if (run !== exploreRun || box.hidden) return;      // a new search, or closed, meanwhile
      if (!reply || !reply.ok || !Array.isArray(reply.places)) throw new Error((reply && reply.message) || 'no answer');
      const { places } = speciesPlaces(reply);
      box.innerHTML = placesListHtml(reply);
      markPlaces(places, common, css('--green-soft') || '#4f7a5a', 6);
      redrawTrail();
    } catch (err) {
      if (run !== exploreRun || box.hidden) return;
      box.innerHTML = '<p class="ai-note">Sorry, the other places couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    }
  }

  $('#explore-result').addEventListener('click', e => {
    const more = e.target.closest('.explore-more');
    if (more) { showOtherPlaces(more); return; }
    const wider = e.target.closest('[data-bird-in]');
    if (wider && exploreBird) { exploreGo(wider.dataset.birdIn, { bird: exploreBird, keepSearch: true }); return; }
    if (e.target.closest('[data-bird-world]') && exploreBird) { exploreBirdWorld(exploreBird); return; }
    const bp = e.target.closest('[data-bpin]');
    // A 📍: up to its pin; on a phone, with a chip to come back down to this bird in the list
    if (bp) { const m = xBirdMarkers[Number(bp.dataset.bpin)]; if (m) { goToMarker(m); offerBack(bp.closest('li')); } return; }
    const b = e.target.closest('[data-pin]');
    if (b) { showPin(b.dataset.pin, b.dataset.sci); offerBack(b.closest('li')); }
  });

  // ---------- Search for a place: any country, state or county, or a hotspot pinned on the map ----------
  let placeItems = null;                 // every place Explore knows (about 4,200), made on first use
  function allPlaces() {
    if (placeItems || !exploreRegions) return placeItems || [];
    const R = exploreRegions, stateName = new Map();
    // Countries where you've seen birds, so their places come first when names are equal ("Florida")
    const home = new Set(current && current.d.stats ? Object.values(current.d.stats.species).flatMap(st => [...(st.states || [])].map(x => String(x).slice(0, 2))) : []);
    placeItems = R.countries.map(([code, name]) => ({ kind: 'country', code, name, where: 'Country', home: home.has(code) }));
    Object.entries(R.states).forEach(([cc, list]) => list.forEach(([code, name]) => {
      stateName.set(code, name);
      placeItems.push({ kind: 'state', code, name, where: countryName(cc), home: home.has(cc) });
    }));
    Object.entries(R.counties).forEach(([state, list]) => list.forEach(([code, name]) =>
      placeItems.push({ kind: 'county', code, name, where: (stateName.get(state) || state) + ', ' + countryName(state.slice(0, 2)), home: home.has(state.slice(0, 2)) })));
    return placeItems;
  }
  // Every species with an eBird code, so a bird can be searched for too: yours first ("bittern" finds the one
  // you've seen before the other eight), then the rest. Made again for each new list.
  let birdItems = null, birdItemsFor = null;
  const allBirds = () => {
    if (birdItems && birdItemsFor === current) return birdItems;
    const mine = new Set(current ? current.d.lifers.map(l => l.i) : []);
    birdItemsFor = current;
    return (birdItems = checklist.species.filter(sp => sp.code && !sp.extinct)
      .map(sp => ({ kind: 'bird', name: sp.common, where: sp.sci, i: sp.i, home: mine.has(sp.i) })));
  };
  // eBird's hotspots, for the state being explored (or the country, if it has no states, or around you):
  // asked for once you start searching, not before, and kept for the visit. England alone has 15,000.
  const hotspotLists = new Map();          // key → { status: 'loading' | 'ready' | 'failed', items, more }
  function hotspotScope() {
    if (exploreLast && exploreLast.spot && exploreLast.spot.scope) return exploreLast.spot.scope;   // still the list it came from
    if (exploreLast && exploreLast.nearMe) {
      const n = exploreLast.nearMe;
      return { key: 'near:' + n.lat + ',' + n.lng, ask: { near: n }, name: 'near you', region: '' };
    }
    const code = (exploreLast && exploreLast.scope) || trailAt;      // the whole world: too many hotspots to offer
    if (!code) return null;
    const region = code.split('-').slice(0, 2).join('-');
    return { key: region, ask: { region }, name: inSentence(region), region };
  }
  function hotspotsFor(scope) {
    if (!scope) return null;
    let got = hotspotLists.get(scope.key);
    if (got) return got;
    got = { status: 'loading', items: [], more: false };
    hotspotLists.set(scope.key, got);
    askLyrebird(Object.assign({ action: 'hotspots' }, scope.ask)).then(reply => {
      if (!reply || !reply.ok || !Array.isArray(reply.hotspots)) throw new Error((reply && reply.message) || 'no answer');
      got.items = reply.hotspots.map(([id, name, lat, lng, species, area]) => ({ kind: 'hotspot', id, name, lat, lng, species, weight: species, scope,
        where: (species ? num(species) + ' species' : 'eBird hotspot') + ' · ' + (area ? regionName(area) : scope.region ? regionName(scope.region) : 'near you') }));
      got.more = !!reply.more;
      got.status = 'ready';
    }).catch(() => { got.status = 'failed'; hotspotLists.delete(scope.key); })
      .then(() => { if (document.activeElement === $('#explore-search') && $('#explore-search').value.trim().length >= 2) showSuggestions(); });
    return got;
  }
  $('#explore-search').addEventListener('focus', () => hotspotsFor(hotspotScope()));

  let suggestions = [], suggestAt = -1;
  function showSuggestions() {
    const typed = $('#explore-search').value;
    const hs = hotspotsFor(hotspotScope());
    const hotspots = hs && hs.status === 'ready' ? hs.items : [];
    const listed = new Set(hotspots.map(h => h.id));
    // A pinned hotspot is found in the hotspots group (where choosing it shows all its birds); the pins
    // group keeps birders' own places, and hotspots outside the list being searched
    const pins = xPinList.filter(p => !p.hotspot || !listed.has(p.hotspot)).map(p => ({ kind: 'pin', key: p.key, name: p.loc || 'A reported sighting',
      where: (p.personal ? 'A birder\'s own place' : 'Hotspot') + ' on the map · ' + num(p.birds.length) + ' ' + pinWhat(p.birds.length) }));
    // In groups (pins, hotspots, places, birds), each under its heading, the best-matching group first
    const groups = searchGroups_(pins.concat(hotspots, allPlaces(), allBirds()), typed, 5);
    const loadingNote = hs && hs.status === 'loading' && typed.trim().length >= 2
      ? '<li class="xs-head" role="presentation">eBird hotspots</li><li class="xs-none">Finding the hotspots in ' + esc(hotspotScope().name) + '…</li>' : '';
    suggestions = groups.flatMap(g => g.items);
    suggestAt = suggestions.length ? 0 : -1;
    const list = $('#explore-suggest');
    let n = 0;
    const optionHtml = x => {
      const k = n++;
      return '<li role="option" id="xs-' + k + '" data-n="' + k + '"' + (k === suggestAt ? ' aria-selected="true"' : '') + '>' +
        (x.kind === 'pin' ? PIN_ICON : x.kind === 'hotspot' ? '<span class="xs-spot" aria-hidden="true">◉</span> ' : x.kind === 'bird' ? birdIcon(x.where, checklist.species[x.i].family, checklist.species[x.i].order, 22) + ' ' : '') +
        '<strong>' + esc(x.name) + '</strong> <span' + (x.kind === 'bird' ? ' class="sci"' : '') + '>' + esc(x.where) + '</span></li>';
    };
    list.innerHTML = suggestions.length || loadingNote
      ? groups.map(g => '<li class="xs-head" role="presentation">' + esc(g.label) + '</li>' + g.items.map(optionHtml).join('')).join('') + loadingNote
      : (typed.trim().length >= 2 ? '<li class="xs-none">No places, hotspots or birds match that</li>' : '');
    list.hidden = !list.innerHTML;
    $('#explore-search').setAttribute('aria-expanded', String(!list.hidden));
    $('#explore-search').setAttribute('aria-activedescendant', suggestAt >= 0 ? 'xs-' + suggestAt : '');
  }
  function moveSuggestion(by) {
    if (!suggestions.length) return;
    suggestAt = (suggestAt + by + suggestions.length) % suggestions.length;
    document.querySelectorAll('#explore-suggest [role=option]').forEach((li, n) => li.setAttribute('aria-selected', String(n === suggestAt)));
    $('#explore-search').setAttribute('aria-activedescendant', 'xs-' + suggestAt);
  }
  function hideSuggestions() {
    $('#explore-suggest').hidden = true;
    $('#explore-search').setAttribute('aria-expanded', 'false');
  }
  async function chooseSuggestion(x) {
    if (!x) return;
    hideSuggestions();
    $('#explore-search').value = x.name;
    if (x.kind === 'pin') { showPin(x.key, ''); return; }
    if (x.kind === 'hotspot') { exploreHotspot(x); return; }
    // A bird: where it's been, in the place the trail shows (the menus can still say an earlier place: after London,
    // then World, they still say London, which is how a search for a flamingo used to look only in London)
    if (x.kind === 'bird') { const sp = checklist.species[x.i]; if (trailAt) exploreGo(trailAt, { bird: sp, keepSearch: true }); else exploreBirdWorld(sp); return; }
    exploreGo(x.code, { keepSearch: true, toMap: true });
  }
  $('#explore-search').addEventListener('input', showSuggestions);
  $('#explore-search').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if ($('#explore-suggest').hidden) showSuggestions(); else moveSuggestion(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSuggestion(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); chooseSuggestion(suggestions[suggestAt]); }
    else if (e.key === 'Escape') hideSuggestions();
  });
  $('#explore-search').addEventListener('blur', () => setTimeout(hideSuggestions, 150));

  // The search bar stays in view (styles.css: .explore-bar). Its height keeps the map below it; a shadow once it's stuck.
  {
    const bar = $('.explore-bar');
    if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--explore-bar-h', Math.round(bar.offsetHeight) + 'px')).observe(bar);
    const stuck = () => { if (!bar.offsetParent) return; bar.classList.toggle('stuck', bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1 && scrollY > 0); };
    addEventListener('scroll', stuck, { passive: true });
  }
  $('#explore-suggest').addEventListener('mousedown', e => {      // mousedown: before the box loses focus
    const li = e.target.closest('[data-n]');
    if (!li) return;
    e.preventDefault();
    chooseSuggestion(suggestions[Number(li.dataset.n)]);
  });

  /** "World › United Kingdom › Scotland › Edinburgh": where you are, each step a way back up. */
  let trailAt = '';                    // the place the trail shows ('' for the whole world): what a search covers
  function exploreTrail(code) {
    trailAt = code || '';
    const parts = code ? code.split('-') : [];
    const steps = parts.map((_, n) => parts.slice(0, n + 1).join('-')).map(c => [c, c.length === 2 ? countryName(c) : regionName(c)]);
    $('#explore-trail').innerHTML = (steps.length ? '<button type="button" class="text-button" data-xgo="world">World</button>' : '<strong>World</strong> <span>· click a country, or search</span>') +
      steps.map((s, i) => ' › ' + (i < steps.length - 1 ? '<button type="button" class="text-button" data-xgo="' + esc(s[0]) + '">' + esc(s[1]) + '</button>' : '<strong>' + esc(s[1]) + '</strong>')).join('');
  }
  $('#explore-trail').addEventListener('click', e => {
    const b = e.target.closest('[data-xgo]');
    if (!b) return;
    if (b.dataset.xgo === 'world') { clearNearMe(); exploreMapWorld(); } else exploreGo(b.dataset.xgo);
  });

  // ---------- The menus: they follow the map and the search, and choosing in them goes there ----------
  function exploreCountryChanged() {
    const R = exploreRegions, cc = $('#explore-country').value;
    $('#explore-state').innerHTML = optionsHtml((R.states[cc] || []), 'All of it');
    $('#explore-state').disabled = !(R.states[cc] || []).length;
    exploreStateChanged();
  }
  function exploreStateChanged() {
    const list = exploreRegions.counties[$('#explore-state').value] || [];
    $('#explore-county').innerHTML = optionsHtml(list, 'All of it');
    $('#explore-county-box').hidden = !list.length;
  }
  /** Fills in the three menus for an eBird code, without going anywhere. */
  function setPicker(code) {
    const parts = code.split('-');
    $('#explore-country').value = parts[0];
    exploreCountryChanged();
    if (parts.length >= 2) { $('#explore-state').value = parts[0] + '-' + parts[1]; exploreStateChanged(); }
    if (parts.length === 3) $('#explore-county').value = code;
  }
  const pickerCode = () => $('#explore-county').value || $('#explore-state').value || $('#explore-country').value;
  // A short pause after a menu changes, so choosing a country then a state asks eBird once, not twice
  let pickerTimer = 0;
  const pickerChanged = () => { clearTimeout(pickerTimer); pickerTimer = setTimeout(() => exploreGo(pickerCode(), { toMap: true }), 600); };
  $('#explore-country').addEventListener('change', () => { exploreCountryChanged(); pickerChanged(); });
  $('#explore-state').addEventListener('change', () => { exploreStateChanged(); pickerChanged(); });
  $('#explore-county').addEventListener('change', pickerChanged);
  $('#explore-form').addEventListener('submit', e => { e.preventDefault(); exploreGo(pickerCode(), { toMap: true }); });

  /** A place's name as it reads mid-sentence: "the United Kingdom", "Suffolk". */
  const inSentence = code => (code.length === 2 ? countryInSentence_(code, regionName(code)) : regionName(code));
  const regionName = code => {
    const R = exploreRegions, all = R.countries.concat(R.states[code.slice(0, 2)] || [], ...Object.values(R.counties));
    const hit = all.find(r => r[0] === code);
    return hit ? hit[1] : code;
  };

  let exploreRun = 0;                  // goes up on each search and Reset, so a reply from an older one is ignored
  $('#explore-reset').addEventListener('click', () => {
    exploreRun++;
    goRun++;
    clearTimeout(pickerTimer);
    $('#explore-result').innerHTML = '';
    $('#explore-search').value = '';
    hideSuggestions();
    clearPins();
    clearNearMe();
    exploreArea = null;
    exploreLast = null;
    $('#explore-loading').hidden = true;
    setupExplore();                      // the country of your latest lifer, and the world map
  });

  /** Takes you to a bird in the list (from a pin's popup), and briefly highlights it. */
  function scrollToBird(sci) {
    const li = [...document.querySelectorAll('#explore-result li[data-sci]')].find(x => x.dataset.sci === sci);
    if (!li) return;
    li.scrollIntoView({ behavior: 'smooth', block: 'center' });
    li.classList.remove('flash');
    void li.offsetWidth;                 // restart the highlight if it's already running
    li.classList.add('flash');
  }

  /** One bird in the list: its picture, name, latest sighting (with its pin), and "See other places". */
  // ---------- Saved places: a country, state, county or hotspot, one press away, with what's new since you last looked ----------
  // Kept in this browser. "New since" is worked out when you open one (not fetched in the background), to spare eBird.
  const SAVED_KEY = 'lifelist.places', SAVED_MAX = 12;
  const readSaved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY)) || []; } catch (e) { return []; } };
  const writeSaved = list => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, SAVED_MAX))); } catch (e) { /* not kept */ } };
  const placeKey = last => !last ? '' : last.spot ? 'spot:' + last.spot.id : last.region || '';
  let freshSince = new Set();            // the new-for-you birds reported since you last looked at this saved place
  function renderSaved() {
    const box = $('#explore-saved'), list = readSaved(), here = placeKey(exploreLast);
    box.hidden = !list.length;
    box.innerHTML = list.length ? '<span class="explore-saved-label">Your places:</span>' + list.map(p =>
      '<span class="explore-saved-place' + (p.key === here ? ' here' : '') + '"><button type="button" class="text-button" data-saved-go="' + esc(p.key) + '">' + esc(p.name) + '</button>' +
      '<button type="button" class="explore-saved-drop" data-saved-drop="' + esc(p.key) + '" aria-label="Forget ' + esc(p.name) + '">×</button></span>').join('') : '';
  }
  $('#explore-saved').addEventListener('click', e => {
    const go = e.target.closest('[data-saved-go]'), drop = e.target.closest('[data-saved-drop]');
    if (drop) { writeSaved(readSaved().filter(p => p.key !== drop.dataset.savedDrop)); renderSaved(); refreshSaveButton(); return; }
    if (!go) return;
    const p = readSaved().find(x => x.key === go.dataset.savedGo);
    if (!p) return;
    if (p.spot) exploreHotspot(p.spot); else exploreGo(p.region);
  });
  /** The star by the results: save this place, or forget it. */
  function refreshSaveButton() {
    const b = $('#explore-result [data-save-place]'), key = placeKey(exploreLast);
    if (!b) return;
    const saved = readSaved().some(p => p.key === key);
    b.textContent = saved ? '★ Saved' : '☆ Save this place';
    b.setAttribute('aria-pressed', String(saved));
  }
  $('#explore-result').addEventListener('click', e => {
    if (!e.target.closest('[data-save-place]') || !exploreLast || exploreLast.nearMe) return;
    const key = placeKey(exploreLast), list = readSaved();
    if (list.some(p => p.key === key)) writeSaved(list.filter(p => p.key !== key));
    else {
      const name = ($('#explore-trail strong') || {}).textContent || key;
      const spot = exploreLast.spot ? { id: exploreLast.spot.id, name: exploreLast.spot.name, lat: exploreLast.spot.lat, lng: exploreLast.spot.lng, species: exploreLast.spot.species,
        scope: exploreLast.spot.scope } : null;
      list.unshift(Object.assign({ key, name, at: Date.now(), lastAt: Date.now(), lastNew: lastNewHere }, spot ? { spot } : { region: exploreLast.region }));
      writeSaved(list);
    }
    refreshSaveButton();
    renderSaved();
  });
  let lastNewHere = [];                  // the new-for-you birds in the list shown now (scientific names)

  let nearPoint = null;                  // Around me: where you are (rounded), so each bird says how far away it was reported
  const NEAR_SORT_KEY = 'lifelist.nearSort', SORT_KEY = 'lifelist.exploreSort';   // Around me's order; every other list's
  const kmFromYou = b => nearPoint && b.lat !== undefined && b.lat !== null ? kmBetween_(nearPoint, { lat: b.lat, lng: b.lng }) : null;
  const kmAway = km => (km < 10 ? (Math.round(km * 10) / 10).toFixed(1) : Math.round(km)) + ' km away';
  function exploreBirdLi(b, pinOf, rare, fr) {
    const sp = checklist.species[b.i], km = kmFromYou(b);
    // Planning with a friend: whose lifer it would be
    const joint = fr ? (b.seen ? '<span class="explore-new them">New for ' + esc(fr.name) + '</span>' : !fr.lifers.has(b.i) ? '<span class="explore-new both">New for you both</span>'
      : '<span class="explore-new">New for you</span>') : '';
    return '<li data-sci="' + esc(b.sci) + '">' + birdIcon(b.sci, sp.family, sp.order, 32) + '<div class="explore-bird">' + birdButton(b.sci, esc(b.common)) +
      (rare && !b.seen && !fr ? '<span class="explore-new">New for you</span>' : '') + joint +
      (freshSince.has(b.sci) ? '<span class="explore-new since">New since you last looked</span>' : '') + localNameHtml(b.i) +
      '<span class="explore-when">Last reported ' + esc(exploreDay(b.date)) + (b.loc ? ' · ' + esc(b.loc) : '') + (km !== null ? ' · <strong>' + kmAway(km) + '</strong>' : '') + '</span>' +
      // The links on a row of their own, always in the same order, so they line up from card to card
      '<span class="explore-actions">' +
      (sp.code ? '<button type="button" class="text-button explore-more" aria-expanded="false" data-code="' + esc(sp.code) + '" data-sci="' + esc(b.sci) + '" data-common="' + esc(b.common) + '">See other places</button>' : '') +
      (pinOf && pinOf.has(b.sci) ? '<button type="button" class="text-button explore-pin" data-pin="' + esc(pinOf.get(b.sci)) + '" data-sci="' + esc(b.sci) + '"' +
        ' aria-label="Show where ' + esc(b.common) + ' was last reported on the map">' + PIN_ICON + 'Map</button>' : '') + '</span>' +
      (sp.code ? '<div class="explore-places" hidden></div>' : '') + '</div></li>';
  }
  const exploreDay = d => { const t = new Date(String(d) + 'T12:00:00'); return isNaN(t) ? String(d || '') : date(t); };   // the raw date if it can't be read

  /** A circle around an area's outline, for eBird's "near a point" (null if it's wider than eBird's 50 km). */
  function circleAround(shape) {
    const a = shape && shape.area;
    if (!a || !isFinite(a.minX)) return null;
    const lat = (a.minY + a.maxY) / 2, lng = (a.minX + a.maxX) / 2;
    const km = Math.ceil(Math.hypot((a.maxX - a.minX) * 111.32 * Math.cos(lat * Math.PI / 180), (a.maxY - a.minY) * 110.57) / 2 + 2);
    return km <= 50 ? { lat, lng, km } : null;
  }

  /**
   * Is a sighting inside the place being explored? Yes if the map has no outline for it. One with no
   * position (rare: eBird gave a bad one): yes if eBird filed it under the place, but not if it came
   * from the circle around it (it could be anywhere in that).
   */
  const insideHere = o => (o.lat === undefined || o.lat === null) ? !(exploreSource || {}).near
    : !exploreArea || placeInArea_(o.lat, o.lng, exploreArea.area, exploreArea.neighbours, exploreArea.marginKm, (exploreSource || {}).near ? 10 : Infinity);

  /** Asks eBird (through Lyrebird) for a place's birds, keeps the ones inside it, and lists and pins the new ones. */
  // New for you (the birds you haven't seen) or Rarities (what eBird flags as unusual there, seen or not)
  let exploreMode = 'new';
  let exploreLast = null;              // the last area listed, to list again when the switch changes: { region, shapeP }, { nearMe } or { spot, scope }
  const rarities = n => n === 1 ? 'rarity' : 'rarities';

  /**
   * Asks eBird (through Lyrebird) for a place's birds, keeps the ones inside it, and lists and pins
   * the new ones (or the rarities). With other.nearMe ({ lat, lng, km }), the birds around you instead;
   * with other.spot (a hotspot from the search box), the birds reported at that one hotspot.
   */
  async function exploreSearch(region, shapeP, other) {
    other = other || {};
    const nearMe = other.nearMe, spot = other.spot;
    nearPoint = nearMe || null;
    exploreLast = nearMe ? { nearMe } : spot ? { spot, scope: other.scope } : { region, shapeP };
    const run = ++exploreRun, out = $('#explore-result'), rare = exploreMode === 'rare';
    clearSubFilter();                                // a new search: every bird again
    const name = nearMe ? 'your area' : spot ? spot.name : inSentence(region);
    const where = nearMe ? 'within ' + nearMe.km + ' km of you' : (spot ? 'at ' : 'in ') + name;
    exploreBird = null;
    exploreRegion = nearMe ? '' : spot ? other.scope || '' : region;
    exploreArea = null;
    out.innerHTML = '<p class="working">Asking eBird ' + (rare ? 'about rarities' : 'what\'s been seen') + ' ' + esc(where) + ' lately…</p>' + skeleton('rows', 6);
    clearPins();
    $('#explore-loading').hidden = false;
    try {
      const ask = Object.assign({ action: 'recent' }, nearMe ? { near: nearMe } : { region: spot ? spot.id : region }, rare ? { notable: true } : {});
      let [reply, shape] = await Promise.all([askLyrebird(ask), shapeP]);
      if (run !== exploreRun) return;     // reset, or another place picked, while eBird was answering
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
      if (rare && !reply.notable) throw new Error('this Lyrebird is too old to know about rarities');
      exploreArea = !nearMe && !spot && shape && shape.area ? shape : null;
      // "See other places" from a hotspot looks across its state (or around you, if that's where it came from)
      exploreSource = nearMe ? { near: nearMe } : spot ? (spot.scope && spot.scope.ask.near ? { near: spot.scope.ask.near } : { region: exploreRegion }) : { region };
      // Some areas have nothing filed under them (eBird counts all of Lothian as "Edinburgh"): then ask
      // for everything within a circle around the area's outline, and keep what's inside it
      // (for rarities, an empty list is just a quiet month, so there's no telling: ask anyway)
      const near = !nearMe && !spot && !(reply.species || []).length && region.length > 2 && circleAround(exploreArea);
      if (near) {
        const around = await askLyrebird(Object.assign({ action: 'recent', near }, rare ? { notable: true } : {}));
        if (run !== exploreRun) return;
        if (around && around.ok && (around.species || []).length) { reply = around; exploreSource = { near }; }
      }
      // eBird sometimes files a sighting under a neighbouring area: only the ones inside this one count
      // (around you, everything eBird found within the circle counts)
      const all = reply.species || [];
      const inside = nearMe || spot ? all : all.filter(insideHere), outside = exploreSource.near || spot ? [] : all.filter(o => !insideHere(o));
      // With a friend: the birds new for either of you (your seen ones are kept, marked, if they'd be new for them)
      const fr = exploreFriend();
      const seen = new Set(current.d.lifers.map(l => l.i)), opts = { all: rare || !!fr };
      const r = exploreList_({ species: inside }, checklist, seen, opts), away = exploreList_({ species: outside }, checklist, seen, opts);
      listFamilies = r.families;                    // for filtering to a borough
      let joint = null;
      if (fr) {
        const keep = l => { l.families.forEach(f => { f.birds = f.birds.filter(b => !b.seen || !fr.lifers.has(b.i) || rare); }); l.families = l.families.filter(f => f.birds.length); };
        keep(r); keep(away);
        const birds = r.families.flatMap(f => f.birds);
        joint = { both: birds.filter(b => !b.seen && !fr.lifers.has(b.i)).length, me: birds.filter(b => !b.seen && fr.lifers.has(b.i)).length, them: birds.filter(b => b.seen && !fr.lifers.has(b.i)).length };
        // New for you both first in each family
        r.families.forEach(f => f.birds.sort((a, b) => ((a.seen || fr.lifers.has(a.i)) - (b.seen || fr.lifers.has(b.i))) || a.i - b.i));
      }
      // A saved place: which new-for-you birds weren't in its list the last time you looked
      const key = placeKey(exploreLast), savedList = readSaved(), saved = !rare && !fr && savedList.find(p => p.key === key);
      lastNewHere = r.families.flatMap(f => f.birds).filter(b => !b.seen).map(b => b.sci);
      freshSince = new Set(saved && saved.lastNew ? lastNewHere.filter(s => !saved.lastNew.includes(s)) : []);
      const sinceLine = saved ? '<p class="explore-summary explore-since">' + (freshSince.size
        ? '<strong>' + num(freshSince.size) + ' new since you last looked</strong> (' + esc(date(new Date(saved.lastAt))) + '), marked below.'
        : 'Nothing new for you since you last looked (' + esc(date(new Date(saved.lastAt))) + ').') + '</p>' : '';
      if (saved) { saved.lastNew = lastNewHere; saved.lastAt = Date.now(); writeSaved(savedList); }
      const pins = explorePins_(r.families);
      const pinOf = new Map();                       // which pin each bird is on
      pins.forEach(p => p.birds.forEach(b => pinOf.set(b.sci, p.key)));
      const awayBirds = away.families.flatMap(f => f.birds);
      const shown = r.families.reduce((n, f) => n + f.birds.length, 0);
      const pinsLine = pins.length && !spot ? ' They\'re at ' + num(pins.length) + ' place' + (pins.length === 1 ? '' : 's') + ' on the map.' : '';
      const summary = rare
        ? '<strong>' + num(shown) + ' ' + rarities(shown) + '</strong> reported ' + esc(where) + ' in the last ' + reply.days + ' days' +
          (shown ? ', ' + num(r.newCount) + ' of ' + (shown === 1 ? 'it' : 'them') + ' new for you.' : '.') + (shown ? pinsLine : '')
        : '<strong>' + num(r.newCount) + ' of the ' + num(r.total) + ' species</strong> reported ' + esc(where) + ' in the last ' + reply.days + ' days ' +
          (r.newCount === 1 ? 'is' : 'are') + ' new for you.' + pinsLine;
      out.innerHTML = '<p class="explore-summary">' + summary + '</p>' + sinceLine +
        (!nearMe ? '<p class="explore-save"><button type="button" class="button small" data-save-place aria-pressed="false">☆ Save this place</button></p>' : '') +
        (joint ? '<p class="explore-summary explore-joint">With ' + esc(fr.name) + ': <strong>' + num(joint.both) + ' new for you both</strong>, ' +
          num(joint.me) + ' just for you, ' + num(joint.them) + ' just for ' + esc(fr.name) + '.</p>' : '') +
        (spot ? '<p class="ai-note">' + (spot.species ? num(spot.species) + ' species have been recorded here altogether. ' : '') +
          '<a href="' + esc(hotspotLink({ hotspot: spot.id })) + '" target="_blank" rel="noopener">' + esc(spot.name) + ' on eBird</a> · ' +
          '<a href="' + esc(mapsLink(spot)) + '" target="_blank" rel="noopener">Google Maps</a></p>' : '') +
        (rare && shown ? '<p class="ai-note">Birds eBird flags as unusual for the place or time of year. Many aren\'t confirmed yet.</p>' : '') +
        (exploreSource.near && !nearMe && !spot ? '<p class="ai-note">eBird files ' + esc(name) + '\'s sightings under a neighbouring area, so these are the ones within its boundary.</p>' : '') +
        // The list by family or by place (each place with its birds, busiest first); around you, nearest first too.
        // All are drawn, and the switch shows one (REDESIGN.md, block 3)
        (r.families.length > 0 && !spot ? '<div class="switch mode-switch explore-nearsort" role="radiogroup" aria-label="Group the list">' +
          (nearMe ? '<button type="button" role="radio" data-nearsort="near">Nearest first</button>' : '') +
          '<button type="button" role="radio" data-nearsort="family">By family</button><button type="button" role="radio" data-nearsort="place">By place</button></div>' : '') +
        (nearMe && r.families.length ? '<section class="explore-family explore-nearest kind-' + (rare ? 'species' : 'lifer') + '"><h3>Nearest first</h3><ul>' +
          r.families.flatMap(f => f.birds).map(b => ({ b, km: kmFromYou(b) })).sort((x, y) => (x.km === null ? 1e9 : x.km) - (y.km === null ? 1e9 : y.km))
            .map(x => exploreBirdLi(x.b, pinOf, rare, fr)).join('') + '</ul></section>' : '') +
        (r.families.length ? '<div class="explore-byfamily">' + r.families.map(f =>
          '<section class="explore-family kind-' + (rare ? 'species' : 'lifer') + '"><h3>' + esc(f.family) + ' <span class="sci">' + esc(f.familyLatin) + '</span></h3><ul>' +
          f.birds.map(b => exploreBirdLi(b, pinOf, rare, fr)).join('') + '</ul></section>').join('') + '</div>' +
          (!spot ? '<div class="explore-byplace">' + explorePlaces_(r.families).map(p =>
            '<section class="explore-family kind-' + (rare ? 'species' : 'lifer') + '"><h3>' + (p.loc ? esc(p.loc) : 'Place not given') +
            ' <span class="sci">' + num(p.birds.length) + ' bird' + (p.birds.length === 1 ? '' : 's') + '</span></h3><ul>' +
            p.birds.map(b => exploreBirdLi(b, pinOf, rare, fr)).join('') + '</ul></section>').join('') + '</div>' : '')
          : '<p class="ai-note">' + (rare ? 'No rarities reported ' + esc(where) + ' lately.' : r.total ? 'You\'ve seen every species reported here lately.' : 'Nothing reported ' + esc(where) + ' in the last ' + reply.days + ' days.') + '</p>') +
        (awayBirds.length ? '<details class="explore-away"><summary>' + num(awayBirds.length) + ' more ' + (rare ? rarities(awayBirds.length) : 'new bird' + (awayBirds.length === 1 ? '' : 's')) +
            ' last reported just outside ' + esc(name) + '</summary><p class="ai-note">Their latest sighting was just over the boundary. "See other places" shows whether they\'ve been seen inside ' + esc(name) + ' too.</p><ul>' + awayBirds.map(b => exploreBirdLi(b, null, rare, fr)).join('') + '</ul></details>' : '');
      setNearSort(spot ? '' : readNearSort(!!nearMe));
      refreshSaveButton();
      renderSaved();
      drawPins(pins, rare);
      if (nearMe) showNearMe(nearMe);
      if (spot && xMap) xMap.setView([spot.lat, spot.lng], 13);
    } catch (err) {
      if (run !== exploreRun) return;
      out.innerHTML = '<p class="ai-note">Sorry, the sightings couldn\'t be fetched just now (' + esc(err.message) + ').</p>';
    } finally {
      if (run === exploreRun) $('#explore-loading').hidden = true;
      redrawTrail();
    }
  }

  // The list's order, remembered: around you nearest first (the default), by family or by place; elsewhere by family
  // (the default) or by place. (One hotspot is one place: always by family.)
  const readNearSort = near => {
    let v = '';
    try { v = localStorage.getItem(near ? NEAR_SORT_KEY : SORT_KEY) || ''; } catch (e) { v = ''; }
    return near ? (['near', 'family', 'place'].includes(v) ? v : 'near') : (v === 'place' ? 'place' : 'family');
  };
  function setNearSort(v) {
    const out = $('#explore-result');
    if (v) out.dataset.nearsort = v; else delete out.dataset.nearsort;
    const sw = out.querySelector('.explore-nearsort');
    out.querySelectorAll('button[data-nearsort]').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.nearsort === v)); b.tabIndex = b.dataset.nearsort === v ? 0 : -1; });
  }
  $('#explore-result').addEventListener('click', e => {
    const b = e.target.closest('button[data-nearsort]');
    if (!b) return;
    setNearSort(b.dataset.nearsort);
    try { localStorage.setItem(exploreLast && exploreLast.nearMe ? NEAR_SORT_KEY : SORT_KEY, b.dataset.nearsort); } catch (err) { /* not remembered */ }
    redrawTrail();
  });

  // The switch: list the same area again, the other way
  function exploreAgain() {
    if (exploreLast && exploreLast.nearMe) exploreSearch(null, null, { nearMe: exploreLast.nearMe });
    else if (exploreLast && exploreLast.spot) exploreSearch(null, null, { spot: exploreLast.spot, scope: exploreLast.scope });
    else if (exploreLast && exploreLast.region) exploreSearch(exploreLast.region, exploreLast.shapeP);
  }
  $('#explore-with').addEventListener('change', exploreAgain);
  function setExploreMode(mode) {
    exploreMode = mode;
    const sw = $('.explore-mode');
    sw.dataset.mode = mode;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.xmode === mode)); b.tabIndex = b.dataset.xmode === mode ? 0 : -1; });
    if (exploreLast && exploreLast.nearMe) exploreSearch(null, null, { nearMe: exploreLast.nearMe });
    else if (exploreLast && exploreLast.spot) exploreSearch(null, null, { spot: exploreLast.spot, scope: exploreLast.scope });
    else if (exploreLast && exploreLast.region) exploreSearch(exploreLast.region, exploreLast.shapeP);
  }
  $('.explore-mode').addEventListener('click', e => {
    const b = e.target.closest('button[data-xmode]');
    if (b && b.dataset.xmode !== exploreMode) setExploreMode(b.dataset.xmode);
  });
  $('.explore-mode').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setExploreMode(exploreMode === 'new' ? 'rare' : 'new');
    $('.explore-mode [data-xmode="' + exploreMode + '"]').focus();
  });

  // ---------- One hotspot, chosen in the search box: the birds reported there ----------
  function exploreHotspot(h) {
    goRun++;
    clearTimeout(pickerTimer);
    clearPins();
    const scope = h.scope && h.scope.region;
    if (scope) {
      exploreTrail(scope);                 // the state (or country) it's in, then the hotspot
      $('#explore-trail').innerHTML = $('#explore-trail').innerHTML.replace(/<strong>(.*?)<\/strong>$/, '<button type="button" class="text-button" data-xgo="' + esc(scope) + '">$1</button>') +
        ' › <strong>' + esc(h.name) + '</strong>';
    } else {
      $('#explore-trail').innerHTML = '<button type="button" class="text-button" data-xgo="world">World</button> › Around you › <strong>' + esc(h.name) + '</strong>';
    }
    exploreSearch(null, null, { spot: h, scope: scope || '' });
  }

  // ---------- Around me: the birds within 25 km of where you are ----------
  // Your browser asks you first. The position is rounded to 2 decimal places (about a kilometre)
  // before it leaves the page, and only goes to Lyrebird (and on to eBird); nothing keeps it.
  const NEAR_ME_KM = 25;
  let xNearCircle = null, xNearDot = null;
  function clearNearMe() { if (xNearCircle) { xNearCircle.remove(); xNearCircle = null; } if (xNearDot) { xNearDot.remove(); xNearDot = null; } }
  async function showNearMe(near) {
    if (!(await ensureXMap())) return;
    if (xStates) { xStates.remove(); xStates = null; }
    dropSubs();
    restyle(() => xWorld.setStyle(xLook().base));
    clearNearMe();
    xNearCircle = L.circle([near.lat, near.lng], { pane: 'xcircle', radius: near.km * 1000, color: css('--green') || '#2f5d46', weight: 1.5, fill: false, dashArray: '4 4', interactive: false }).addTo(xMap);
    // You are here: the same rounded position that was sent (to about a kilometre), above the pins
    xNearDot = L.marker([near.lat, near.lng], { icon: L.divIcon({ className: 'you-here', html: '<span class="you-dot"></span>', iconSize: [24, 24], iconAnchor: [12, 12] }),
      title: 'You are here', alt: 'You are here', zIndexOffset: 1000, keyboard: true })
      .bindTooltip('You are here (to about a kilometre: the position sent to eBird)', { direction: 'top' }).addTo(xMap);
    xMap.invalidateSize();
    xMap.fitBounds(xNearCircle.getBounds(), { padding: [12, 12] });
  }
  $('#explore-near').addEventListener('click', () => {
    const out = $('#explore-result');
    if (!navigator.geolocation) { out.innerHTML = '<p class="ai-note">This browser can\'t tell where you are. Search for a place instead.</p>'; return; }
    const run = ++goRun;
    exploreRun++;                        // anything still on its way from before is ignored
    clearPins();
    $('#explore-search').value = '';
    hideSuggestions();
    $('#explore-trail').innerHTML = '<button type="button" class="text-button" data-xgo="world">World</button> › <strong>Around you</strong>';
    out.innerHTML = '<p class="working">Finding where you are (your browser will ask first)…</p>';
    navigator.geolocation.getCurrentPosition(pos => {
      if (run !== goRun) return;
      const round = x => Math.round(x * 100) / 100;
      exploreSearch(null, null, { nearMe: { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude), km: NEAR_ME_KM } });
    }, err => {
      if (run !== goRun) return;
      out.innerHTML = '<p class="ai-note">' + (err.code === 1 ? 'No problem: your location stays private. Search for a place instead.' : 'Your location couldn\'t be found just now. Search for a place instead.') + '</p>';
    }, { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });


  // Back to Find birds: its map was hidden, so it's told its size again
