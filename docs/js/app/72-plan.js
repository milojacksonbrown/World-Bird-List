  // ===== Part: Plan a trip: the AI suggests an outing, this page checks it. (docs/js/app/72-plan.js) =====
  // 1. Where it starts (rounded to about a kilometre): where you are, or a place, UK postcode or coordinates typed in,
  //    or a spot tapped on a map (REDESIGN.md, block 5). Then eBird's recent sightings near it, through Lyrebird.
  // 2. The birds new for you, gathered into places (planCandidates_).
  // 3. The AI is sent the places (names, distances, birds; never your position) and suggests stops, an order and a reason for each.
  // 4. checkPlan_ checks it against the same places and your time. If it doesn't pass, or the AI is unavailable, greedyPlan_.
  const PLAN_KM = { foot: 5, car: 25, transit: 15 }, PLAN_PLACES = 12;
  let planMap = null, planLayer = null, planRun = 0;
  const codeIndex = () => { if (!codeIndex.map) codeIndex.map = new Map(checklist.species.filter(s => s.code).map(s => [s.code, s.i])); return codeIndex.map; };
  const commonOf = i => checklist.species[i].common;
  const planMins = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const planKm = k => (k < 10 ? (Math.round(k * 10) / 10).toFixed(1) : Math.round(k)) + ' km';

  // ---------- Where it starts ----------
  // planStart is null for "where you are" (asked for when the plan is made), or a chosen spot: { lat, lng, label }.
  // Positions are rounded to two decimal places, about a kilometre, before they go anywhere.
  let planStart = null, startMap = null, startPin = null, whereList = [], whereAt = -1, whereRun = 0, whereTimer = 0;
  const round2 = x => Math.round(x * 100) / 100;
  const startNote = t => { $('#plan-start-note').textContent = t; };
  /** Starts from a chosen spot: shown in the note, and as a pin on the map if it's open. */
  function setStart(lat, lng, label) {
    planStart = { lat: round2(lat), lng: round2(lng), label };
    startNote('Starting from ' + label + '.');
    if (startMap) drawStartPin(true);
  }
  function drawStartPin(move) {
    if (!startMap) return;
    if (startPin) { startPin.remove(); startPin = null; }
    if (!planStart) return;
    startPin = L.marker([planStart.lat, planStart.lng], { icon: L.divIcon({ className: 'you-here', html: '<span class="you-dot"></span>', iconSize: [24, 24], iconAnchor: [12, 12] }),
      title: 'Start', alt: 'Start', keyboard: false }).addTo(startMap);
    if (move) startMap.setView([planStart.lat, planStart.lng], Math.max(startMap.getZoom(), 11));
  }
  /** Where to open the map: the start, else the country of your latest day out (fitted once its outline has
   *  loaded), else the whole world. (Your file's positions aren't kept, so it can't be nearer than that.) */
  function mapOpening() {
    if (planStart) return { at: [planStart.lat, planStart.lng], zoom: 11 };
    const days = (current && current.d.outings && current.d.outings.days) || [];      // (newest first)
    return { at: [25, 0], zoom: 2, country: days.length ? days[0].country : '' };
  }
  async function fitCountry(cc) {
    const world = await loadCoarseWorld().catch(() => null), f = world && world.features.find(x => countryCode_(x.properties) === cc);
    if (!f || !startMap || planStart) return;
    // The biggest piece (a country's mainland, not its far islands), so the map opens where you'd tap
    const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
    const ring = polys.map(p => p[0]).sort((a, b) => b.length - a.length)[0];
    startMap.fitBounds(L.latLngBounds(ring.map(([lng, lat]) => [lat, lng])), { padding: [8, 8] });
  }
  // Pick on a map: a small map; a tap (or click) there is the start
  $('#plan-pick').addEventListener('click', e => {
    const box = $('#plan-start-map'), open = box.hidden;
    box.hidden = !open;
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.textContent = open ? 'Hide the map' : 'Pick on a map';
    if (!open || !window.L) return;
    if (!startMap) {
      const o = mapOpening();
      startMap = L.map(box, { scrollWheelZoom: false, zoomSnap: 0.5 }).setView(o.at, o.zoom);
      if (o.country) fitCountry(o.country);
      startMap.attributionControl.setPrefix(false);
      L.tileLayer(DAY_BASES.map.url, { attribution: DAY_BASES.map.credit, maxZoom: 18 }).addTo(startMap);
      startMap.on('click', ev => setStart(ev.latlng.lat, ev.latlng.lng, 'the spot you picked (' + round2(ev.latlng.lat) + ', ' + round2(ev.latlng.lng) + ')'));
      if (!planStart) startNote('Tap the map where you\'d like to start.');
    } else startMap.invalidateSize();
    drawStartPin(true);
  });
  // Use my location: asked now, so you see where it'll start
  $('#plan-here').addEventListener('click', () => {
    if (!navigator.geolocation) { startNote('This browser can\'t tell where you are: type a place instead.'); return; }
    startNote('Finding where you are (your browser will ask first)…');
    navigator.geolocation.getCurrentPosition(pos => { $('#plan-where').value = ''; setStart(pos.coords.latitude, pos.coords.longitude, 'where you are (to about a kilometre)'); },
      err => startNote(err.code === 1 ? 'No problem: your location stays private. Type a place, or pick one on the map.' : 'Your location couldn\'t be found just now. Type a place instead.'),
      { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });
  // The typed box: coordinates read here; a postcode asked of postcodes.io; a place, of Photon (as you type, after a pause)
  const whereBox = $('#plan-where'), whereUl = $('#plan-where-list');
  function showWhere(list, note) {
    whereList = list; whereAt = -1;
    whereUl.innerHTML = list.length ? list.map((p, k) => '<li role="option" id="plan-where-' + k + '" aria-selected="false" data-k="' + k + '">' + esc(p.label) + '</li>').join('')
      : (note ? '<li class="plan-where-none" role="option" aria-disabled="true" aria-selected="false">' + esc(note) + '</li>' : '');
    whereUl.hidden = !whereUl.innerHTML;
    whereBox.setAttribute('aria-expanded', String(!whereUl.hidden));
    whereBox.removeAttribute('aria-activedescendant');
  }
  function pickWhere(k) {
    const p = whereList[k];
    if (!p) return;
    whereBox.value = p.label;
    showWhere([]);
    setStart(p.lat, p.lng, p.label);
  }
  async function lookUp(text) {
    const want = parseStart_(text), run = ++whereRun;
    if (!want) { showWhere([]); return; }
    if (want.kind === 'coords') { showWhere([{ label: round2(want.lat) + ', ' + round2(want.lng), lat: want.lat, lng: want.lng }]); return; }
    if (want.kind === 'place' && want.q.length < 3) { showWhere([]); return; }
    try {
      let list = [];
      if (want.kind === 'place') {
        const r = await fetch('https://photon.komoot.io/api/?limit=5&lang=en&q=' + encodeURIComponent(want.q));
        list = photonPlaces_(await r.json(), 5);
      } else {
        const r = await fetch('https://api.postcodes.io/' + (want.kind === 'postcode' ? 'postcodes/' : 'outcodes/') + encodeURIComponent(want.code));
        const j = await r.json(), x = j && j.status === 200 && j.result;
        if (x && isFinite(x.latitude) && isFinite(x.longitude)) {
          // (A full postcode's council; not a half's, as postcodes.io lists all a half touches, in no order)
          const where = want.kind === 'postcode' && typeof x.admin_district === 'string' ? x.admin_district : '';
          list = [{ label: (x.postcode || x.outcode + ' (postcode area)') + (where ? ', ' + where : ''), lat: x.latitude, lng: x.longitude }];
        }
      }
      if (run === whereRun) showWhere(list, list.length ? '' : 'Nothing found by that name');
    } catch (e) { if (run === whereRun) showWhere([], 'The place search isn\'t answering just now'); }
  }
  whereBox.addEventListener('input', () => {
    clearTimeout(whereTimer);
    if (!whereBox.value.trim() && planStart && !/^where you are/.test(planStart.label)) { planStart = null; drawStartPin(); startNote('Starting from where you are (your browser will ask).'); }
    whereTimer = setTimeout(() => lookUp(whereBox.value), 300);
  });
  whereBox.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!whereList.length) return;
      e.preventDefault();
      whereAt = (whereAt + (e.key === 'ArrowDown' ? 1 : -1) + whereList.length) % whereList.length;
      whereUl.querySelectorAll('[role="option"]').forEach((li, k) => li.setAttribute('aria-selected', String(k === whereAt)));
      whereBox.setAttribute('aria-activedescendant', 'plan-where-' + whereAt);
    } else if (e.key === 'Enter') {
      e.preventDefault();                                     // (not the form: the first match, or the one chosen)
      if (whereList.length) pickWhere(Math.max(0, whereAt)); else { clearTimeout(whereTimer); lookUp(whereBox.value); }
    } else if (e.key === 'Escape' && !whereUl.hidden) { e.preventDefault(); e.stopPropagation(); showWhere([]); }
  });
  whereUl.addEventListener('mousedown', e => e.preventDefault());       // (so the box keeps focus)
  whereUl.addEventListener('click', e => { const li = e.target.closest('[data-k]'); if (li) pickWhere(Number(li.dataset.k)); });
  whereBox.addEventListener('blur', () => setTimeout(() => showWhere([]), 150));

  $('#plan-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!current) return;
    const out = $('#plan-result'), run = ++planRun;
    const opts = { hours: Number(document.querySelector('input[name="plan-hours"]:checked').value), travel: document.querySelector('input[name="plan-travel"]:checked').value };
    if (planStart) { planFrom(Object.assign({ chosen: true }, planStart), opts, run); return; }
    if (!navigator.geolocation) { out.innerHTML = '<p class="ai-note">This browser can\'t tell where you are: type a place to start from instead.</p>'; return; }
    out.innerHTML = '<p class="working">Finding where you are (your browser will ask first)…</p>';
    navigator.geolocation.getCurrentPosition(pos => {
      planFrom({ lat: round2(pos.coords.latitude), lng: round2(pos.coords.longitude) }, opts, run);
    }, err => {
      if (run !== planRun) return;
      out.innerHTML = '<p class="ai-note">' + (err.code === 1 ? 'No problem: your location stays private. Type a place to start from, or pick one on the map.' : 'Your location couldn\'t be found just now. Type a place to start from instead.') + '</p>';
    }, { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });

  async function planFrom(start, opts, run) {
    const out = $('#plan-result');
    out.innerHTML = '<p class="working">Asking eBird what\'s been seen near ' + (start.chosen ? 'there' : 'you') + '…</p>' + skeleton('rows', 3);
    let reply;
    try {
      reply = await askLyrebird({ action: 'recent', near: { lat: start.lat, lng: start.lng, km: PLAN_KM[opts.travel] } });
      if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
    } catch (err) {
      if (run === planRun) out.innerHTML = '<p class="ai-note">Sorry, eBird couldn\'t be asked just now (' + esc(err.message) + ').</p>';
      return;
    }
    if (run !== planRun) return;
    const mine = new Set(current.d.lifers.map(l => l.i)), idx = codeIndex();
    const sightings = (reply.species || []).map(o => Object.assign({ i: idx.get(o.code) }, o)).filter(o => o.i !== undefined && !mine.has(o.i) && !checklist.species[o.i].extinct);
    const { places, between } = planCandidates_(sightings, start, PLAN_PLACES);
    if (!places.length) {
      out.innerHTML = '<p class="ai-note">Nothing new for you has been reported within ' + PLAN_KM[opts.travel] + ' km in the last ' + (reply.days || 30) + ' days. Try by car, or Find birds for further afield.</p>';
      return;
    }
    out.innerHTML = '<p class="working">Planning a route between ' + num(places.length) + ' places…</p>' + skeleton('rows', 3);
    let route = null, by = 'ai', why = '', notes = [], summary = '';
    try {
      const trip = { travel: opts.travel, hours: opts.hours, between,
        places: places.map(p => ({ id: p.id, name: p.name, km: p.km, birds: p.birds.slice(0, 15).map(commonOf) })) };
      const ai = await askLyrebird({ action: 'plan', trip });
      if (!ai || !ai.ok) throw new Error((ai && ai.message) || 'no answer');
      if (ai.status !== 'plan') throw new Error(ai.reason || 'no plan');
      const checked = checkPlan_(ai, places, between, opts, commonOf);
      if (!checked.ok) throw new Error('its plan didn\'t pass the checks: ' + checked.reason);
      route = checked.route; notes = checked.notes;
      if (ai.summary && !/\d/.test(ai.summary)) summary = ai.summary;          // numbers come from this page, not the AI
    } catch (err) {
      by = 'code'; why = err.message;
      route = greedyPlan_(places, between, opts);
    }
    if (run !== planRun) return;
    if (!route) { out.innerHTML = '<p class="ai-note">No place near ' + (start.chosen ? 'there' : 'you') + ' fits in ' + esc(planMins(opts.hours * 60)) + '. Try a longer time.</p>'; return; }
    drawTripPlan(route, start, opts, { by, why, notes, summary });
  }

  function drawTripPlan(route, start, opts, how) {
    const out = $('#plan-result');
    const going = { car: 'drive', transit: 'by bus or train', foot: 'walk' }[opts.travel] || 'walk';
    out.innerHTML = '<p class="plan-badge ' + (how.by === 'ai' ? 'by-ai' : 'by-code') + '">' + (how.by === 'ai'
        ? 'Suggested by the AI, checked by this page'
        : 'Planned by this page alone (the AI ' + esc(how.why.replace(/^the AI /, '')) + ')') + '</p>' +
      '<p class="explore-summary"><strong>' + num(route.lifers) + ' possible lifer' + (route.lifers === 1 ? '' : 's') + '</strong> at ' + num(route.stops.length) + ' stop' + (route.stops.length === 1 ? '' : 's') +
        ', about <strong>' + esc(planMins(route.minutes)) + '</strong> with the way back (' + esc(planKm(route.km)) + ' as the crow flies).</p>' +
      (how.summary ? '<p class="plan-summary">' + esc(how.summary) + '</p>' : '') +
      (how.notes.includes('shortened') ? '<p class="ai-note">The AI\'s plan was too long, so its last stops were left off.</p>' : '') +
      (how.notes.includes('wrongbird') ? '<p class="ai-note">One of the AI\'s reasons named the wrong bird, so it was left out.</p>' : '') +
      '<div class="plan-split"><div id="plan-map" class="plan-map" role="region" aria-label="Map of the planned stops, numbered in order, from ' + (start.chosen ? 'the start' : 'where you are') + '"></div>' +
      '<ol class="plan-stops">' + route.stops.map(s => '<li><div class="plan-stop-head"><strong>' + esc(s.name) + '</strong>' +
          '<span class="explore-when">' + esc(planMins(s.legMinutes)) + ' ' + going + ' (' + esc(planKm(s.legKm)) + ') · ' + esc(planMins(s.minutes)) + ' there</span></div>' +
        (s.why ? '<p class="plan-why">' + esc(s.why) + '</p>' : '') +
        (s.birds.length ? '<p class="plan-birds">' + num(s.birds.length) + ' new: ' + s.birds.map(i => birdButton(checklist.species[i].sci, esc(commonOf(i)))).join(', ') + '</p>' : '') +
        (s.alsoHere.length ? '<p class="explore-when">Also here: ' + s.alsoHere.map(i => esc(commonOf(i))).join(', ') + '</p>' : '') +
        '<a class="text-button" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + s.lat + ',' + s.lng + '&amp;travelmode=' + ({ car: 'driving', transit: 'transit', foot: 'walking' }[opts.travel] || 'walking') + '" target="_blank" rel="noopener">Directions</a></li>').join('') + '</ol></div>' +
      '<p class="ai-note">From eBird sightings in the last 30 days, so the birds may have moved on.</p>';
    drawPlanMap(route, start);
    redrawTrail();
  }

  function drawPlanMap(route, start) {
    if (!window.L) return;
    if (planMap) { planMap.remove(); planMap = null; }
    planMap = L.map('plan-map', { scrollWheelZoom: false, zoomSnap: 0.25 });
    planMap.attributionControl.setPrefix(false);
    L.tileLayer(DAY_BASES.map.url, { attribution: DAY_BASES.map.credit, maxZoom: 18 }).addTo(planMap);
    const pts = [[start.lat, start.lng]].concat(route.stops.map(s => [s.lat, s.lng]), [[start.lat, start.lng]]);
    planLayer = L.featureGroup([
      L.polyline(pts, { color: css('--trail') || '#b5523b', weight: 3, dashArray: '6 6', interactive: false }),
      L.marker([start.lat, start.lng], { icon: L.divIcon({ className: 'you-here', html: '<span class="you-dot"></span>', iconSize: [24, 24], iconAnchor: [12, 12] }),
        title: start.chosen ? 'Start' : 'You are here', alt: start.chosen ? 'Start' : 'You are here', keyboard: true })
        .bindTooltip(start.chosen ? 'Start: ' + esc(start.label) : 'You are here (to about a kilometre)'),
    ].concat(route.stops.map((s, k) => L.marker([s.lat, s.lng], { icon: pinIcon(26, css('--rust') || '#9a4a26', '#fff', k + 1), title: (k + 1) + '. ' + s.name, keyboard: true })
      .bindTooltip((k + 1) + '. ' + esc(s.name))))).addTo(planMap);
    planMap.fitBounds(planLayer.getBounds(), { padding: [24, 24] });
    mapControls(planMap, { fit: () => planLayer.getBounds(), fitMax: 15, full: $('#plan-map') });      // fit the stops, full screen (68-mapkit)
  }
