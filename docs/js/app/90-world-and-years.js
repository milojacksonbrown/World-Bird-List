  // ===== Part: Where in the world (region bars, the map, zooming into a country) and the year charts. (docs/js/app/90-world-and-years.js) =====
  // ---------- Plate II: region bars and the Oceans card ----------
  function renderRegions(d) {
    const bar = r =>
      '<div class="row"><span class="name">' + esc(r.name) + '</span>' +
      '<span class="figs">' + num(r.seen) + ' / ' + num(r.total) + ' · ' + pct(r.pct) + '</span></div>' +
      '<div class="track" aria-hidden="true"><div class="fill" style="width:' + (r.pct * 100).toFixed(2) + '%"></div></div>';
    const land = d.regions.filter(r => r.name !== 'Oceans');
    const sea = d.regions.find(r => r.name === 'Oceans');
    $('#region-bars').innerHTML = land.map(r => '<li>' + bar(r) + '</li>').join('') +
      (sea ? '<li class="sea">' + bar(sea) + '<span class="note">Seabirds found at sea or on remote islands, so not shaded on the map.</span></li>' : '');
  }

  // ---------- Plate III: lifers per year and per month ----------
  function renderCharts(d) {
    charts.forEach(c => c.destroy());
    charts = [];
    if (!window.Chart) { $('.charts').textContent = 'The charts could not load (no internet?).'; return; }
    const ink = css('--ink-soft'), rule = css('--rule');
    Chart.defaults.font.family = css('--sans');
    const plural = (n, word) => n + ' ' + (word === 'species' || n === 1 ? word : word + 's');   // "species" is the same either way
    const title = word => (word === 'species' ? 'Species' : word[0].toUpperCase() + word.slice(1) + 's');

    // Bars, with an optional dashed checklists line on its own scale (right-hand axis)
    const chart = (labels, data, colour, unit, checklists) => {
      const datasets = [{ label: title(unit), data, backgroundColor: colour, borderRadius: 2, maxBarThickness: 40, order: 2 }];
      const scales = {
        x: { grid: { display: false }, ticks: { color: ink } },
        y: { beginAtZero: true, ticks: { color: ink, precision: 0 }, grid: { color: rule } },
      };
      if (checklists) {
        datasets.push({ type: 'line', label: 'Checklists', data: checklists, yAxisID: 'y2', order: 1,
          borderColor: ink, backgroundColor: ink, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 2, tension: 0.25 });
        scales.y2 = { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { color: ink, precision: 0 } };
      }
      return {
        type: 'bar',
        data: { labels, datasets },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          plugins: {
            legend: { display: !!checklists, position: 'bottom', labels: { color: ink, boxWidth: 14, boxHeight: 10 } },
            tooltip: { callbacks: { label: c => plural(c.parsed.y, c.dataset.type === 'line' ? 'checklist' : unit) } },
          },
          scales,
        },
      };
    };

    // Every year from the first to the last, including quiet years
    const ys = Object.keys(d.checklistsPerYear).concat(Object.keys(d.perYear)).map(Number).sort((a, b) => a - b);
    const years = ys.length ? Array.from({ length: ys[ys.length - 1] - ys[0] + 1 }, (_, i) => ys[0] + i) : [];
    const byYear = obj => years.map(y => obj[y] || 0);

    charts.push(new Chart($('#chart-years'), chart(years.map(String), byYear(d.perYear), css('--green-soft'), 'lifer')));
    charts.push(new Chart($('#chart-months'), chart(MONTHS, Array.from(d.perMonth), css('--rust'), 'lifer')));
    charts.push(new Chart($('#chart-sp-years'), chart(years.map(String), byYear(d.speciesPerYear), css('--map-3'), 'species', byYear(d.checklistsPerYear))));
    charts.push(new Chart($('#chart-sp-months'), chart(MONTHS, Array.from(d.speciesPerMonth), css('--map-2'), 'species', Array.from(d.checklistsPerMonth))));
  }

  // ---------- Plate II: the progress map ----------
  async function renderMap(d) {
    if (!window.L) { $('#map').textContent = 'The map could not load (no internet?). The figures beside it still work.'; return; }
    const byRegion = new Map(d.regions.map(r => [r.name, r]));
    const speciesIn = new Map(d.countries.map(c => [c.code, c.species]));
    await loadTotals();
    // Birded countries shaded by the share of eBird's recorded species seen there; unbirded stay plain
    const scale = shadeScale(d.countries.map(c => c.species));
    const totalOf = cc => (regionTotals && regionTotals.regions && regionTotals.regions[cc]) || null;

    if (!map) {
      map = L.map('map', { worldCopyJump: true, minZoom: 1, maxZoom: 6, zoomSnap: 0.25, scrollWheelZoom: false })
        .setView([20, 10], 1.25);
      map.attributionControl.setPrefix(false)
        .addAttribution('Outlines: <a href="https://www.naturalearthdata.com/">Natural Earth</a>');
      wheelWhenWanted(map);
    }
    if (!countryShapes) {
      try {
        const res = await (worldShapes || fetch(WORLD_URL).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
        countryShapes = res;
      } catch (e) {
        $('.map-note').textContent = 'Country outlines could not load (no internet?). The figures beside the map still work.';
        return;
      }
    }
    if (countryLayer) countryLayer.remove();
    if (stateLayer) { stateLayer.remove(); stateLayer = null; }
    countryLayer = L.geoJSON(countryShapes, {
      style: f => ({
        fillColor: scale.fill(speciesIn.get(countryCode_(f.properties)), totalOf(countryCode_(f.properties))), fillOpacity: 1, color: css('--rule'), weight: 0.6,
      }),
      onEachFeature: (f, layer) => {
        const p = f.properties, region = regionForCountry_(p), r = byRegion.get(region);
        const n = speciesIn.get(countryCode_(p)), t = totalOf(countryCode_(p));
        if (n) layer.on('click', () => openCountry(countryCode_(p)));          // zoom in to its regions
        layer.bindTooltip('<strong>' + esc(p.NAME) + '</strong><br>' +
          (n ? num(n) + (t ? ' of ' + num(t) + ' species (' + pct(Math.min(1, n / t)) + ')' : ' species recorded here') +
            '<br><em>Click to see its regions</em>' : 'Not birded yet') +
          (r ? '<br><span class="tip-region">' + esc(region) + ': ' + num(r.seen) + ' of ' + num(r.total) +
            ' regional species seen (' + pct(r.pct) + ')</span>' : ''), { sticky: true });
      },
    }).addTo(map);
    map.invalidateSize();
    if (!map._fittedWorld) {          // first time only, so a zoom the visitor chose is kept on redraws
      map.fitBounds([[-55, -168], [78, 180]]);
      map._fittedWorld = true;
    }

    $('#map-legend').innerHTML = scale.legend;
    // A button per birded country: another way in, for phones and keyboards
    $('#map-countries').innerHTML = d.countries.length ? '<span class="lead">See the regions of:</span>' +
      d.countries.map(c => '<button type="button" class="chip" data-cc="' + esc(c.code) + '">' + esc(countryName(c.code)) + '</button>').join('') : '';
    if (zoomed) openCountry(zoomed.cc);              // redrawn after a change (e.g. a name fix): stay zoomed in
  }

  /**
   * How the map is shaded, and its legend. With eBird's totals: five fixed bands of
   * the share of the species recorded in a place that you've seen there, the same
   * on the world map and inside a country, so a shade always means the same thing.
   * A birded place with no total gets its own shade, rather than a guess. Without
   * the totals file: species seen, on a square-root scale up to the best place.
   * @param {number[]} counts  species seen in each birded place (for the fallback scale)
   */
  const PCT_BANDS = [5, 10, 20, 40];               // upper edges, in %; the fifth band is 40% or more
  function shadeScale(counts) {
    const colour = n => css(n ? '--map-' + n : '--map-none');
    const key = (c, words) => '<span class="key"><span class="swatch" style="background:' + c + '"></span>' + words + '</span>';
    if (regionTotals) {
      const band = p => 1 + PCT_BANDS.filter(edge => p >= edge).length;
      return {
        fill: (n, total) => !n ? colour(0) : total ? colour(band(100 * n / total)) : css('--map-unknown'),
        legend: key(colour(0), 'not birded') +
          [1, 2, 3, 4, 5].map(k => key(colour(k), k === 1 ? 'under ' + PCT_BANDS[0] + '%'
            : k === 5 ? PCT_BANDS[3] + '%+' : PCT_BANDS[k - 2] + '–' + PCT_BANDS[k - 1] + '%')).join('') +
          '<span class="key">of the species recorded there (eBird)</span>' + key(css('--map-unknown'), 'birded, no eBird total'),
      };
    }
    const most = Math.max(0, ...counts);
    const shade = n => (!n || !most) ? 0 : Math.max(1, Math.min(5, Math.ceil(Math.sqrt(n / most) * 5)));
    const upTo = k => Math.round(most * (k / 5) ** 2);
    return {
      fill: n => colour(shade(n)),
      legend: key(colour(0), 'not birded') +
        [1, 2, 3, 4, 5].map(k => key(colour(k), 'up to ' + num(Math.max(1, upTo(k))))).join('') + '<span class="key">species</span>',
    };
  }

  /** A country's English name: from countries.json, else the map's own, else its code. */
  function countryName(cc) {
    if (countries && countries.byCode[cc]) return countries.byCode[cc].name;
    const f = countryShapes && countryShapes.features.find(x => countryCode_(x.properties) === cc);
    return f ? f.properties.NAME : cc;
  }

  /** The totals file, fetched once: optional, so without it there are no % bars and states show as codes. */
  let totalsLoading = null;
  function loadTotals() {
    totalsLoading = totalsLoading || fetch('data/region-totals.json')
      .then(res => res.ok ? res.json() : null).catch(() => null)
      .then(t => { regionTotals = t; $('#totals-credit').hidden = !t; });   // credit eBird whenever its totals are used
    return totalsLoading;
  }

  // ---------- Zooming into a country: its states, provinces or regions ----------
  async function openCountry(cc) {
    if (!map || !current) return;
    zoomed = { cc };
    let file = regionFiles.get(cc);
    if (file === undefined) {                       // fetched the first time, then kept
      try { const res = await fetch('data/regions/' + cc + '.json'); file = res.ok ? await res.json() : null; }
      catch (e) { file = null; }
      regionFiles.set(cc, file);
    }
    await loadTotals();
    if (!zoomed || zoomed.cc !== cc) return;        // the visitor moved on while it loaded
    const { level, shapes, unmapped } = countryRegions_(file, current.d.stats, cc, regionTotals);
    // The same % bands as the world map (or, without totals, the country's own species scale)
    const scale = shadeScale(shapes.map(s => s.species).concat(unmapped.map(s => s.species)));

    countryLayer.setStyle(f => countryCode_(f.properties) === cc ? { fillOpacity: 0, opacity: 0 } : { fillOpacity: 0.35, opacity: 0.5 });
    if (stateLayer) stateLayer.remove();
    stateLayer = L.geoJSON({ type: 'FeatureCollection', features: shapes.map(s =>
      ({ type: 'Feature', properties: s, geometry: { type: 'MultiPolygon', coordinates: s.polys } })) }, {
      // A group (Sulawesi, Leinster...) is drawn as its parts: lines in its own colour, so it reads as one region
      style: f => { const fill = scale.fill(f.properties.species, f.properties.total);
        // (a slightly thicker line also covers hairline gaps where simplified neighbours don't quite meet)
        return { fillColor: fill, fillOpacity: 1, color: f.properties.group ? fill : css('--rule'), weight: f.properties.group ? 1.6 : 0.6 }; },
      onEachFeature: (f, layer) => {
        const s = f.properties;
        layer.bindTooltip('<strong>' + esc(s.name) + '</strong><br>' + (s.species
          ? num(s.species) + (s.total ? ' of ' + num(s.total) : '') + ' species · ' + num(s.lifers) + ' lifer' + (s.lifers === 1 ? '' : 's')
          : 'Not birded yet' + (s.total ? ' · ' + num(s.total) + ' species recorded there' : '')), { sticky: true });
      },
    }).addTo(map);
    // Fit the birded regions (the whole country if none are drawn)
    const birded = L.featureGroup();
    stateLayer.eachLayer(l => { if (l.feature.properties.species) birded.addLayer(L.geoJSON(l.feature)); });
    const bounds = birded.getLayers().length ? birded.getBounds() : stateLayer.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [16, 16], maxZoom: 6 });

    $('#map-legend').innerHTML = scale.legend;
    renderCountryPanel(cc, level, shapes.filter(s => s.species).concat(unmapped.map(u => Object.assign({ unmapped: true }, u))));
    redrawTrail();
  }

  /**
   * Beside the map: the country's birded counties or regions, most species first, and a way back.
   * Like the world bars, a bar shows the share of the species recorded there (eBird's total) you've seen;
   * where no total is known there's no bar, so nothing looks complete that isn't.
   */
  function renderCountryPanel(cc, level, rows) {
    rows.sort((a, b) => b.species - a.species);
    const unit = level === 'counties' ? ['county', 'counties'] : ['region', 'regions'];
    const anyTotals = rows.some(r => r.total);
    $('#region-bars').innerHTML =
      '<li class="country-head"><button type="button" class="text-button" data-act="world">← Back to world</button>' +
        '<span class="country-title">' + esc(countryName(cc)) + ' <button type="button" class="text-button explore-link" data-explore="' + esc(cc) + '">Explore new birds here</button></span>' +
        '<span class="note">' + num(rows.length) + ' ' + unit[rows.length === 1 ? 0 : 1] + ' birded. ' +
        (anyTotals ? 'Bars show how many of the species ever recorded there (eBird) you\'ve seen.' : 'Shaded by species recorded.') + '</span></li>' +
      rows.map(r => {
        const pctSeen = r.total ? Math.min(1, r.species / r.total) : null;
        const ebirdCode = exploreCodeFor(cc, level, r);
        return '<li><div class="row"><span class="name">' + esc(r.name) + (r.unmapped ? ' <span class="note">(not on the map)</span>' : '') +
            (ebirdCode ? ' <button type="button" class="text-button explore-link" data-explore="' + esc(ebirdCode) + '">Explore</button>' : '') + '</span>' +
          '<span class="figs">' + num(r.species) + (r.total ? ' / ' + num(r.total) + ' · ' + pct(pctSeen) : ' species') +
          ' · ' + num(r.lifers) + ' lifer' + (r.lifers === 1 ? '' : 's') + '</span></div>' +
          (pctSeen === null ? '' : '<div class="track" aria-hidden="true"><div class="fill" style="width:' + (pctSeen * 100).toFixed(2) + '%"></div></div>') + '</li>';
      }).join('');
  }

  function closeCountry() {
    zoomed = null;
    if (stateLayer) { stateLayer.remove(); stateLayer = null; }
    renderRegions(current.d);
    renderMap(current.d);
    map.fitBounds([[-55, -168], [78, 180]]);
    redrawTrail();
  }

  $('#region-bars').addEventListener('click', e => {
    if (e.target.closest('[data-act="world"]')) closeCountry();
    const x = e.target.closest('[data-explore]');
    if (x) exploreAt(x.dataset.explore);
  });

  /**
   * A map row's eBird region code, for Explore: state rows already use eBird's codes; counties on
   * the map come from Natural Earth, so they're matched to eBird's counties by name.
   */
  function exploreCodeFor(cc, level, r) {
    if (!exploreRegions) return '';
    if (level !== 'counties') return /^[A-Z]{2}-[A-Z0-9]+$/.test(r.code || '') ? r.code : '';
    const tidy = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
    for (const [state, list] of Object.entries(exploreRegions.counties)) {
      if (state.slice(0, 2) !== cc) continue;
      const hit = list.find(c => tidy(c[1]) === tidy(r.name));
      if (hit) return hit[0];
    }
    return '';
  }

  /** The main map's "Explore" links: Explore, at that place, scrolled into view. */
  function exploreAt(code) { exploreGo(code, { scroll: true }); }
  $('#map-countries').addEventListener('click', e => {
    const b = e.target.closest('button[data-cc]');
    if (b) { openCountry(b.dataset.cc); $('#map').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });


  /** Reads an eBird file chosen with the button or dropped on the page (in the browser: never uploaded). */
  function readFile(file) {
    if (!file) return;
    if (/\.zip$/i.test(file.name)) {
      status('That\'s the .zip from eBird. Please unzip it first and upload the MyEBirdData.csv file inside.');
      return;
    }
    if (!/\.csv$/i.test(file.name) && !/csv/.test(file.type)) {
      status('That doesn\'t look like a .csv file. Please use the MyEBirdData.csv file from eBird.');
      return;
    }
    status('Reading ' + file.name + '…');
    const reader = new FileReader();
    reader.onload = () => { show(reader.result, 'Your life list, from ' + file.name); ownFileRead(reader.result, file.name); };
    reader.onerror = () => status('Sorry, that file could not be read.');
    reader.readAsText(file);
  }

  $('#file').addEventListener('change', e => {
    readFile(e.target.files[0]);
    e.target.value = '';   // allow choosing the same file again
  });

  // Drag and drop: a file dragged anywhere over the page shows a drop target, and dropping it
  // reads it like the button. Only once the page is ready (the buttons are showing).
  // Counting enters and leaves, since moving over child elements fires both.
  let dragDepth = 0;
  const draggingFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const ready = () => !$('#controls').hidden;
  const dropZone = on => { document.body.classList.toggle('dragging', on); if (!on) dragDepth = 0; };
  window.addEventListener('dragenter', e => {
    if (!draggingFiles(e) || !ready()) return;
    e.preventDefault();
    dragDepth++;
    dropZone(true);
  });
  window.addEventListener('dragover', e => {
    if (!draggingFiles(e)) return;
    e.preventDefault();                          // without this the browser opens the file instead
    e.dataTransfer.dropEffect = ready() ? 'copy' : 'none';
  });
  window.addEventListener('dragleave', e => {
    if (!draggingFiles(e)) return;
    if (--dragDepth <= 0) dropZone(false);
  });
  window.addEventListener('drop', e => {
    if (!draggingFiles(e)) return;
    e.preventDefault();
    dropZone(false);
    if (!ready()) return;
    if (e.dataTransfer.files.length > 1) status('Please drop just one file: MyEBirdData.csv.');
    else { readFile(e.dataTransfer.files[0]); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });

  $('#sample').addEventListener('click', async () => {
    status('Loading the sample data…');
    try {
      const res = await fetch('data/sample-ebird.csv');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      show(await res.text(), 'Sample data: the author\'s own life list');
    } catch (e) {
      status('Sorry, the sample data could not be loaded (' + e.message + ').');
    }
  });

