  // ===== Part: Share trip: the card (phone or poster), its preview and its editor. (docs/js/app/30-share-card.js) =====
  // ---------- The trip as a picture, to share or save: drawn on a canvas, in the site's own style ----------
  // cors: for a picture from the stickers' CDN (it allows it), so the canvas can still be saved
  const loadImage = (src, cors) => new Promise(ok => { const im = new Image(); if (cors) im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });

  /** Text wrapped to a width, at most `lines` lines (the last one ending "…" if it had to be cut). */
  function wrapText(c, text, width, lines) {
    const words = String(text).split(/\s+/), out = [];
    let line = '';
    words.forEach(w => {
      const next = line ? line + ' ' + w : w;
      if (c.measureText(next).width > width && line) { out.push(line); line = w; } else line = next;
    });
    if (line) out.push(line);
    if (out.length > lines) { out.length = lines; out[lines - 1] = out[lines - 1].replace(/\s*\S*$/, '') + '…'; }
    return out;
  }

  // ---------- The preview: the card as it will be saved, then Download, or Share on a phone ----------
  let shareCard = null;                      // { blob, name, title, url } being previewed
  function showSharePreview(blob, name, title, heading) {
    if (shareCard) URL.revokeObjectURL(shareCard.url);
    shareCard = { blob, name, title, url: URL.createObjectURL(blob) };
    $('#share-title').textContent = heading;
    $('#share-img').src = shareCard.url;
    $('#share-img').alt = 'The card: ' + title;
    // Share… only where the browser can hand a picture to the phone's share sheet (Messages, WhatsApp, Instagram…)
    const file = window.File ? new File([blob], name, { type: 'image/png' }) : null;
    $('#share-send').hidden = !(file && navigator.canShare && navigator.canShare({ files: [file] }));
    const dlg = $('#share-preview');
    if (!dlg.open) dlg.showModal();
    $('#share-download').focus();
  }
  /** The picture to save or share: the preview itself for the phone card; a poster drawn again at print size. */
  async function finalCanvas() {
    if (!shareEdit) return null;
    if (shareEdit.format !== 'poster') return drawCard(shareEdit, 'preview');
    $('#share-busy').textContent = 'Drawing your poster at print size…';
    try { return await drawCard(shareEdit, 'full'); } finally { $('#share-busy').textContent = ''; }
  }
  const cardFileName = ext => (shareCard ? shareCard.name : 'day-out.png').replace(/\.png$/, '') + (shareEdit && shareEdit.format === 'poster' ? '-poster-' + shareEdit.paper + (shareEdit.orient === 'landscape' ? '-landscape' : '') : '') + '.' + ext;
  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function withButton(btn, job) {
    btn.disabled = true;
    try { await job(); } catch (e) { $('#share-busy').textContent = 'Sorry, it couldn\'t be made (' + e.message + ').'; } finally { btn.disabled = false; }
  }
  $('#share-download').addEventListener('click', e => withButton(e.currentTarget, async () => {
    const c = await finalCanvas();
    if (c) saveBlob(await canvasBlob(c), cardFileName('png'));
  }));
  // PDF: the picture on a page of exactly its size (A-paper for a poster). jsPDF is fetched the first time it's needed
  let pdfLoading = null;
  const loadPdf = () => (pdfLoading = pdfLoading || new Promise((ok, fail) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    sc.onload = () => (window.jspdf ? ok(window.jspdf.jsPDF) : fail(new Error('the PDF maker didn\'t load')));
    sc.onerror = () => { pdfLoading = null; fail(new Error('the PDF maker couldn\'t be fetched')); };
    document.head.appendChild(sc);
  }));
  $('#share-pdf').addEventListener('click', e => withButton(e.currentTarget, async () => {
    const [JsPDF, c] = await Promise.all([loadPdf(), finalCanvas()]);
    if (!c) return;
    const poster = shareEdit.format === 'poster', land = poster && shareEdit.orient === 'landscape', mm = poster ? PAPER[shareEdit.paper].mm : null;
    const size = poster ? (land ? [mm[1], mm[0]] : mm) : [c.width * 0.75, c.height * 0.75];
    const pdf = new JsPDF({ orientation: land ? 'landscape' : 'portrait', unit: poster ? 'mm' : 'pt', format: size });
    // (a high-quality JPEG: at 0.92 the small names showed faint smudges round their letters in print; 0.97 keeps them crisp)
    pdf.addImage(c.toDataURL('image/jpeg', 0.97), 'JPEG', 0, 0, size[0], size[1]);
    saveBlob(pdf.output('blob'), cardFileName('pdf'));
  }));
  $('#share-send').addEventListener('click', e => withButton(e.currentTarget, async () => {
    const c = await finalCanvas();
    if (!c) return;
    try { await navigator.share({ files: [new File([await canvasBlob(c)], cardFileName('png'), { type: 'image/png' })], title: shareEdit.title }); }
    catch (err) { /* closed the share sheet, or it couldn't share: the preview stays open */ }
  }));
  $('#share-close').addEventListener('click', () => $('#share-preview').close());
  $('#share-preview').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });   // a click outside the card
  $('#share-preview').addEventListener('close', () => {
    clearTimeout(shareTimer); shareDrawing++; shareEdit = null;
    if (shareCard) { URL.revokeObjectURL(shareCard.url); shareCard = null; }
    $('#share-img').removeAttribute('src');
    const btn = shareOpener && document.contains(shareOpener) ? shareOpener : $('#day-report [data-day-act="image"]');
    if (btn) btn.focus({ preventScroll: true });
  });

  /**
   * The outline behind a card's collage: the smallest area that holds the whole trip (its county, else its
   * state or province, else its country or countries), drawn pale so the birds stay clear, with the stops.
   */
  async function cardArea(r) {
    const countries = [...new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean))];
    const states = [...new Set(r.stops.map(s => s.state))];
    let polys = [];
    const regionPolys = async code => {
      const file = await regionFile(code.slice(0, 2)), hit = file && fileRegionFor(file, code);
      return hit ? hit[1].polys || [] : [];
    };
    const area = tripArea_(r.stops);
    if (area && area.county) {                         // the county, by its eBird code (matched by name)
      const c = ((exploreRegions && exploreRegions.counties[area.state]) || []).find(x => tidyName(x[1]) === tidyName(area.county));
      if (c) polys = await regionPolys(c[0]);
    }
    if (!polys.length && states.length === 1 && states[0].length > 2) polys = await regionPolys(states[0]);
    if (!polys.length) {
      const world = await loadWorld().catch(() => null);
      ((world && world.features) || []).forEach(f => { if (countries.includes(countryCode_(f.properties))) polys.push(...polysOf(f.geometry)); });
    }
    // Only the parts near the stops, so a country's far-off islands or territories don't shrink the rest
    const pts = r.stops.filter(s => s.lat !== null && s.lng !== null);
    if (pts.length && polys.length > 1) {
      const la = pts.map(s => s.lat), lo = pts.map(s => s.lng);
      const padY = Math.max(2, (Math.max(...la) - Math.min(...la)) * 0.6), padX = Math.max(2, (Math.max(...lo) - Math.min(...lo)) * 0.6);
      const box = [Math.min(...lo) - padX, Math.min(...la) - padY, Math.max(...lo) + padX, Math.max(...la) + padY];
      const near = polys.filter(p => { const a = areaOf_([p]); return a.maxX >= box[0] && a.minX <= box[2] && a.maxY >= box[1] && a.minY <= box[3]; });
      if (near.length) polys = near;
    }
    return { polys, pts };
  }
  async function drawCardArea(g, r, x, y, w, h, strong) {
    const { polys, pts } = await cardArea(r).catch(() => ({ polys: [], pts: [] }));
    if (!polys.length) return;
    const a = areaOf_(polys);
    const k = Math.cos(((a.minY + a.maxY) / 2) * Math.PI / 180);            // so the shape isn't stretched east to west
    const scale = Math.min((w * 0.92) / ((a.maxX - a.minX) * k || 1), (h * 0.92) / ((a.maxY - a.minY) || 1));
    const ox = x + (w - (a.maxX - a.minX) * k * scale) / 2, oy = y + (h - (a.maxY - a.minY) * scale) / 2;
    const P = (lat, lng) => [ox + (lng - a.minX) * k * scale, oy + (a.maxY - lat) * scale];
    g.save();
    // The area: a warm grey (from the page's ink), with a faint edge so the coast reads as a shape
    g.beginPath();
    polys.forEach(poly => poly.forEach(ring => ring.forEach(([lng, lat], i) => { const [px, py] = P(lat, lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); })));
    g.globalAlpha = strong ? 0.34 : 0.28;                  // a little stronger in print colours
    g.fillStyle = g.landColour || '#6f6a60';
    g.fill('evenodd');
    g.globalAlpha = strong ? 0.5 : 0.35;
    g.strokeStyle = g.landColour || '#6f6a60';
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    g.stroke();
    // The stops as map pins (the same teardrop as on the maps), tip on the spot. Stops closer together than a
    // pin's width share one pin (a little bigger for more), so a busy town is one clear pin, not a pile
    const SPACE = 16, groups = [];
    pts.forEach(s => {
      const [px, py] = P(s.lat, s.lng);
      const near = groups.find(c => Math.hypot(c.x - px, c.y - py) < SPACE);
      if (near) { near.n++; near.x += (px - near.x) / near.n; near.y += (py - near.y) / near.n; } else groups.push({ x: px, y: py, n: 1 });
    });
    const pin = new Path2D(PIN_PATH);
    g.globalAlpha = strong ? 0.72 : 0.6;
    g.fillStyle = g.pinColour || css('--rust');
    g.strokeStyle = '#fff';
    groups.forEach(c => {
      const pw = Math.min(26, 16 + 4 * Math.sqrt(c.n - 1)), k2 = pw / 24;
      g.save();
      g.translate(c.x - 12 * k2, c.y - 31.5 * k2);
      g.scale(k2, k2);
      g.lineWidth = 1.6 / k2;                              // the same white edge at any size
      g.fill(pin);
      g.stroke(pin);
      g.restore();
    });
    g.restore();
  }

  // ---------- The card: a phone version (1080 × 1350) or a poster (A-paper shaped), drawn on a canvas ----------
  // Paper sizes for the poster, and the width each is drawn at: 300 dpi for A4, a little less for A3 and A2 so the
  // picture stays inside what phones' browsers allow (about 16.7 million pixels)
  const PAPER = { A4: { mm: [210, 297], px: 2480 }, A3: { mm: [297, 420], px: 2894 }, A2: { mm: [420, 594], px: 3386 } };
  const paperPixels = (p, orient) => { const w = PAPER[p].px, h = Math.round(w * Math.SQRT2); return orient === 'landscape' ? [h, w] : [w, h]; };
  // Poster styles: the same layout, in four looks (colours, fonts, border). Field guide is the site's own.
  // colours override the page's CSS colours by name; land is the map's grey; disc is the paper behind each sticker.
  const POSTER_STYLES = {
    field: { name: 'Field guide', border: 'double' },
    modern: { name: 'Modern', border: 'single', upperTitle: true, titleWeight: 700, titleFont: 'sans', serif: "'Source Sans 3', system-ui, sans-serif", land: '#8f8f8b', disc: 'rgba(240, 240, 237, 0.75)',
      colours: { '--paper': '#ffffff', '--card': '#ffffff', '--ink': '#1d1d1b', '--ink-soft': '#5c5c58', '--rule': '#1d1d1b', '--green': '#1d1d1b', '--green-soft': '#1d1d1b', '--rust': '#c0392b', '--trail': '#c0392b' } },
    vintage: { name: 'Vintage plate', border: 'ornate', serif: "'Cormorant Garamond', Georgia, serif", font: 'Cormorant Garamond', land: '#8a6a42', disc: 'rgba(241, 230, 204, 0.6)',
      colours: { '--paper': '#e6d8b8', '--card': '#f1e6cc', '--ink': '#3b2a1a', '--ink-soft': '#6b5236', '--rule': '#8a6a42', '--green': '#4a2f17', '--green-soft': '#6b4a2a', '--rust': '#8b3a1e', '--trail': '#8b3a1e' } },
    forest: { name: 'Forest', border: 'double', dark: true, land: '#a9c2b2', disc: 'rgba(244, 238, 225, 0.94)',
      colours: { '--paper': '#0c2219', '--card': '#123026', '--ink': '#f1ead8', '--ink-soft': '#c9bfa6', '--rule': '#5b7a68', '--green': '#e9d9a6', '--green-soft': '#a9c2b2', '--rust': '#e0a37c', '--trail': '#e0a37c' } },
  };
  /** A style's own font, fetched from Google Fonts the first time it's used (the site's two fonts are always there). */
  const styleFonts = new Map();
  function loadStyleFont(style) {
    if (!style.font) return Promise.resolve();
    if (!styleFonts.has(style.font)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=' + style.font.replace(/ /g, '+') + ':ital,wght@0,500;0,600;0,700;1,500&display=swap';
      document.head.appendChild(link);
      styleFonts.set(style.font, new Promise(ok => { link.onload = ok; link.onerror = ok; })
        .then(() => Promise.all(['600 60px', 'italic 500 27px', '500 24px'].map(f => document.fonts.load(f + " '" + style.font + "'").catch(() => {})))));
    }
    return styleFonts.get(style.font);
  }

  // The options each format starts with (all of them can be changed in the preview)
  const CARD_DEFAULTS = {
    // names: true (every bird), false (none), or 'auto' (where they fit: the phone card as it always was)
    phone: { families: false, names: 'auto', circles: true, highlights: false, print: false, map: 'behind' },
    poster: { families: true, names: true, circles: true, highlights: true, print: true, map: 'inset' },
  };

  /** A trip's highlights in words, as on the page: [label, text] pairs. */
  function highlightItems(r) {
    const h = r.highlights, t = r.totals, out = [];
    if (h.best !== null) out.push(['Best stop', placeLabel_(tidyLoc(r.stops[h.best].loc)) + ' · ' + num(r.stops[h.best].species.length) + ' species']);
    if (h.firstLifer) out.push([t.lifers > 1 ? 'First lifer' : 'Lifer', checklist.species[h.firstLifer.i].common]);
    if (h.bestDay) out.push(['Best day', shortDay(h.bestDay.date) + ' · ' + num(h.bestDay.species) + ' species']);
    else if (h.start !== null) out.push(['In the field', hhmm(h.start) + ' to ' + hhmm(h.end)]);
    return out;
  }

  /** The card's border: the site's double rule, a single fine line, or a double rule with corner ornaments. */
  function drawFrame(g, W, H, M, kind, col) {
    const box = d => [M - d, M - d, W - 2 * (M - d), H - 2 * (M - d)];
    g.save();
    g.strokeStyle = col('--rule');
    if (kind === 'single') {
      g.lineWidth = 1.5; g.strokeRect(...box(28));
    } else {
      g.lineWidth = 2; g.strokeRect(...box(24)); g.strokeRect(...box(32));
      if (kind === 'ornate') {
        // A fine third line inside, and a small diamond in each corner between the rules
        g.lineWidth = 0.8; g.strokeRect(...box(18));
        g.fillStyle = col('--rule');
        [[M - 28, M - 28], [W - M + 28, M - 28], [M - 28, H - M + 28], [W - M + 28, H - M + 28]].forEach(([x, y]) => {
          g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.closePath(); g.fill();
          g.beginPath(); g.arc(x, y, 3.2, 0, 2 * Math.PI); g.fillStyle = col('--card'); g.fill(); g.fillStyle = col('--rule');
        });
      }
    }
    g.restore();
  }

  /** A small five-pointed gold star, edged in white so it shows on any background (a lifer, when there are no circles). */
  function drawStar(g, x, y, r) {
    g.save();
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r;
      g.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = '#c9a227'; g.fill();
    g.lineWidth = Math.max(1, r * 0.16); g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.stroke();
    g.restore();
  }

  /**
   * One bird on the card: its sticker in a paper disc (balanced and fitted, as on the page), gold-ringed if a lifer.
   * circles false: no disc and no ring, just the bird on the paper (its sticker has a see-through background),
   * a little bigger since it no longer has to fit inside a circle.
   */
  function drawSticker(g, im, lifer, cxm, cym, size, col, circles) {
    if (circles === false) {
      if (im) {
        const b = balanceOf(im), box = size * 0.96, f = containIn(im, box);
        g.drawImage(im, cxm - box / 2 + b.x / b.scale * box + f.x, cym - box / 2 + b.y / b.scale * box + f.y, f.w, f.h);
      }
      if (lifer) drawStar(g, cxm + size * 0.38, cym - size * 0.36, Math.max(6, size * 0.11));   // no ring to show it: a gold star
      return;
    }
    g.save();
    g.beginPath(); g.arc(cxm, cym, size / 2, 0, 2 * Math.PI);
    g.fillStyle = g.discColour || 'rgba(244, 238, 225, 0.5)'; g.fill();   // the paper colour, a little see-through: an outline behind shows
    g.clip();
    if (im) {
      // As on the page: a 64px square box in a 72px circle, the picture whole and in proportion inside it, then balanced
      const b = balanceOf(im), box = size * 64 / 72, inner = box * b.scale, f = containIn(im, inner);
      g.drawImage(im, cxm - inner / 2 + b.x * box + f.x, cym - inner / 2 + b.y * box + f.y, f.w, f.h);
    }
    g.restore();
    g.beginPath(); g.arc(cxm, cym, size / 2 - Math.max(1, size * 0.02), 0, 2 * Math.PI);
    g.lineWidth = lifer ? Math.max(3, size * 0.06) : Math.max(1, size * 0.012);
    g.strokeStyle = lifer ? '#c9a227' : col('--rule'); g.stroke();
  }

  /** The birds by family: in checklist order, or (the birds in the order seen) the families in the order you met them. */
  function familiesOf(birds, opts) {
    const fams = [];
    birds.forEach((x, k) => {
      const sp = checklist.species[x.i];
      let f = fams.find(q => q.family === sp.family);
      if (!f) { f = { family: sp.family, name: sp.familyEn || sp.family, first: x.i, met: k, items: [] }; fams.push(f); }
      f.first = Math.min(f.first, x.i);
      f.items.push(k);
    });
    return fams.sort((a, b) => (opts.order === 'seen' ? a.met - b.met : a.first - b.first));
  }

  // The smallest text on a poster: 6.5 pt on the chosen paper (the card is 1240 units wide, whatever the paper)
  const POSTER_MIN_PT = 6.5;
  const posterMinFont = paper => POSTER_MIN_PT / (PAPER[paper].mm[0] / 1240 * 72 / 25.4);
  /**
   * The poster's birds laid out (posterLayout_), with their names measured in the poster's font; and how they fit:
   * fit.fits, fit.more (left off), fit.better (the smallest bigger paper where every name fits, or null).
   */
  function posterBirds(g, birds, opts, space, sans, serif) {
    const measure = (font, text) => { g.font = font; const words = String(text).split(/\s+/); return { text, words: words.map(w => g.measureText(w).width), space: g.measureText(' ').width }; };
    const sciW = x => { g.font = 'italic 100px ' + serif; return g.measureText(checklist.species[x.i].sci).width; };
    const name = (x, k) => Object.assign(measure('100px ' + sans, checklist.species[x.i].common), { b: k }, opts.sci ? { sci: sciW(x) } : {});
    const groups = opts.families
      ? familiesOf(birds, opts).map(f => ({ label: measure('600 100px ' + sans, f.name.toUpperCase()), items: f.items.map(k => name(birds[k], k)) }))
      : [{ label: null, items: birds.map(name) }];
    const at = (paper, extra) => posterLayout_(Object.assign({ groups, names: opts.names !== false, sci: !!opts.sci, minFont: posterMinFont(paper) },
      space, { H: space.H + (extra || 0) }));
    const L = at(opts.paper), bigger = ['A4', 'A3', 'A2'].filter(p => PAPER[p].mm[0] >= PAPER[opts.paper].mm[0]);
    const better = L.fits ? null : bigger.slice(1).find(p => at(p).fits) || null;
    // None fits them all: would leaving off the star bird (its room going to the birds)?
    const noStar = L.fits || better || !space.spare ? null : bigger.find(p => at(p, space.spare).fits) || null;
    return Object.assign(L, { groups: groups.filter(gr => gr.items.length), fit: { fits: L.fits, more: L.more, shown: L.items.length, better, noStar, paper: opts.paper } });
  }

  /** The inset map (poster's corner, or the phone's if chosen): the area, the route in order, numbered pins. */
  /** A trip spread across the world (a year, or several continents): drawn as a world map, not one area. */
  function worldWide(r) {
    const pts = r.stops.filter(s => s.lat !== null && s.lng !== null);
    if (!pts.length) return false;
    const la = pts.map(s => s.lat), lo = pts.map(s => s.lng);
    return Math.max(...lo) - Math.min(...lo) > 40 || Math.max(...la) - Math.min(...la) > 30;
  }
  /** The world, the countries you birded in filled in, and a dot where each stop was. */
  async function drawWorldInset(g, r, x, y, w, h, col, sans) {
    const world = await loadCoarseWorld().catch(() => null);
    g.fillStyle = col('--ink-soft'); g.font = '600 15px ' + sans;
    if ('letterSpacing' in g) g.letterSpacing = '1.5px';
    g.fillText('WHERE IN THE WORLD', x + 14, y + 26);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    if (!world) return;
    const visited = new Set(r.stops.map(s => s.state.slice(0, 2)).filter(Boolean));
    const pad = 14, top = 40, S = -57, N = 80;           // (Antarctica left off: it would take a third of the height)
    const sc = Math.min((w - 2 * pad) / 360, (h - top - pad) / (N - S));
    const ox = x + (w - 360 * sc) / 2, oy = y + top + (h - top - pad - (N - S) * sc) / 2;
    const P = (lat, lng) => [ox + (lng + 180) * sc, oy + (N - Math.max(S, Math.min(N, lat))) * sc];
    const shape = polys => { g.beginPath(); polys.forEach(poly => poly.forEach(ring => ring.forEach(([lng, lat], i) => { const [px, py] = P(lat, lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); }))); };
    world.features.forEach(f => {
      const been = visited.has(countryCode_(f.properties));
      shape(polysOf(f.geometry));
      g.globalAlpha = been ? 0.85 : 0.2; g.fillStyle = been ? col('--rust') : g.landColour || '#6f6a60'; g.fill('evenodd');
      g.globalAlpha = 1;
    });
    // The stops: a small dot each (where many share a spot, one)
    const seen = new Set();
    r.stops.forEach(s => {
      if (s.lat === null || s.lng === null) return;
      const [px, py] = P(s.lat, s.lng), key = Math.round(px / 3) + ',' + Math.round(py / 3);
      if (seen.has(key)) return;
      seen.add(key);
      g.beginPath(); g.arc(px, py, 2.4, 0, 2 * Math.PI); g.fillStyle = col('--green'); g.fill();
      g.lineWidth = 0.8; g.strokeStyle = '#fff'; g.stroke();
    });
  }

  async function drawInsetMap(g, r, x, y, w, h, col, sans) {
    g.save();
    if (worldWide(r)) {
      g.fillStyle = col('--card'); g.fillRect(x, y, w, h);
      g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
      await drawWorldInset(g, r, x, y, w, h, col, sans);
      g.restore();
      return;
    }
    g.fillStyle = col('--card'); g.fillRect(x, y, w, h);
    g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
    g.fillStyle = col('--ink-soft'); g.font = '600 15px ' + sans;
    g.fillText('THE ROUTE', x + 14, y + 26);
    const { polys, pts } = await cardArea(r).catch(() => ({ polys: [], pts: [] }));
    if (polys.length) {
      const a = areaOf_(polys), pad = 22, top = 40;
      const k = Math.cos(((a.minY + a.maxY) / 2) * Math.PI / 180);
      const sc = Math.min((w - 2 * pad) / ((a.maxX - a.minX) * k || 1), (h - top - pad) / ((a.maxY - a.minY) || 1));
      const ox = x + (w - (a.maxX - a.minX) * k * sc) / 2, oy = y + top + (h - top - pad - (a.maxY - a.minY) * sc) / 2;
      const P = (lat, lng) => [ox + (lng - a.minX) * k * sc, oy + (a.maxY - lat) * sc];
      g.beginPath();
      polys.forEach(poly => poly.forEach(ring => ring.forEach(([lng, lat], i) => { const [px, py] = P(lat, lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); })));
      g.globalAlpha = 0.24; g.fillStyle = g.landColour || '#6f6a60'; g.fill('evenodd');
      g.globalAlpha = 0.75; g.strokeStyle = g.landColour || '#6f6a60'; g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke();
      g.globalAlpha = 1;
      // The route, stop to stop, then the pins (numbered while there are few enough to read)
      g.beginPath();
      pts.forEach((s, i) => { const [px, py] = P(s.lat, s.lng); if (i) g.lineTo(px, py); else g.moveTo(px, py); });
      g.setLineDash([5, 5]); g.strokeStyle = col('--trail'); g.lineWidth = 1.8; g.stroke(); g.setLineDash([]);
      const groups = [];
      pts.forEach(s => {
        const [px, py] = P(s.lat, s.lng), n = r.stops.indexOf(s) + 1;
        const near = groups.find(c => Math.hypot(c.x - px, c.y - py) < 14);
        if (near) near.n++; else groups.push({ x: px, y: py, n: 1, first: n });
      });
      const pin = new Path2D(PIN_PATH), numbered = groups.length <= 30;
      groups.forEach(c => {
        const pw = numbered ? 22 : 15, k2 = pw / 24;
        g.save(); g.translate(c.x - 12 * k2, c.y - 31.5 * k2); g.scale(k2, k2);
        g.fillStyle = col('--rust'); g.fill(pin); g.lineWidth = 1.6 / k2; g.strokeStyle = '#fff'; g.stroke(pin);
        if (numbered) { g.fillStyle = '#fff'; g.font = '700 ' + (String(c.first).length > 2 ? 7.5 : 9.5) + 'px ' + sans; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(c.first), 12, 13); }
        g.restore();
      });
    }
    g.restore();
  }

  /**
   * Draws the card for a trip on a canvas. opts: { r, title, story, onlyLifers, hidden, order, custom,
   * format: 'phone' | 'poster', paper, families, names, highlights, showStory, print, map: 'behind' | 'inset' | 'none', birdedBy }.
   * quality 'full' draws a poster at print size with the full-size stickers; otherwise a quick preview.
   * The numbers are always the trip's real totals; everything else is the visitor's to change.
   */
  async function drawCard(opts, quality) {
    const r = opts.r, poster = opts.format === 'poster', full = quality === 'full';
    await (document.fonts && document.fonts.ready);
    // Drawn in card units: the phone card is 1080 × 1350; the poster is A-paper shaped (1 : √2), 1240 units wide
    // (a landscape poster is the same paper turned: 1240 units on its short side, so text sizes match the portrait's)
    const land = poster && opts.orient === 'landscape', long = Math.round(1240 * Math.SQRT2);
    const W = poster ? (land ? long : 1240) : 1080, H = poster ? (land ? 1240 : long) : 1350, M = poster ? 76 : 56;
    const scale = poster ? (full ? PAPER[opts.paper].px / 1240 : 0.62) : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale); c.height = Math.round(H * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    // The style (posters only; the phone card is always the site's own look) and its font, if it has one
    const style = poster ? POSTER_STYLES[opts.style] || POSTER_STYLES.field : POSTER_STYLES.field;
    await loadStyleFont(style);
    // The italic serif (star bird's and scientific names) and the bold heading font, loaded before anything is measured:
    // measured with a stand-in font while they load, the layout's sums came out narrower than the drawing
    if (poster && document.fonts) await Promise.all(['italic 24px ' + (style.serif || css('--serif')), '600 24px ' + css('--sans'), '24px ' + css('--sans')]
      .map(f => document.fonts.load(f).catch(() => null)));
    // Print colours: a touch stronger, so pale rules and small grey text don't fade away on paper (not on a dark style)
    const PRINT = { '--ink-soft': '#4a443a', '--rule': '#a8987a' };
    const col = name => (style.colours && style.colours[name]) || (opts.print && !style.dark && PRINT[name]) || css(name);
    const serif = style.serif || css('--serif'), sans = css('--sans');
    const titleFont = style.titleFont === 'sans' ? sans : serif;
    g.landColour = style.land || '#6f6a60';                    // read by the map drawings
    g.pinColour = col('--rust');
    g.discColour = style.disc || 'rgba(244, 238, 225, 0.5)';  // read by drawSticker
    // A plate: the paper, a card, and the style's border
    g.fillStyle = col('--paper'); g.fillRect(0, 0, W, H);
    g.fillStyle = col('--card'); g.fillRect(M - 24, M - 24, W - 2 * (M - 24), H - 2 * (M - 24));
    drawFrame(g, W, H, M, style.border, col);
    const t = r.totals, single = r.from === r.to, title = opts.title;
    let y = M + 24;
    // The star bird (a poster's, if chosen): its sticker large beside the title, its name beneath; the title makes room
    const star = poster && opts.star !== null && opts.star !== undefined ? r.species.find(x => x.i === opts.star) : null, STAR = 210;
    let starFoot = 0;
    if (star) {
      const sp = checklist.species[star.i], st = stickerFor_(sp, stickers), cx = W - M - 8 - STAR / 2, cy = M + 4 + STAR / 2;
      const im = (st && (await loadImage(st.full, true) || await loadImage(st.thumb))) ||
        await loadImage('data:image/svg+xml,' + encodeURIComponent(birdIconSvg_(birdShape_(sp.family, sp.order), 96).replace(/currentColor/g, col('--green-soft'))));
      drawSticker(g, im, star.lifer, cx, cy, STAR, col, opts.circles);
      g.fillStyle = col('--ink'); g.font = 'italic 24px ' + serif; g.textAlign = 'center';
      const lines = wrapText(g, sp.common, STAR + 40, 2);
      lines.forEach((line, l) => g.fillText(line, cx, cy + STAR / 2 + 30 + l * 28));
      g.textAlign = 'start';
      starFoot = cy + STAR / 2 + 30 + (lines.length - 1) * 28;
    }
    // Just the dates ("19th March – 22nd April 2026"), smaller if long, cut short with "…" if it still won't fit
    g.fillStyle = col('--ink-soft');
    const whenText = ordinalRange(r.from, r.to), fitW = W - 2 * M - 16 - (star ? STAR + 56 : 0);
    let px = 26;
    do { g.font = px + 'px ' + sans; } while (g.measureText(whenText).width > fitW && --px > 19);
    g.fillText(g.measureText(whenText).width > fitW ? wrapText(g, whenText, fitW, 1)[0] : whenText, M + 8, y);
    g.fillStyle = col('--green'); g.font = (style.titleWeight || 600) + ' ' + (poster ? 60 : 50) + 'px ' + titleFont;
    wrapText(g, style.upperTitle ? title.toUpperCase() : title, fitW, 2).forEach(line => { y += poster ? 72 : 62; g.fillText(line, M + 8, y); });
    let starCost = 0;                                        // the height the star bird takes from the birds (for the fit note)
    if (star) { const before = y; y = Math.max(y, starFoot - 14); starCost = y - before; }   // the numbers start below its name
    // The numbers: a poster's in a band between fine rules (with its families too); the phone card's in boxes like "The count"
    y += 34;
    if (poster) {
      const fams = new Set(r.species.map(x => checklist.species[x.i].family)).size;
      const figs = [[num(t.species), 'Species'], [num(t.lifers), t.lifers === 1 ? 'Lifer' : 'Lifers'], [num(fams), fams === 1 ? 'Family' : 'Families'],
        [num(t.stops), t.stops === 1 ? 'Stop' : 'Stops'], [kmText(t.kmTravelled), 'Travelled']];
      const fw = (W - 2 * M - 16) / figs.length, bandH = 112;
      g.strokeStyle = col('--rule'); g.lineWidth = 1.5;
      [y, y + bandH].forEach(yy => { g.beginPath(); g.moveTo(M + 8, yy); g.lineTo(W - M - 8, yy); g.stroke(); });
      figs.forEach(([n, label], k) => {
        const x = M + 8 + k * fw;
        if (k) { g.lineWidth = 1; g.beginPath(); g.moveTo(x, y + 18); g.lineTo(x, y + bandH - 18); g.stroke(); }
        let np = 54;
        do { g.font = '600 ' + np + 'px ' + sans; } while (g.measureText(n).width > fw - 36 && --np > 26);
        g.fillStyle = col('--green'); g.textAlign = 'center'; g.fillText(n, x + fw / 2, y + 62);
        g.font = '600 15px ' + sans; g.fillStyle = col('--ink-soft');
        if ('letterSpacing' in g) g.letterSpacing = '2px';
        g.fillText(label.toUpperCase(), x + fw / 2, y + 92);
        if ('letterSpacing' in g) g.letterSpacing = '0px';
        g.textAlign = 'start';
      });
      y += bandH + 30;
    }
    if (!poster) {
    const stats = [[num(t.species), 'Species'], [num(t.lifers), t.lifers === 1 ? 'Lifer' : 'Lifers'], [num(t.stops), t.stops === 1 ? 'Stop' : 'Stops'],
      [kmText(t.kmTravelled), 'Distance travelled']];
    const bw = (W - 2 * M - 16) / 4;
    stats.forEach(([n, label], k) => {
      const x = M + 8 + k * bw;
      g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.strokeRect(x, y, bw - 12, 124);
      let np = 52;                                         // the number, smaller if it's too wide too ("56,561 km" for a year)
      do { g.font = '600 ' + np + 'px ' + sans; } while (g.measureText(n).width > bw - 12 - 30 && --np > 26);
      g.fillStyle = col('--green'); g.fillText(n, x + 18, y + 64);
      let lp = 28;                                         // the label, smaller if it's too wide for its box ("Distance travelled")
      do { g.font = lp + 'px ' + serif; } while (g.measureText(label).width > bw - 12 - 30 && --lp > 16);
      g.fillStyle = col('--ink'); g.fillText(label, x + 18, y + 104);
    });
    y += 156;
    }
    // What goes along the bottom: the write-up, the highlights, "Birded by"
    const story = opts.showStory ? String(opts.story || '').trim() : '';
    g.font = 'italic 27px ' + serif;
    const storyLines = story ? wrapText(g, story, W - 2 * M - 16, 5) : [];
    const hl = opts.highlights ? highlightItems(r) : [], hlH = hl.length ? 104 : 0;
    const by = String(opts.birdedBy || '').trim(), byH = by || poster ? 40 : 0;     // (a poster always has its foot line: the credits)
    // What the sticker wall is showing (every bird, or just the lifers), less any the visitor took off
    const onlyLifers = opts.onlyLifers;
    const birds = orderedBirds(opts).filter(x => !opts.hidden.has(x.i)), n = birds.length;
    const areaX = M + 8, areaW = W - 2 * M - 16;
    // (a poster keeps a line clear under its birds for the note on what marks a lifer, so a full page never runs into it)
    const areaH = H - M - 40 - y - (storyLines.length ? storyLines.length * 38 + 30 : 0) - hlH - byH - (poster && t.lifers ? 30 : 0);
    // The map: behind the birds (pale), or as an inset in a column of its own
    let birdsW = areaW, insetBottom = 0;                       // birds beside the inset map are narrower; below it, full width
    if (opts.map === 'inset') {
      // (a trip across the world gets a world map, wide and short, so the birds have more room)
      const iw = poster ? 340 : 280, ih = Math.min(Math.round(iw * (worldWide(r) ? 0.62 : 1.2)), areaH);
      birdsW = areaW - iw - 24;
      insetBottom = ih + 16;
      await drawInsetMap(g, r, areaX + birdsW + 24, y, iw, ih, col, sans);
    } else if (opts.map === 'behind') {
      await drawCardArea(g, r, areaX, y, birdsW, areaH, opts.print);
    }
    // Each bird's sticker (the full-size picture for a print-size poster), or its family's silhouette if it has none
    const silhouette = sp => 'data:image/svg+xml,' + encodeURIComponent(birdIconSvg_(birdShape_(sp.family, sp.order), 96).replace(/currentColor/g, col('--green-soft')));
    const imgs = await Promise.all(birds.map(x => {
      const sp = checklist.species[x.i], st = stickerFor_(sp, stickers);
      const first = !st ? Promise.resolve(null) : poster && full ? loadImage(st.full, true).then(im => im || loadImage(st.thumb)) : loadImage(st.thumb);
      return first.then(im => im || loadImage(silhouette(sp)));
    }));
    const minNamed = poster ? 56 : 96;                       // big enough for a name to be read
    // Names: every bird (the stickers shrink to make room), none, or (the phone card's default) where they fit
    const showNames = s => opts.names === true || (opts.names === 'auto' && s >= minNamed);
    const nameFont = s => (poster ? Math.max(12, Math.min(17, s * 0.16)) : s >= 96 ? 16 : Math.max(11, s * 0.17));
    // The phone card's names at full size are as they always were (16px, 46 below); smaller ones scale with the sticker
    const nameSpec = s => (!poster && s >= 96 ? { f: 16, row: 46, off: 20, lh: 19 }
      : { f: nameFont(s), row: nameFont(s) * 2.4 + 8, off: nameFont(s) + 4, lh: nameFont(s) * 1.2 });
    let usedH, mark = opts.circles === false ? 'star' : 'ring';
    if (poster) {
      // The poster: a layout where every name fits whole (posterLayout_, tested): big stickers named beneath, small
      // ones named beside, or a checklist of names, whichever is largest; never cut short, never off the page
      const L = posterBirds(g, birds, opts, { W: areaW, H: areaH, inset: opts.map === 'inset' ? { w: areaW - birdsW, h: insetBottom } : null, spare: starCost }, sans, serif);
      c.fit = L.fit;
      L.heads.forEach(h => {
        g.fillStyle = col('--ink-soft'); g.font = '600 ' + h.f + 'px ' + sans;
        wrapText(g, L.groups[h.gi].label.text, h.w, h.lines).forEach((line, l) => g.fillText(line, areaX + h.x, y + h.base[l]));
        g.strokeStyle = col('--rule'); g.lineWidth = 1; g.beginPath(); g.moveTo(areaX + h.x, y + h.rule); g.lineTo(areaX + h.x + h.w, y + h.rule); g.stroke();
      });
      L.items.forEach(it => {
        const k = L.groups[it.gi].items[it.k].b, bird = birds[k];
        if (it.sticker) drawSticker(g, imgs[k], bird.lifer, areaX + it.sticker.cx, y + it.sticker.cy, it.sticker.s, col, opts.circles);
        if (it.dot && bird.lifer) { g.fillStyle = '#c9a227'; g.beginPath(); g.arc(areaX + it.dot.cx, y + it.dot.cy, it.dot.r, 0, 2 * Math.PI); g.fill(); }
        if (it.text) {
          const t = it.text;
          g.fillStyle = col('--ink'); g.font = t.f + 'px ' + sans; g.textAlign = t.align;
          const sp = checklist.species[bird.i], lines = wrapText(g, sp.common, t.w, t.lines);
          lines.forEach((line, l) => g.fillText(line, areaX + t.x, y + t.y + l * t.lh));
          if (t.sci) {                                       // its scientific name: beneath it, or after it on the line
            const after = t.align === 'center' ? 0 : g.measureText(sp.common + '  ').width;
            g.fillStyle = col('--ink-soft'); g.font = 'italic ' + t.f + 'px ' + serif;
            g.fillText(sp.sci, areaX + t.x + after, y + t.y + (t.align === 'center' ? lines.length * t.lh : 0));
          }
          g.textAlign = 'start';
        }
      });
      if (L.more && L.moreAt) {
        g.fillStyle = col('--ink-soft'); g.font = 'italic ' + L.moreAt.f + 'px ' + serif;
        g.fillText('…and ' + num(L.more) + ' more', areaX + L.moreAt.x, y + L.moreAt.y);
      }
      if (L.mode === 'list') mark = 'dot';
      usedH = L.height;
    } else if (opts.families) {
      // A field-guide plate: each family under its own heading, its birds in a row (or rows) beneath
      const fams = familiesOf(birds, opts);
      // The families flow like words in a line: each a block (its heading over its birds), small ones side by
      // side, a big one taking whole rows, so 35 families don't need 35 lines of headings
      const headH = 24, headFont = '600 13px ' + sans;
      g.font = headFont;
      fams.forEach(f => { f.label = f.name.toUpperCase(); f.labelW = g.measureText(f.label).width; });
      const layout = s => {
        const wn = showNames(s), gap = Math.max(4, s * 0.12), cell = s + gap, rowH = s + (wn ? nameFont(s) * 2.4 + 8 : gap);
        const blockGap = Math.max(14, cell * 0.45), lineGap = Math.max(6, s * 0.1);
        const placed = [];
        let x = 0, lineY = 0, lineH = 0;
        const widthAt = yy => (yy < insetBottom ? birdsW : areaW);       // the line's width: beside the inset map, or below it
        fams.forEach(f => {
          let lineW = widthAt(lineY), perRow = Math.max(1, Math.floor((lineW + gap) / cell));
          const k = f.items.length;
          let rows = Math.ceil(k / perRow);
          let w = Math.min(lineW, Math.max(Math.min(k, perRow) * cell - gap, Math.min(f.labelW, lineW)));
          if (x > 0 && x + w > lineW) {
            lineY += lineH + lineGap; x = 0; lineH = 0;
            lineW = widthAt(lineY); perRow = Math.max(1, Math.floor((lineW + gap) / cell)); rows = Math.ceil(k / perRow);
            w = Math.min(lineW, Math.max(Math.min(k, perRow) * cell - gap, Math.min(f.labelW, lineW)));
          }
          const h = headH + rows * rowH;
          placed.push({ f, x, y: lineY, w, perRow });
          x += w + blockGap;
          lineH = Math.max(lineH, h);
          if (rows > 1) { lineY += lineH + lineGap; x = 0; lineH = 0; }          // a big family: the next starts a new line
        });
        return { wn, gap, cell, rowH, placed, height: lineY + lineH };
      };
      let L = null;
      for (let s = poster ? 150 : 130; s >= 8; s -= 2) { L = layout(s); L.size = s; if (L.height <= areaH) break; }
      const size = L.size, named = L.wn;
      L.placed.forEach(({ f, x, y: by, w, perRow }) => {
        const bx = areaX + x, top = y + by;
        g.fillStyle = col('--ink-soft'); g.font = headFont;
        g.fillText(wrapText(g, f.label, w, 1)[0], bx, top + 15);
        g.strokeStyle = col('--rule'); g.lineWidth = 1; g.beginPath(); g.moveTo(bx, top + 20.5); g.lineTo(bx + w, top + 20.5); g.stroke();
        f.items.forEach((k, j) => {
          const bird = birds[k], sx = bx + (j % perRow) * L.cell, sy = top + headH + Math.floor(j / perRow) * L.rowH;
          drawSticker(g, imgs[k], bird.lifer, sx + size / 2, sy + size / 2, size, col, opts.circles);
          if (named) {
            const nf = nameFont(size);
            g.fillStyle = col('--ink'); g.font = nf + 'px ' + sans; g.textAlign = 'center';
            wrapText(g, checklist.species[bird.i].common, L.cell - 4, 2).forEach((line, l) => g.fillText(line, sx + size / 2, sy + size + nf + 4 + l * nf * 1.2));
            g.textAlign = 'start';
          }
        });
      });
      const yy = y + L.height;
      usedH = yy - y;
    } else {
      // A collage: as big as the space allows, centred, with names when they're big enough to read
      let size = 8, cols = 1, named = false;
      for (let s = poster ? 190 : 170; s >= 8; s -= 2) {
        const wn = showNames(s), gapX = Math.max(4, s * 0.12), rowH = s + (wn ? nameSpec(s).row : Math.max(4, s * 0.12));
        const cc = Math.max(1, Math.floor((birdsW + gapX) / (s + gapX))), rows = Math.ceil(n / cc);
        if (rows * rowH <= areaH) { size = s; cols = cc; named = wn; break; }
      }
      const gapX = Math.max(4, size * 0.12), rowH = size + (named ? nameSpec(size).row : Math.max(4, size * 0.12));
      const used = Math.min(cols, n) * (size + gapX) - gapX, left = areaX + (birdsW - used) / 2;   // centred across its space
      birds.forEach((x, k) => {
        const sx = left + (k % cols) * (size + gapX), sy = y + Math.floor(k / cols) * rowH;
        drawSticker(g, imgs[k], x.lifer, sx + size / 2, sy + size / 2, size, col, opts.circles);
        if (named) {
          const ns = nameSpec(size);
          g.fillStyle = col('--ink'); g.font = ns.f + 'px ' + sans; g.textAlign = 'center';
          wrapText(g, checklist.species[x.i].common, size + gapX - 6, 2).forEach((line, l) => g.fillText(line, sx + size / 2, sy + size + ns.off + l * ns.lh));
          g.textAlign = 'start';
        }
      });
      usedH = Math.ceil(n / cols) * rowH;
    }
    y += usedH + 8;
    if (t.lifers) {                                          // what marks a lifer: a gold ring, or (no circles) a gold star
      g.fillStyle = col('--ink-soft'); g.font = 'italic 22px ' + serif;
      const note = onlyLifers ? (opts.hidden.size ? 'Lifers' : t.lifers === 1 ? 'The lifer' : 'All ' + num(t.lifers) + ' lifers') + (single ? ' of the day' : ' of the trip')
        : t.lifers === 1 ? 'The lifer has a gold ' + mark : 'Lifers have a gold ' + mark;
      g.fillText(note, W - M - 8 - g.measureText(note).width, Math.min(y + 14, H - M - 40 - hlH - byH));
    }
    // The write-up, if there is one
    if (storyLines.length) {
      y += 18;
      g.fillStyle = col('--ink'); g.font = 'italic 27px ' + serif;
      storyLines.forEach(line => { y += 38; g.fillText(line, M + 8, y); });
    }
    // The highlights: a band along the bottom
    if (hl.length) {
      const hy = H - M - 24 - byH - hlH + 12, cw = areaW / hl.length;
      g.strokeStyle = col('--rule'); g.lineWidth = 1.5; g.beginPath(); g.moveTo(areaX, hy); g.lineTo(areaX + areaW, hy); g.stroke();
      hl.forEach(([label, text], k) => {
        const hx = areaX + k * cw;
        g.fillStyle = col('--ink-soft'); g.font = '600 15px ' + sans; g.fillText(label.toUpperCase(), hx, hy + 30);
        g.fillStyle = col('--ink'); g.font = '24px ' + serif;
        wrapText(g, text, cw - 20, 2).forEach((line, l) => g.fillText(line, hx, hy + 62 + l * 28));
      });
    }
    // A poster's credits, at the foot on the left: what made it, and whose names and records
    if (poster) {
      g.fillStyle = col('--ink-soft'); g.font = '15px ' + sans;
      if ('letterSpacing' in g) g.letterSpacing = '0.6px';
      g.fillText('MADE WITH LIFE LIST  ·  NAMES: AVILIST  ·  RECORDS: EBIRD', M + 8, H - M - 6);
      if ('letterSpacing' in g) g.letterSpacing = '0px';
    }
    // "Birded by …", at the foot
    if (by) {
      g.fillStyle = col('--ink-soft'); g.font = 'italic 22px ' + serif;
      const line = 'Birded by ' + by;
      g.fillText(line, W - M - 8 - g.measureText(line).width, H - M - 4);
    }
    return c;
  }
  const canvasBlob = (c, type, q) => new Promise(ok => c.toBlob(ok, type || 'image/png', q));

  // ---------- Share trip: the card in a preview, with its title and birds to change before saving it ----------
  let shareEdit = null;                      // { r, title, onlyLifers, hidden: Set of species numbers left off }
  let shareOpener = null;                      // which Share button opened the preview, to go back to it
  async function saveDayImage(btn) {
    const r = dayData;
    if (!r || !r.stops.length) return;
    shareOpener = btn;
    btn.disabled = true;
    try {
      const story = dayStory && dayStory.key === r.from + '|' + r.to ? dayStory.text : '';
      let name = '';
      try { name = localStorage.getItem('lifelist.birdedBy') || ''; } catch (e) { /* not remembered */ }
      shareEdit = Object.assign({ r, title: $('#day-report .day-title').textContent, onlyLifers: wallMode === 'lifers' && r.totals.lifers > 0, hidden: new Set(),
        order: 'family', custom: null, story, format: 'phone', paper: 'A3', style: 'field', showStory: !!story, birdedOn: false, name, birdedBy: '',
        // A poster's star bird starts as the trip's first lifer (or its first bird); its paper, A3 unless the names need more
        star: r.highlights.firstLifer ? r.highlights.firstLifer.i : r.species.length ? r.species[0].i : null, orient: 'portrait', sci: false, paperSet: false, paperAuto: false }, CARD_DEFAULTS.phone);
      const blob = await canvasBlob(await drawCard(shareEdit, 'preview'));
      showSharePreview(blob, 'day-out-' + r.from + (r.to !== r.from ? '-to-' + r.to : '') + '.png', shareEdit.title,
        r.totals.days > 1 || r.from !== r.to ? 'Your trip card' : 'Your day card');
      fillShareEditor();
    } catch (e) {
      $('#day-report .day-story-box').insertAdjacentHTML('beforeend', '<p class="ai-note">Sorry, the picture couldn\'t be made (' + esc(e.message) + ').</p>');
    } finally {
      btn.disabled = false;
    }
  }

  /**
   * The birds the card can show, in the order chosen: by family (checklist order), lifers first, A–Z, or the
   * visitor's own (dragged in the picker). The ones left off are still in the list, so they can go back in place.
   */
  function orderedBirds(e) {
    const all = e.r.species.filter(x => !e.onlyLifers || x.lifer), name = x => checklist.species[x.i].common;
    if (e.order === 'custom' && e.custom) {
      const at = new Map(e.custom.map((i, k) => [i, k]));
      return all.slice().sort((a, b) => (at.has(a.i) ? at.get(a.i) : 1e9) - (at.has(b.i) ? at.get(b.i) : 1e9) || a.i - b.i);
    }
    if (e.order === 'seen') return seenOrder_(all);           // stop by stop, as you went
    if (e.order === 'az') return all.slice().sort((a, b) => name(a).localeCompare(name(b)));
    if (e.order === 'lifers') return all.slice().sort((a, b) => (b.lifer - a.lifer) || a.i - b.i);
    return all.slice().sort((a, b) => a.i - b.i);
  }

  /** Says when a poster can't name every bird at a size that can be read, and what would: bigger paper, fewer birds. */
  function showFit(fit) {
    const box = $('#share-fit-note');
    box.classList.toggle('share-fit-ok', !!(fit && fit.fits));
    if (fit && fit.fits && shareEdit && shareEdit.format === 'poster' && shareEdit.paperAuto) {
      box.textContent = 'Paper set to ' + shareEdit.paper + ', so every bird is named in full (you can still choose another).';
      box.hidden = false; return;
    }
    if (!fit || fit.fits || !shareEdit || shareEdit.format !== 'poster') { box.hidden = true; return; }
    box.textContent = 'Too many birds to name in full on ' + fit.paper + ': ' + num(fit.shown) + ' are listed, then "…and ' + num(fit.more) + ' more". ' +
      (fit.better ? 'On ' + fit.better + ' every name fits; or show only the lifers.'
        : fit.noStar ? 'Without the star bird (Words), every name fits' + (fit.noStar !== fit.paper ? ' on ' + fit.noStar : '') + '; or show only the lifers.'
        : 'Show only the lifers, or turn the names off, to fit them all.');
    box.hidden = false;
  }

  /** The format switch, paper size and option boxes, as shareEdit has them. */
  function showCardOptions() {
    const e = shareEdit, sw = $('#share-preview .share-format');
    sw.dataset.mode = e.format;
    sw.querySelectorAll('button').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.format === e.format)); b.tabIndex = b.dataset.format === e.format ? 0 : -1; });
    $('#share-paper-box').hidden = $('#share-style-box').hidden = $('#share-orient-box').hidden = e.format !== 'poster';
    document.querySelectorAll('#share-preview .poster-only').forEach(el => { el.hidden = e.format !== 'poster'; });
    $('#share-paper').value = e.paper;
    $('#share-orient').value = e.orient || 'portrait';
    $('#share-style').value = e.style;
    const [pw, ph] = paperPixels(e.paper, e.orient);
    $('#share-format-note').textContent = e.format === 'poster'
      ? 'For printing: ' + num(pw) + ' × ' + num(ph) + ' px, drawn with the full-size stickers when you download.'
      : 'For phones and social media: 1,080 × 1,350 px.';
    document.querySelectorAll('#share-preview [data-opt]').forEach(b => {
      b.checked = e[b.dataset.opt] === true;
      b.indeterminate = e[b.dataset.opt] === 'auto';      // names "where they fit": half-ticked
      b.title = b.indeterminate ? 'Where they fit (click for every bird)' : '';
    });
    $('#share-map').value = e.map;
    $('#share-birdedby').value = e.name;
    $('#share-birdedby').disabled = !e.birdedOn;
    $('#share-pdf').textContent = 'Download PDF';
  }
  const syncBirdedBy = () => { shareEdit.birdedBy = shareEdit.birdedOn ? shareEdit.name : ''; };

  /** The editor beside the preview: the title, and every bird on the card as a sticker to leave off or put back. */
  function fillShareEditor() {
    const e = shareEdit;
    showCardOptions();
    $('#share-title-input').value = e.title;
    const pick = e.r.species.slice().sort((a, b) => (b.lifer - a.lifer) || checklist.species[a.i].common.localeCompare(checklist.species[b.i].common));
    $('#share-star').innerHTML = '<option value="">None</option>' + pick.map(x => '<option value="' + x.i + '"' + (x.i === e.star ? ' selected' : '') + '>' +
      esc(checklist.species[x.i].common) + (x.lifer ? ' (lifer)' : '') + '</option>').join('');
    $('#share-story').value = e.story;
    $('#share-story-note').textContent = '';
    const birds = orderedBirds(e);
    $('#share-order').value = e.order;
    // "Lifers first" only means something when the card has lifers and other birds
    $('#share-order option[value="lifers"]').hidden = e.onlyLifers || !e.r.species.some(x => x.lifer) || e.r.species.every(x => x.lifer);
    makeSortable();
    $('#share-birds-list').innerHTML = birds.map(x => {
      const sp = checklist.species[x.i];
      return '<button type="button" class="share-bird' + (x.lifer ? ' lifer' : '') + '" data-i="' + x.i + '" aria-pressed="true" title="' + esc(sp.common) + '">' +
        birdIcon(sp.sci, sp.family, sp.order, 40) + '<span>' + esc(sp.common) + '</span></button>';
    }).join('');
    showShareCount();
  }
  function showShareCount() {
    const all = $('#share-birds-list').children.length, shown = all - shareEdit.hidden.size;
    $('#share-count').textContent = shown === all ? 'all ' + num(all) : num(shown) + ' of ' + num(all);
    $('#share-all').hidden = !shareEdit.hidden.size;
  }
  // Redraw the card a moment after a change (typing a title, or clicking several birds in a row)
  let shareTimer = 0, shareDrawing = 0;
  function redrawShare() {
    clearTimeout(shareTimer);
    shareTimer = setTimeout(async () => {
      if (!shareEdit) return;
      const run = ++shareDrawing;
      $('#share-img').classList.add('updating');
      try {
        const card = await drawCard(shareEdit, 'preview'), blob = await canvasBlob(card);
        if (run !== shareDrawing || !shareEdit) return;          // a newer change is already being drawn
        // Too many names for this paper, and a bigger one fits them all: that paper, unless one was chosen by hand
        if (card.fit && !card.fit.fits && card.fit.better && !shareEdit.paperSet) {
          Object.assign(shareEdit, { paper: card.fit.better, paperAuto: true });
          showCardOptions(); redrawShare(); return;
        }
        showFit(card.fit);
        const keep = shareCard ? shareCard.name : 'day-out.png';
        if (shareCard) URL.revokeObjectURL(shareCard.url);
        shareCard = { blob, name: keep, title: shareEdit.title, url: URL.createObjectURL(blob) };
        $('#share-img').src = shareCard.url;
        $('#share-img').alt = 'The card: ' + shareEdit.title;
      } finally {
        if (run === shareDrawing) $('#share-img').classList.remove('updating');
      }
    }, 350);
  }
  $('#share-title-input').addEventListener('input', e => {
    if (!shareEdit) return;
    shareEdit.title = e.target.value.trim() || $('#day-report .day-title').textContent;   // empty: back to the usual title
    redrawShare();
  });
  $('#share-birds-list').addEventListener('click', e => {
    const b = e.target.closest('.share-bird');
    if (!b || !shareEdit) return;
    if (b.dataset.dragged) { delete b.dataset.dragged; return; }   // the end of a drag, not a click
    const i = Number(b.dataset.i), off = !shareEdit.hidden.has(i);
    if (off) shareEdit.hidden.add(i); else shareEdit.hidden.delete(i);
    b.setAttribute('aria-pressed', String(!off));
    showShareCount();
    redrawShare();
  });
  // Format: Phone or Poster, each with its own sensible defaults (which can then be changed)
  function setCardFormat(format) {
    if (!shareEdit || shareEdit.format === format) return;
    Object.assign(shareEdit, { format }, CARD_DEFAULTS[format]);
    syncBirdedBy();
    showCardOptions();
    redrawShare();
  }
  $('#share-preview .share-format').addEventListener('click', e => { const b = e.target.closest('[data-format]'); if (b) setCardFormat(b.dataset.format); });
  $('#share-preview .share-format').addEventListener('keydown', e => {
    if (!shareEdit || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setCardFormat(shareEdit.format === 'phone' ? 'poster' : 'phone');
    $('#share-preview .share-format [data-format="' + shareEdit.format + '"]').focus();
  });
  // A bigger paper is a bigger download, and can fit more names (the smallest text allowed is smaller on it): drawn again
  $('#share-paper').addEventListener('change', e => { if (!shareEdit) return; Object.assign(shareEdit, { paper: e.target.value, paperSet: true, paperAuto: false }); showCardOptions(); redrawShare(); });
  $('#share-orient').addEventListener('change', e => { if (!shareEdit) return; shareEdit.orient = e.target.value; showCardOptions(); redrawShare(); });
  // The star bird: any bird on the trip (lifers first), or none
  $('#share-star').addEventListener('change', e => { if (!shareEdit) return; shareEdit.star = e.target.value === '' ? null : Number(e.target.value); redrawShare(); });
  document.querySelectorAll('#share-preview [data-opt]').forEach(box => box.addEventListener('change', () => {
    if (!shareEdit) return;
    shareEdit[box.dataset.opt] = box.checked;
    $('#share-birdedby').disabled = !shareEdit.birdedOn;
    if (box.dataset.opt === 'birdedOn' && box.checked && !shareEdit.name) $('#share-birdedby').focus();
    syncBirdedBy();
    redrawShare();
  }));
  $('#share-map').addEventListener('change', e => { if (!shareEdit) return; shareEdit.map = e.target.value; redrawShare(); });
  $('#share-style').addEventListener('change', e => { if (!shareEdit) return; shareEdit.style = e.target.value; redrawShare(); });
  $('#share-birdedby').addEventListener('input', e => {
    if (!shareEdit) return;
    shareEdit.name = e.target.value.trim();
    try { localStorage.setItem('lifelist.birdedBy', shareEdit.name); } catch (err) { /* not remembered */ }   // kept in this browser only
    syncBirdedBy();
    redrawShare();
  });

  // The write-up: the visitor's own words, or the AI's (then theirs to change)
  $('#share-story').addEventListener('input', e => {
    if (!shareEdit) return;
    shareEdit.story = e.target.value;
    redrawShare();
  });
  $('#share-story-ai').addEventListener('click', async () => {
    if (!shareEdit) return;
    const edit = shareEdit, btn = $('#share-story-ai'), note = $('#share-story-note');
    btn.disabled = true;
    note.textContent = 'Writing it up…';
    try {
      const text = await aiStory(edit.r);
      if (shareEdit !== edit) return;                  // the preview was closed meanwhile
      edit.story = text;
      $('#share-story').value = text;
      const pageBox = $('#day-report .day-story-box');                   // the page shows it too
      if (pageBox && dayData === edit.r) pageBox.innerHTML = dayStory.html;
      note.textContent = 'Written by an AI model from this trip\'s totals, places and lifers, and checked against them. Change it as you like.';
      redrawShare();
    } catch (err) {
      if (shareEdit === edit) note.textContent = 'Sorry, it couldn\'t be written just now (' + err.message + ').';
    } finally {
      btn.disabled = false;
    }
  });

  $('#share-order').addEventListener('change', e => {
    if (!shareEdit) return;
    // Custom starts from the order on screen, so switching to it changes nothing until a bird is dragged
    if (e.target.value === 'custom' && !shareEdit.custom) shareEdit.custom = orderedBirds(shareEdit).map(x => x.i);
    shareEdit.order = e.target.value;
    fillShareEditor();
    redrawShare();
  });

  // Your own order: drag a bird to a new place in the picker, in any order (the menu then says "Your own order").
  // SortableJS does the dragging: a copy follows the pointer and the others slide aside, with a mouse, a
  // trackpad or a finger (on a touchscreen after a short hold, so the list can still be scrolled).
  let shareSort = null;
  function makeSortable() {
    if (shareSort || !window.Sortable) return;
    shareSort = Sortable.create($('#share-birds-list'), {
      animation: 160, forceFallback: true, fallbackTolerance: 4, delay: 180, delayOnTouchOnly: true,
      ghostClass: 'share-ghost', chosenClass: 'share-chosen', dragClass: 'share-drag',
      onEnd: ev => {
        if (!shareEdit || ev.oldIndex === ev.newIndex) return;
        shareEdit.custom = [...$('#share-birds-list').children].map(b => Number(b.dataset.i));
        shareEdit.order = 'custom';
        $('#share-order').value = 'custom';
        // A drag isn't a click: don't let it leave the bird off
        ev.item.dataset.dragged = '1';
        setTimeout(() => { delete ev.item.dataset.dragged; }, 0);
        redrawShare();
      },
    });
  }

  $('#share-all').addEventListener('click', () => {
    if (!shareEdit) return;
    shareEdit.hidden.clear();
    document.querySelectorAll('#share-birds-list .share-bird').forEach(b => b.setAttribute('aria-pressed', 'true'));
    showShareCount();
    redrawShare();
  });


  // ---------- The editor's tabs: Layout · Words · Birds ----------
  // One set of choices at a time, so the editor fits beside the card without scrolling. Arrow keys
  // move between the tabs, as tabs do; the tab last used stays open for the next card.
  const shareTabs = [...document.querySelectorAll('.share-tabs [role="tab"]')];
  function showShareTab(tab, focus) {
    shareTabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $('#' + t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
  }
  shareTabs.forEach(t => t.addEventListener('click', () => showShareTab(t)));
  $('.share-tabs').addEventListener('keydown', e => {
    const at = shareTabs.indexOf(document.activeElement);
    if (at < 0) return;
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? shareTabs.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    showShareTab(shareTabs[(to + shareTabs.length) % shareTabs.length], true);
  });
