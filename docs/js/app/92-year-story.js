  // ===== Part: Your year in birds, as a story: a card at a time, full screen on a phone. (docs/js/app/92-year-story.js) =====
  // The cards and what's on them are chosen by yearStory_ (dashboard-data.js, tested); this draws them. A tap on the
  // right of a card (or a swipe left, the → key) goes on; the left, back; Escape or × closes. Opened from Home in
  // December and January, and from Through the years' Year in birds for any year.
  //
  // It plays by itself (REDESIGN.md, block 4): each card's bar fills over 6 seconds, then the next card comes. The bar's
  // own CSS animation is the clock: when it ends, the story moves on, so what you see and when it moves can't drift
  // apart, and pausing is just pausing the animation. Holding a card pauses it; so does the pause button (a hold can't
  // be done from a keyboard), and the page being hidden. Asked for less motion, it starts paused.

  let story = null;                           // { year, cards, at }
  // Why it isn't playing: the pause button (or less motion), a finger held down, the page hidden, a picture being made
  const held = { button: false, hold: false, hidden: false, busy: false, menu: false };
  const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Plays or pauses the current card's bar (and so the story), from what's holding it, and shows it on the button. */
  function setPlaying() {
    const box = $('#year-story'), paused = Object.values(held).some(Boolean);
    box.classList.toggle('ys-paused', paused);
    const b = box.querySelector('.ys-pause');
    b.setAttribute('aria-pressed', String(held.button));
    b.setAttribute('aria-label', held.button ? 'Play the story' : 'Pause the story');
  }
  const YS_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  /** The year whose story Home offers: this year in December, last year in January (or none the rest of the year). */
  function storyYearNow() {
    const now = new Date(), m = now.getMonth();
    return m === 11 ? now.getFullYear() : m === 0 ? now.getFullYear() - 1 : null;
  }

  /** Each friend's lifers in a year, from their shared lists as fetched this visit (none if not yet fetched). */
  function friendsInYear(year) {
    if (typeof friendsYearLifers !== 'function') return [];
    try { return friendsYearLifers(year); } catch (e) { return []; }
  }

  function openStory(year) {
    if (!current) return;
    const s = yearStory_(current.d, year, checklist, friendsInYear(year));
    if (!s) return;
    story = Object.assign(s, { at: 0 });
    const box = $('#year-story');
    box.querySelector('.ys-bars').innerHTML = s.cards.map(() => '<span><i></i></span>').join('');
    Object.assign(held, { button: lessMotion(), hold: false, hidden: document.hidden, busy: false });
    setPlaying();
    shareButtons();
    box.showModal();
    showCard(0);
  }

  function showCard(n) {
    if (held.menu) shareMenu(false);
    if (!story) return;
    const was = story.at;
    story.at = Math.max(0, Math.min(story.cards.length - 1, n));
    const box = $('#year-story'), card = story.cards[story.at];
    // Bars before this card full, this card's filling (its animation restarts, as it's a fresh element each time)
    box.querySelectorAll('.ys-bars span').forEach((b, k) => {
      b.classList.toggle('done', k < story.at);
      b.classList.remove('now');
      if (k === story.at) { b.innerHTML = '<i></i>'; b.classList.add('now'); }
    });
    const stage = box.querySelector('.ys-stage');
    // In from the side it's going: from the right going on, the left going back (a fade alone, for less motion)
    stage.className = 'ys-stage ys-kind-' + card.kind;          // (ys-kind-: "close" alone clashed with the × button's own class)
    void stage.offsetWidth;                                     // (so the slide plays again, though the class is the same)
    stage.classList.add(story.at < was ? 'ys-from-left' : 'ys-from-right');
    stage.innerHTML = cardHtml(card);
    box.querySelector('.ys-count').textContent = 'Card ' + (story.at + 1) + ' of ' + story.cards.length;
    box.querySelector('[data-ys="back"]').disabled = story.at === 0;
    box.querySelector('[data-ys="next"]').disabled = story.at === story.cards.length - 1;
    if (card.kind === 'places') drawStoryMap(card, stage.querySelector('.ys-map'));
    fillBirds(stage);
  }

  // A bird in its circle: drawn on a canvas (filled once on screen), scaled so the bird itself fits wholly inside
  const ysBird = (i, size) => {
    const sp = checklist.species[i], st = stickerFor_(sp, stickers);
    return st ? '<canvas class="ys-sticker" data-ys-bird="' + i + '" role="img" aria-label="' + esc(sp.common) + '" width="' + size + '" height="' + size + '"></canvas>'
      : '<span class="ys-sticker ys-silhouette">' + birdIcon(sp.sci, sp.family, sp.order, size) + '</span>';
  };
  /** Where the bird is in its picture (the box round everything not see-through), measured once per picture. */
  const storyBirdBoxes = new Map();
  function storyBirdBox(im) {
    const key = im.src;
    if (storyBirdBoxes.has(key)) return storyBirdBoxes.get(key);
    let box = { x: 0, y: 0, w: im.width, h: im.height };
    try {
      const W = Math.min(im.width, 400), H = Math.round(im.height * W / im.width), c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.drawImage(im, 0, 0, W, H);
      const a = g.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= 0) { const k = im.width / W; box = { x: x0 * k, y: y0 * k, w: (x1 - x0 + 1) * k, h: (y1 - y0 + 1) * k }; }
    } catch (e) { /* a picture that can't be read back: the whole of it */ }
    storyBirdBoxes.set(key, box);
    return box;
  }
  /** Draws a bird centred at cx, cy, as large as it can be with every part of it inside a circle of radius r. */
  function fitBird(g, im, cx, cy, r) {
    const b = storyBirdBox(im), k = (r * 0.93) / Math.hypot(b.w / 2, b.h / 2);
    g.drawImage(im, cx - (b.x + b.w / 2) * k, cy - (b.y + b.h / 2) * k, im.width * k, im.height * k);
  }
  const birdPicture = async i => {
    const st = stickerFor_(checklist.species[i], stickers);
    return st ? (await loadImage(st.full, true)) || (await loadImage(st.thumb)) : null;
  };
  /** The card's birds, drawn into their circles once they're on screen (sharp at the screen's own resolution). */
  function fillBirds(stage) {
    stage.querySelectorAll('canvas[data-ys-bird]').forEach(async cv => {
      const im = await birdPicture(Number(cv.dataset.ysBird));
      if (!im || !cv.isConnected) return;
      const size = cv.getBoundingClientRect().width || cv.width, px = Math.round(size * (window.devicePixelRatio || 1));
      cv.width = px; cv.height = px;
      fitBird(cv.getContext('2d'), im, px / 2, px / 2, px / 2);
    });
  }
  const ysDate = iso => date(new Date(iso + 'T12:00:00'));
  const ysName = i => esc(checklist.species[i].common);
  const ysNum = n => num(n);

  /** One card's content (everything in it comes from yearStory_; names and places are escaped). */
  function cardHtml(c) {
    const y = story.year, now = new Date().getFullYear() === y;
    const kick = t => '<p class="ys-kicker">' + t + '</p>';
    switch (c.kind) {
      case 'open': return kick('Your year in birds') + '<h2 class="ys-big" id="ys-title">' + y + '</h2>' +
        '<p class="ys-lead"><strong>' + ysNum(c.species) + '</strong> species' + (c.lifers ? ', <strong>' + ysNum(c.lifers) + '</strong> of them new for you' : '') + '</p>' +
        '<p class="ys-sub">' + ysNum(c.days) + ' day' + (c.days === 1 ? '' : 's') + ' out' + (c.countries ? ' · ' + ysNum(c.countries) + ' countr' + (c.countries === 1 ? 'y' : 'ies') : '') + '</p>' +
        '<p class="ys-hint">Tap to go on' + (held.button ? '' : ' · hold to pause') + '</p>';
      case 'first': case 'last': return kick(c.kind === 'first' ? 'Your first lifer of ' + y : now ? 'Your latest lifer' : 'Your last lifer of ' + y) + ysBird(c.i, 220) +
        '<h2 class="ys-name">' + ysName(c.i) + '</h2><p class="ys-sub">' + esc(ysDate(c.date)) + (c.place ? '<br>' + esc(placeLabel_(c.place)) : '') + '</p>';
      case 'bestDay': return kick('Your best day') + '<h2 class="ys-big">' + ysNum(c.species) + '</h2><p class="ys-lead">species in one day</p>' +
        '<p class="ys-sub">' + esc(ysDate(c.date)) + (c.country ? ', ' + esc(countryName(c.country)) : '') + '</p>';
      case 'places': return kick('Where you went') + '<h2 class="ys-big">' + ysNum(c.countries.length) + '</h2><p class="ys-lead">countr' + (c.countries.length === 1 ? 'y' : 'ies') + '</p>' +
        '<div class="ys-map" aria-hidden="true"></div>' +
        '<p class="ys-chips">' + c.countries.map(cc => '<span>' + esc(countryName(cc)) + '</span>').join('') + '</p>' +
        (c.bestTrip ? '<p class="ys-sub">Your best trip: ' + esc(countryName(c.bestTrip.country)) + ', ' + ysNum(c.bestTrip.species) + ' species</p>' : '');
      case 'rarest': return kick('Your rarest lifer') + ysBird(c.i, 220) + '<h2 class="ys-name">' + ysName(c.i) + '</h2>' +
        '<p class="ys-status">' + esc(IUCN_NAMES_[c.status] || 'Least Concern') + '</p><p class="ys-sub">' + esc(ysDate(c.date)) + '</p>';
      case 'months': {
        const most = Math.max(1, ...c.months);
        return kick('Your busiest month') + '<h2 class="ys-big ys-word">' + YS_MONTHS[c.busiest] + '</h2><p class="ys-lead">' + ysNum(c.n) + ' lifer' + (c.n === 1 ? '' : 's') + '</p>' +
          '<div class="ys-bars-chart" role="img" aria-label="Lifers in each month of ' + y + '">' + c.months.map((n, m) =>
            '<span class="' + (m === c.busiest ? 'top' : '') + '"><i style="height:' + Math.round(100 * n / most) + '%"></i><b>' + YS_MONTHS[m][0] + '</b></span>').join('') + '</div>';
      }
      case 'family': return kick('The family that gave you most') + '<h2 class="ys-name">' + esc(c.familyEn) + '</h2><p class="ys-lead">' + ysNum(c.n) + ' new for you</p>' +
        '<div class="ys-flock">' + c.birds.map(i => ysBird(i, 120)).join('') + '</div>';
      case 'field': return kick('Time in the field') + '<h2 class="ys-big">' + ysNum(c.days) + '</h2><p class="ys-lead">day' + (c.days === 1 ? '' : 's') + ' out birding</p>' +
        '<p class="ys-sub">' + ysNum(c.lists) + ' checklist' + (c.lists === 1 ? '' : 's') + ' sent to eBird</p>';
      case 'friends': return kick('You and your friends') +
        '<h2 class="ys-name">' + (c.rank === 1 ? 'You found the most lifers' : 'You came ' + ordinal_(c.rank) + ' of ' + ysNum(c.of)) + '</h2>' +
        '<ol class="ys-board">' + c.board.map(x => '<li' + (x.you ? ' class="you"' : '') + '><span>' + esc(x.name) + '</span><strong>' + ysNum(x.lifers) + '</strong></li>').join('') + '</ol>';
      case 'close': return kick('That was ' + y) + '<h2 class="ys-big">' + ysNum(c.species) + '</h2><p class="ys-lead">species' + (c.lifers ? ' · ' + ysNum(c.lifers) + ' lifers' : '') + '</p>' +
        '<p class="ys-actions"><button type="button" class="button primary" data-ys="card">Make a card or poster of ' + y + '</button>' +
        '<button type="button" class="button" data-ys="again">Watch again</button></p>';
      default: return '';
    }
  }

  /** The countries you went to, filled in on a small world map (Natural Earth's coarse outlines, fetched once). */
  async function drawStoryMap(card, box) {
    if (!box) return;
    const world = await loadCoarseWorld().catch(() => null);
    if (!world || !box.isConnected) return;
    const been = new Set(card.countries), W = 360, H = 170, S = -57, N = 80;
    const P = (lng, lat) => ((lng + 180) * W / 360).toFixed(1) + ',' + ((N - Math.max(S, Math.min(N, lat))) * H / (N - S)).toFixed(1);
    const path = g => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [])
      .map(poly => poly.map(ring => 'M' + ring.map(([lng, lat]) => P(lng, lat)).join('L') + 'Z').join('')).join('');
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '">' + world.features.map(f =>
      '<path class="' + (been.has(countryCode_(f.properties)) ? 'been' : '') + '" d="' + path(f.geometry) + '"/>').join('') + '</svg>';
  }

  // ---------- A card as a picture, to share: story-sized (1080 × 1920), in the story's own look ----------
  // Drawn on a canvas from the same card data (not a screenshot of the page), so it's sharp and the same on any phone.
  const YS_W = 1080, YS_H = 1920;
  /** What goes on a card's picture, top to bottom: text, a sticker, a bar chart, chips, a map, a table. */
  function cardBlocks(c) {
    const y = story.year, now = new Date().getFullYear() === y, serif = css('--serif'), sans = css('--sans');
    const T = (text, font, colour, lh, gap) => ({ t: 'text', text: String(text), font, colour, lh, gap: gap || 0 });
    const kick = t => T(t.toUpperCase(), '600 38px ' + sans, 'rgba(251,248,241,0.8)', 50, 0);
    const big = t => T(t, '600 250px ' + serif, GOLD, 250, 20), name = t => T(t, '600 96px ' + serif, '#fbf8f1', 108, 30);
    const lead = t => T(t, '58px ' + serif, '#fbf8f1', 72, 14), sub = t => T(t, '46px ' + sans, 'rgba(251,248,241,0.82)', 62, 26);
    const sp = i => checklist.species[i];
    switch (c.kind) {
      case 'open': return [kick('Your year in birds'), big(String(y)), lead(num(c.species) + ' species' + (c.lifers ? ', ' + num(c.lifers) + ' new for you' : '')),
        sub(num(c.days) + ' day' + (c.days === 1 ? '' : 's') + ' out' + (c.countries ? ' · ' + num(c.countries) + ' countr' + (c.countries === 1 ? 'y' : 'ies') : ''))];
      case 'first': case 'last': return [kick(c.kind === 'first' ? 'Your first lifer of ' + y : now ? 'Your latest lifer' : 'Your last lifer of ' + y),
        { t: 'sticker', i: c.i, size: 620, gap: 40 }, name(sp(c.i).common), sub(ysDate(c.date) + (c.place ? '\n' + placeLabel_(c.place) : ''))];
      case 'bestDay': return [kick('Your best day'), big(num(c.species)), lead('species in one day'), sub(ysDate(c.date) + (c.country ? ', ' + countryName(c.country) : ''))];
      case 'places': return [kick('Where you went'), big(num(c.countries.length)), lead('countr' + (c.countries.length === 1 ? 'y' : 'ies')),
        { t: 'map', countries: c.countries, gap: 40 }, { t: 'chips', items: c.countries.map(countryName), gap: 30 }];
      case 'rarest': return [kick('Your rarest lifer'), { t: 'sticker', i: c.i, size: 620, gap: 40 }, name(sp(c.i).common),
        { t: 'pill', text: IUCN_NAMES_[c.status] || 'Least Concern', gap: 26 }, sub(ysDate(c.date))];
      case 'months': return [kick('Your busiest month'), T(YS_MONTHS[c.busiest], '600 150px ' + serif, GOLD, 160, 20), lead(num(c.n) + ' lifer' + (c.n === 1 ? '' : 's')),
        { t: 'bars', months: c.months, busiest: c.busiest, gap: 50 }];
      case 'family': return [kick('The family that gave you most'), name(c.familyEn), lead(num(c.n) + ' new for you'), { t: 'flock', birds: c.birds, gap: 40 }];
      case 'field': return [kick('Time in the field'), big(num(c.days)), lead('day' + (c.days === 1 ? '' : 's') + ' out birding'), sub(num(c.lists) + ' checklists sent to eBird')];
      case 'friends': return [kick('You and your friends'), name(c.rank === 1 ? 'You found the most lifers' : 'You came ' + ordinal_(c.rank) + ' of ' + num(c.of)), { t: 'board', rows: c.board, gap: 40 }];
      case 'close': return [kick('That was ' + y), big(num(c.species)), lead('species' + (c.lifers ? ' · ' + num(c.lifers) + ' lifers' : '')), sub(num(c.days) + ' days out birding')];
      default: return [];
    }
  }
  const GOLD = '#e0be5a';
  /** Lines of a text block, wrapped to the card's width (and split at any line break in it). */
  function blockLines(g, b) { g.font = b.font; return String(b.text).split('\n').flatMap(part => wrapText(g, part, YS_W - 160, 3)); }
  async function drawStoryCard(c) {
    const cv = document.createElement('canvas');
    cv.width = YS_W; cv.height = YS_H;
    const g = cv.getContext('2d'), sans = css('--sans');
    g.fillStyle = css('--green') || '#1f3d2e'; g.fillRect(0, 0, YS_W, YS_H);
    const glow = g.createRadialGradient(YS_W / 2, YS_H * 0.42, 50, YS_W / 2, YS_H * 0.42, YS_W * 0.8);
    glow.addColorStop(0, c.kind === 'rarest' ? 'rgba(224,163,124,0.28)' : 'rgba(201,162,39,0.18)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.fillRect(0, 0, YS_W, YS_H);
    const blocks = cardBlocks(c);
    // Each block's height, so the whole is centred
    const imgs = {};
    await Promise.all(blocks.flatMap(b => (b.t === 'sticker' ? [b.i] : b.t === 'flock' ? b.birds : [])).map(async i => {
      imgs[i] = await birdPicture(i);
    }));
    const world = blocks.some(b => b.t === 'map') ? await loadCoarseWorld().catch(() => null) : null;
    const heightOf = b => b.t === 'text' ? blockLines(g, b).length * b.lh : b.t === 'sticker' ? b.size : b.t === 'bars' ? 360 : b.t === 'map' ? 460 :
      b.t === 'chips' ? 64 * Math.ceil(b.items.length / 3) : b.t === 'flock' ? 280 * Math.ceil(b.birds.length / 2) : b.t === 'board' ? 96 * b.rows.length : b.t === 'pill' ? 84 : 0;
    const total = blocks.reduce((h, b) => h + (b.gap || 0) + heightOf(b), 0);
    let y = Math.max(220, (YS_H - total) / 2);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const disc = (im, i, cx, cy, size) => {
      // Plain white with a thin dark ring; the bird scaled to the square inside the circle, so none of it is cut off
      g.save(); g.beginPath(); g.arc(cx, cy, size / 2, 0, 2 * Math.PI); g.fillStyle = '#fff'; g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 30; g.fill(); g.restore();
      g.beginPath(); g.arc(cx, cy, size / 2, 0, 2 * Math.PI); g.lineWidth = 4; g.strokeStyle = '#1f2a22'; g.stroke();
      if (im) fitBird(g, im, cx, cy, size / 2);
    };
    for (const b of blocks) {
      y += b.gap || 0;
      if (b.t === 'text') {
        g.font = b.font; g.fillStyle = b.colour;
        if ('letterSpacing' in g) g.letterSpacing = /^600 38px/.test(b.font) ? '8px' : '0px';
        blockLines(g, b).forEach((line, k) => g.fillText(line, YS_W / 2, y + (k + 1) * b.lh - b.lh * 0.22));
        if ('letterSpacing' in g) g.letterSpacing = '0px';
        y += heightOf(b);
      } else if (b.t === 'sticker') { disc(imgs[b.i], b.i, YS_W / 2, y + b.size / 2, b.size); y += b.size; }
      else if (b.t === 'flock') {
        b.birds.forEach((i, k) => disc(imgs[i], i, YS_W / 2 + (k % 2 ? 150 : -150) * (b.birds.length > 1 ? 1 : 0), y + 130 + Math.floor(k / 2) * 280, 250));
        y += heightOf(b);
      } else if (b.t === 'pill') {
        g.font = '600 46px ' + sans; const w = g.measureText(b.text).width + 70;
        g.fillStyle = 'rgba(224,163,124,0.3)'; g.beginPath(); g.roundRect(YS_W / 2 - w / 2, y, w, 76, 38); g.fill();
        g.fillStyle = '#f4c9a8'; g.fillText(b.text, YS_W / 2, y + 54); y += 84;
      } else if (b.t === 'bars') {
        const most = Math.max(1, ...b.months), bw = 62, gapX = 13, x0 = (YS_W - 12 * bw - 11 * gapX) / 2;
        b.months.forEach((n, m) => {
          const h = Math.max(6, 280 * n / most), x = x0 + m * (bw + gapX);
          g.fillStyle = m === b.busiest ? GOLD : 'rgba(251,248,241,0.35)'; g.beginPath(); g.roundRect(x, y + 280 - h, bw, h, [8, 8, 0, 0]); g.fill();
          g.fillStyle = 'rgba(251,248,241,0.75)'; g.font = '600 34px ' + sans; g.fillText(YS_MONTHS[m][0], x + bw / 2, y + 330);
        });
        y += heightOf(b);
      } else if (b.t === 'map') {
        if (world) {
          const been = new Set(b.countries), W = 900, H = 430, x0 = (YS_W - W) / 2, S = -57, N = 80;
          const P = (lng, lat) => [x0 + (lng + 180) * W / 360, y + (N - Math.max(S, Math.min(N, lat))) * H / (N - S)];
          world.features.forEach(f => {
            const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
            g.beginPath();
            polys.forEach(poly => poly.forEach(ring => ring.forEach(([lng, lat], k) => { const [px, py] = P(lng, lat); if (k) g.lineTo(px, py); else g.moveTo(px, py); })));
            g.fillStyle = been.has(countryCode_(f.properties)) ? '#e0a37c' : 'rgba(251,248,241,0.16)'; g.fill('evenodd');
          });
        }
        y += heightOf(b);
      } else if (b.t === 'chips') {
        g.font = '40px ' + sans;
        for (let r = 0; r < Math.ceil(b.items.length / 3); r++) {
          const row = b.items.slice(r * 3, r * 3 + 3), ws = row.map(t => g.measureText(t).width + 48), all = ws.reduce((a, w) => a + w, 0) + 16 * (row.length - 1);
          let x = (YS_W - all) / 2;
          row.forEach((t, k) => { g.fillStyle = 'rgba(251,248,241,0.14)'; g.beginPath(); g.roundRect(x, y + r * 64, ws[k], 52, 26); g.fill();
            g.fillStyle = '#fbf8f1'; g.fillText(t, x + ws[k] / 2, y + r * 64 + 38); x += ws[k] + 16; });
        }
        y += heightOf(b);
      } else if (b.t === 'board') {
        b.rows.forEach((r, k) => {
          const ry = y + k * 96;
          if (r.you) { g.fillStyle = 'rgba(251,248,241,0.16)'; g.beginPath(); g.roundRect(190, ry, 700, 80, 18); g.fill(); }
          g.font = (r.you ? '600 ' : '') + '48px ' + sans; g.fillStyle = '#fbf8f1'; g.textAlign = 'left'; g.fillText(r.name, 230, ry + 56);
          g.textAlign = 'right'; g.fillStyle = GOLD; g.fillText(num(r.lifers), 850, ry + 56); g.textAlign = 'center';
        });
        y += heightOf(b);
      }
    }
    // The foot: what made it
    g.font = '600 34px ' + sans; g.fillStyle = 'rgba(251,248,241,0.6)';
    if ('letterSpacing' in g) g.letterSpacing = '6px';
    g.fillText('MADE WITH LIFE LIST', YS_W / 2, YS_H - 90);
    if ('letterSpacing' in g) g.letterSpacing = '0px';
    return cv;
  }
  // ---------- Sharing a card: one Share button, doing what suits the device ----------
  // A phone (a touch screen that can share files): the phone's own menu, with Instagram, WhatsApp and the rest, the
  // card's picture in it (those apps don't let a website post a picture itself). Anything else: a small menu with the
  // social sites (a few words and a link to Life List), the picture to save or copy, and the computer's own share
  // menu when it has one. (The link is to Life List, not the story: the story is made from the list on this device.)
  const SITE = 'https://milojacksonbrown.github.io/World-Bird-List/';
  const ysFile = () => new File([new Blob()], 'x.png', { type: 'image/png' });
  const phoneShare = () => matchMedia('(pointer: coarse)').matches && !!(navigator.canShare && navigator.canShare({ files: [ysFile()] }));
  const canCopyImage = () => !!(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem);
  function shareButtons() {
    const box = $('#year-story');
    shareMenu(false);
    box.querySelector('[data-ys="copy"]').hidden = !canCopyImage();
    box.querySelector('[data-ys="more"]').hidden = !(navigator.canShare && navigator.canShare({ files: [ysFile()] }));
  }
  /** Opens or closes the Share menu (the story waits while it's open). */
  function shareMenu(open) {
    const box = $('#year-story'), menu = box.querySelector('.ys-share-menu');
    if (open && story) {
      const { posts } = storyPosts_(story.cards[0], SITE);
      menu.querySelector('.ys-menu-posts').innerHTML = posts.map(p => '<a class="ys-post" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.name) + '</a>').join('');
    }
    menu.hidden = !open;
    box.querySelector('[data-ys="share"]').setAttribute('aria-expanded', String(!!open));
    held.menu = !!open; setPlaying();
    if (open) menu.querySelector('a, button').focus();
  }
  const cardName = () => 'life-list-' + story.year + '-' + story.cards[story.at].kind + '.png';
  /** Makes the card on screen into a picture and does something with it, the story paused meanwhile. */
  async function withCardPicture(button, use) {
    if (!story) return;
    const c = story.cards[story.at];
    button.disabled = true; held.busy = true; setPlaying();
    try { await use(drawStoryCard(c).then(cv => canvasBlob(cv)), c); }
    finally { button.disabled = false; held.busy = false; setPlaying(); }
  }
  const say = t => { $('#year-story .ys-said').textContent = t; };
  async function shareStoryCard(button) {
    if (!phoneShare()) { shareMenu($('#year-story .ys-share-menu').hidden); return; }
    await withCardPicture(button, async blobP => {
      const blob = await blobP, file = new File([blob], cardName(), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'My ' + story.year + ' in birds' }); } catch (e) { /* closed the share sheet */ }
      } else saveBlob(blob, cardName());
    });
  }
  async function shareWithDevice(button) {
    await withCardPicture(button, async blobP => {
      const file = new File([await blobP], cardName(), { type: 'image/png' });
      try { await navigator.share({ files: [file], title: 'My ' + story.year + ' in birds' }); } catch (e) { /* closed the share menu */ }
    });
  }
  async function saveStoryCard(button) {
    await withCardPicture(button, async blobP => { saveBlob(await blobP, cardName()); say('Picture saved'); });
  }
  async function copyStoryCard(button) {
    const label = button.querySelector('span');
    await withCardPicture(button, async blobP => {
      // The picture is handed over as a promise, at once: Safari only allows copying straight from the click
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobP })]);
        label.textContent = 'Copied'; say('Picture copied: paste it into an email or a chat');
      } catch (e) { label.textContent = 'Couldn\'t copy'; say('The picture couldn\'t be copied. Try Save image'); }
      setTimeout(() => { label.textContent = 'Copy image'; }, 2500);
    });
  }

  // The story's controls: tap halves, swipes, keys, its buttons
  (() => {
    const box = $('#year-story'), stage = box.querySelector('.ys-stage');
    const go = d => { if (story && story.cards[story.at + d]) showCard(story.at + d); };
    box.querySelector('.ys-close').addEventListener('click', () => box.close());
    box.addEventListener('close', () => { story = null; });
    box.querySelector('[data-ys="back"]').addEventListener('click', () => go(-1));
    box.querySelector('[data-ys="next"]').addEventListener('click', () => go(1));
    box.querySelector('[data-ys="share"]').addEventListener('click', e => shareStoryCard(e.currentTarget));
    box.querySelector('[data-ys="save"]').addEventListener('click', e => saveStoryCard(e.currentTarget));
    box.querySelector('[data-ys="copy"]').addEventListener('click', e => copyStoryCard(e.currentTarget));
    // The computer's own share menu (Messages, Mail, AirDrop… on a Mac), with the picture
    box.querySelector('[data-ys="more"]').addEventListener('click', e => { shareMenu(false); shareWithDevice(e.currentTarget); });
    box.querySelector('.ys-menu-posts').addEventListener('click', e => { if (e.target.closest('a')) shareMenu(false); });
    // Closing the menu: Escape (rather than closing the story), a click anywhere else, or moving to another card
    box.addEventListener('cancel', e => { if (!box.querySelector('.ys-share-menu').hidden) { e.preventDefault(); shareMenu(false); box.querySelector('[data-ys="share"]').focus(); } });
    box.addEventListener('click', e => { if (!e.target.closest('.ys-share-menu, [data-ys="share"]') && !box.querySelector('.ys-share-menu').hidden) shareMenu(false); });
    box.querySelector('.ys-pause').addEventListener('click', () => { held.button = !held.button; setPlaying(); });
    // A card's bar has filled: on to the next (the last one just stays)
    box.querySelector('.ys-bars').addEventListener('animationend', e => { if (e.target.closest('.now')) go(1); });
    document.addEventListener('visibilitychange', () => { held.hidden = document.hidden; setPlaying(); });
    // Holding a card pauses it, as long as the finger (or mouse button) stays down; letting go isn't a tap
    let holdTimer = 0, wasHold = false;
    const letGo = () => { clearTimeout(holdTimer); if (held.hold) { held.hold = false; setPlaying(); } };
    stage.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('a, button')) return;
      wasHold = false;
      holdTimer = setTimeout(() => { wasHold = true; held.hold = true; setPlaying(); }, 250);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => stage.addEventListener(t, letGo));
    stage.addEventListener('contextmenu', e => { if (held.hold) e.preventDefault(); });   // (a long press would open a menu)
    stage.addEventListener('click', e => {
      if (wasHold) { wasHold = false; return; }
      const b = e.target.closest('[data-ys]');
      if (b && b.dataset.ys === 'again') { showCard(0); return; }
      if (b && b.dataset.ys === 'card') {
        const y = story.year;
        box.close();
        showDayOut(y + '-01-01', y + '-12-31');
        goToSection($('#day-plate'));
        return;
      }
      if (e.target.closest('a, button')) return;
      const r = stage.getBoundingClientRect();
      go(e.clientX - r.left < r.width * 0.33 ? -1 : 1);       // the left third goes back, the rest on
    });
    box.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });
    let x0 = null;
    stage.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    stage.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) { e.preventDefault(); go(dx < 0 ? 1 : -1); }
    });
  })();

  // Where it's offered: Home (December and January), and Year in birds (any year)
  $('#home-story').addEventListener('click', () => openStory(Number($('#home-story').dataset.year)));
  $('#year-in-birds').addEventListener('click', e => { const b = e.target.closest('[data-yib-story]'); if (b) openStory(Number(b.dataset.yibStory)); });
  /** Home's "Your 2026 in birds" button: shown in December and January, for a year with days out. */
  function renderHomeStory() {
    const b = $('#home-story'), y = storyYearNow();
    const ok = y && current && ((current.d.outings || {}).years || []).some(x => x.year === y);
    b.hidden = !ok;
    if (ok) { b.dataset.year = y; b.querySelector('.home-story-year').textContent = y; }
  }
