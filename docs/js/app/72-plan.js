  // ===== Part: Plan my trip, in Explore: the AI suggests an outing, this page checks it. (docs/js/app/72-plan.js) =====
  // 1. Where you are (rounded to about a kilometre), and eBird's recent sightings near you, through Lyrebird.
  // 2. The birds new for you, gathered into places (planCandidates_).
  // 3. The AI is sent the places (names, distances, birds; never your position) and suggests stops, an order and a reason for each.
  // 4. checkPlan_ checks it against the same places and your time. If it doesn't pass, or the AI is unavailable, greedyPlan_.
  const PLAN_KM = { foot: 5, car: 25 }, PLAN_PLACES = 12;
  let planMap = null, planLayer = null, planRun = 0;
  const codeIndex = () => { if (!codeIndex.map) codeIndex.map = new Map(checklist.species.filter(s => s.code).map(s => [s.code, s.i])); return codeIndex.map; };
  const commonOf = i => checklist.species[i].common;
  const planMins = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const planKm = k => (k < 10 ? (Math.round(k * 10) / 10).toFixed(1) : Math.round(k)) + ' km';

  $('#plan-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!current) return;
    const out = $('#plan-result'), run = ++planRun;
    const opts = { hours: Number(document.querySelector('input[name="plan-hours"]:checked').value), travel: document.querySelector('input[name="plan-travel"]:checked').value };
    if (!navigator.geolocation) { out.innerHTML = '<p class="ai-note">This browser can\'t tell where you are, so a trip can\'t be planned from here.</p>'; return; }
    out.innerHTML = '<p class="working">Finding where you are (your browser will ask first)…</p>';
    navigator.geolocation.getCurrentPosition(pos => {
      const round = x => Math.round(x * 100) / 100;
      planFrom({ lat: round(pos.coords.latitude), lng: round(pos.coords.longitude) }, opts, run);
    }, err => {
      if (run !== planRun) return;
      out.innerHTML = '<p class="ai-note">' + (err.code === 1 ? 'No problem: your location stays private. A trip needs a starting point, though.' : 'Your location couldn\'t be found just now.') + '</p>';
    }, { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });

  async function planFrom(start, opts, run) {
    const out = $('#plan-result');
    out.innerHTML = '<p class="working">Asking eBird what\'s been seen near you…</p>' + skeleton('rows', 3);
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
    if (!route) { out.innerHTML = '<p class="ai-note">No place near you fits in ' + esc(planMins(opts.hours * 60)) + '. Try a longer time.</p>'; return; }
    drawTripPlan(route, start, opts, { by, why, notes, summary });
  }

  function drawTripPlan(route, start, opts, how) {
    const out = $('#plan-result');
    const going = opts.travel === 'car' ? 'drive' : 'walk';
    out.innerHTML = '<p class="plan-badge ' + (how.by === 'ai' ? 'by-ai' : 'by-code') + '">' + (how.by === 'ai'
        ? 'Suggested by the AI, checked by this page'
        : 'Planned by this page alone (the AI ' + esc(how.why.replace(/^the AI /, '')) + ')') + '</p>' +
      '<p class="explore-summary"><strong>' + num(route.lifers) + ' possible lifer' + (route.lifers === 1 ? '' : 's') + '</strong> at ' + num(route.stops.length) + ' stop' + (route.stops.length === 1 ? '' : 's') +
        ', about <strong>' + esc(planMins(route.minutes)) + '</strong> with the way back (' + esc(planKm(route.km)) + ' as the crow flies).</p>' +
      (how.summary ? '<p class="plan-summary">' + esc(how.summary) + '</p>' : '') +
      (how.notes.includes('shortened') ? '<p class="ai-note">The AI\'s plan was longer than your time, so its last stops were left off.</p>' : '') +
      (how.notes.includes('wrongbird') ? '<p class="ai-note">A reason that named a bird not reported at that stop was left out.</p>' : '') +
      '<div class="plan-split"><div id="plan-map" class="plan-map" role="region" aria-label="Map of the planned stops, numbered in order, from where you are"></div>' +
      '<ol class="plan-stops">' + route.stops.map(s => '<li><div class="plan-stop-head"><strong>' + esc(s.name) + '</strong>' +
          '<span class="explore-when">' + esc(planMins(s.legMinutes)) + ' ' + going + ' (' + esc(planKm(s.legKm)) + ') · ' + esc(planMins(s.minutes)) + ' there</span></div>' +
        (s.why ? '<p class="plan-why">' + esc(s.why) + '</p>' : '') +
        (s.birds.length ? '<p class="plan-birds">' + num(s.birds.length) + ' new: ' + s.birds.map(i => birdButton(checklist.species[i].sci, esc(commonOf(i)))).join(', ') + '</p>' : '') +
        (s.alsoHere.length ? '<p class="explore-when">Also here: ' + s.alsoHere.map(i => esc(commonOf(i))).join(', ') + '</p>' : '') +
        '<a class="text-button" href="https://www.google.com/maps/dir/?api=1&amp;destination=' + s.lat + ',' + s.lng + '&amp;travelmode=' + (opts.travel === 'car' ? 'driving' : 'walking') + '" target="_blank" rel="noopener">Directions</a></li>').join('') + '</ol></div>' +
      '<p class="ai-note">Birds are reported, not promised: eBird\'s latest sighting at each place in the last 30 days.</p>';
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
      L.marker([start.lat, start.lng], { icon: L.divIcon({ className: 'you-here', html: '<span class="you-dot"></span>', iconSize: [24, 24], iconAnchor: [12, 12] }), title: 'You are here', alt: 'You are here', keyboard: true })
        .bindTooltip('You are here (to about a kilometre)'),
    ].concat(route.stops.map((s, k) => L.marker([s.lat, s.lng], { icon: pinIcon(26, css('--rust') || '#9a4a26', '#fff', k + 1), title: (k + 1) + '. ' + s.name, keyboard: true })
      .bindTooltip((k + 1) + '. ' + esc(s.name))))).addTo(planMap);
    planMap.fitBounds(planLayer.getBounds(), { padding: [24, 24] });
    mapControls(planMap, { fit: () => planLayer.getBounds(), fitMax: 15, full: $('#plan-map') });      // fit the stops, full screen (68-mapkit)
  }
