  // ===== Part: Your year in birds, as a story: a card at a time, full screen on a phone. (docs/js/app/92-year-story.js) =====
  // The cards and what's on them are chosen by yearStory_ (dashboard-data.js, tested); this draws them. A tap on the
  // right of a card (or a swipe left, the → key) goes on; the left, back; Escape or × closes. Opened from Home in
  // December and January, and from Through the years' Year in birds for any year.

  let story = null;                           // { year, cards, at }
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
    box.showModal();
    showCard(0);
  }

  function showCard(n) {
    if (!story) return;
    story.at = Math.max(0, Math.min(story.cards.length - 1, n));
    const box = $('#year-story'), card = story.cards[story.at];
    box.querySelectorAll('.ys-bars span').forEach((b, k) => b.classList.toggle('done', k <= story.at));
    const stage = box.querySelector('.ys-stage');
    stage.className = 'ys-stage ys-' + card.kind;
    stage.innerHTML = cardHtml(card);
    box.querySelector('.ys-count').textContent = 'Card ' + (story.at + 1) + ' of ' + story.cards.length;
    box.querySelector('[data-ys="back"]').disabled = story.at === 0;
    box.querySelector('[data-ys="next"]').disabled = story.at === story.cards.length - 1;
    if (card.kind === 'places') drawStoryMap(card, stage.querySelector('.ys-map'));
  }

  const ysBird = (i, size) => {
    const sp = checklist.species[i], st = stickerFor_(sp, stickers);
    return st ? '<img class="ys-sticker" src="' + esc(st.full) + '" alt="' + esc(sp.common) + '" width="' + size + '" height="' + size + '">'
      : '<span class="ys-sticker ys-silhouette">' + birdIcon(sp.sci, sp.family, sp.order, size) + '</span>';
  };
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
        '<p class="ys-hint">Tap to go on</p>';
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

  // The story's controls: tap halves, swipes, keys, its buttons
  (() => {
    const box = $('#year-story'), stage = box.querySelector('.ys-stage');
    const go = d => { if (story) showCard(story.at + d); };
    box.querySelector('.ys-close').addEventListener('click', () => box.close());
    box.addEventListener('close', () => { story = null; });
    box.querySelector('[data-ys="back"]').addEventListener('click', () => go(-1));
    box.querySelector('[data-ys="next"]').addEventListener('click', () => go(1));
    stage.addEventListener('click', e => {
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
