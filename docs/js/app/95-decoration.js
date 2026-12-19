  // ===== Part: Decoration: the dotted route and the stickers in the margins. (docs/js/app/95-decoration.js) =====
  // ---------- Decoration: a dotted "expedition route" behind the page ----------
  // Measures where the title, sections and footer are, then draws a smooth winding
  // line through the gaps between them (the sections hide it as it passes behind).
  // Mountain at the start, forest at a bend partway down, lake at the end.
  // Each icon is drawn in a 24 x 24 box. ax, ay = the point that sits on the route
  // (bottom centre for things standing on the ground, the middle for the X).
  const ICONS = {
    signpost: { ax: 12, ay: 23, art:
      '<rect x="10.8" y="2.5" width="2.4" height="20.5" fill="#b08b5e"/>' +
      '<path d="M9 3.6 h10 l3 2.4 -3 2.4 h-10 Z" fill="#e7cfa4"/>' +                      // points right
      '<path d="M15 9.4 h-10.5 l-3 2.4 3 2.4 h10.5 Z" fill="#e7cfa4"/>' +                // points left
      '<path d="M9.5 15.4 h8.5 l2.6 2.1 -2.6 2.1 h-8.5 Z" fill="#e7cfa4" transform="rotate(-16 12 17.5)"/>' +   // points up-right
      '<path d="M7 23 h10" fill="none"/>' },
    mountain: { ax: 12, ay: 21, art:
      '<path d="M1 21 L8.5 6 L12.5 13 L15.5 9 L23 21 Z" fill="#e3d8c0"/>' +
      '<path d="M8.5 6 L6.7 9.6 L8.4 8.9 L10.1 10 Z" fill="#fbf8f1" stroke-width="0.8"/>' },
    forest: { ax: 12, ay: 22, art:
      '<path d="M2 20 L4.6 12 L7.2 20 Z M6.5 19 L9.5 8 L12.5 19 Z M12 19.5 L15.8 5 L19.6 19.5 Z" fill="#a9cf9f"/>' +
      '<path d="M4.6 20 v2 M9.5 19 v3 M15.8 19.5 v2.5" fill="none"/>' },
    lake: { ax: 12, ay: 21, art:
      '<ellipse cx="13" cy="17" rx="10" ry="4.2" fill="#c9d8d4"/>' +
      '<path d="M8 17 h4 M14 18.6 h4" fill="none" stroke-width="0.8"/>' +
      '<path d="M2.5 15 q0.8 -5 -0.4 -8.5 M4.2 15 q0.4 -4 2.2 -6.2 M3.3 15 v-5" fill="none" stroke-width="0.9"/>' },
    x: { ax: 12, ay: 12, art:                                                            // "X marks the spot"
      '<path d="M5.5 5.5 L18.5 18.5 M18.5 5.5 L5.5 18.5" fill="none" stroke="#b23a28" stroke-width="3.2"/>' },
  };
  const ICON_SCALE = 2.2;

  /** A smooth curve through the points (Catmull-Rom spline as cubic Béziers). */
  function smoothPath(pts) {
    const f = n => Math.round(n * 10) / 10;
    return pts.reduce((d, p, i) => {
      if (i === 0) return 'M' + f(p[0]) + ',' + f(p[1]);
      const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p3 = pts[i + 1] || p;
      const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6];
      const c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
      return d + ' C' + [c1, c2, p].map(q => f(q[0]) + ',' + f(q[1])).join(' ');
    }, '');
  }

  function drawTrail() {
    const svg = $('#trail');
    if (!svg) return;
    const W = document.documentElement.clientWidth;
    // Measure the page without the old drawing or the old sticker layer (both are as tall as the page
    // was, so after a long list they'd hold it open), then give both the new height
    const scatter = $('#lifer-scatter');
    svg.style.height = '0px';
    scatter.style.height = '0px';
    const H = document.documentElement.scrollHeight;
    scatter.style.height = H + 'px';
    const box = el => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right }; };
    const clampX = x => Math.max(10, Math.min(W - 10, x));

    // Round the title: beside the intro text, or (once a file is loaded and it's folded away) a stand-in as
    // wide as the intro text would be, so the route keeps its shape and its signpost, mountain, forest and lake
    const title = box($('h1')), ledeEl = $('.lede');
    const lede = ledeEl.offsetParent ? box(ledeEl) : { top: title.top, bottom: title.bottom + 24, left: Math.max(16, (title.left + title.right) / 2 - 300),
      right: Math.min(W - 16, (title.left + title.right) / 2 + 300) };
    // What the route goes round: the title, each section (and the snapshot cards), the footer. Boxes
    // side by side (The count beside the snapshot, on wide screens) count as one.
    // Wide screens, one section open: the sidebar and the section beside it are one block, so the route
    // goes round both (never across the buttons); the sidebar is sticky, so the block is measured from main
    const sidebar = !$('#dashboard').hidden && getComputedStyle($('#section-nav')).flexDirection === 'column';
    const mainBlock = () => { const m = box($('main')), nav = $('#section-nav').getBoundingClientRect(); return Object.assign(m, { top: m.top + 32, bottom: m.bottom - 32, left: nav.left }); };
    const parts = (sidebar ? [box($('.masthead')), mainBlock(), box($('.colophon'))]
      : [$('.masthead'), ...[...document.querySelectorAll('#preview, main:not([hidden]) .plate:not([hidden]), main:not([hidden]) .glance:not([hidden])')].filter(el => el.offsetParent), $('.colophon')].map(box)).reduce((all, b) => {
        const last = all[all.length - 1];
        if (last && b.top < last.bottom - 1) Object.assign(last, { top: Math.min(last.top, b.top), bottom: Math.max(last.bottom, b.bottom), left: Math.min(last.left, b.left), right: Math.max(last.right, b.right) });
        else all.push(b);
        return all;
      }, []);
    // The width the sections take (the widest of them: a pair side by side is narrower each)
    const mids = parts.slice(1, -1);
    const content = mids.length ? { left: Math.min(...mids.map(p => p.left)), right: Math.max(...mids.map(p => p.right)) }
      : { left: Math.max(16, (W - 948) / 2), right: Math.min(W - 16, (W + 948) / 2) };
    const out = side => side > 0 ? clampX(content.right + Math.min(56, (W - content.right) * 0.55))
                                 : clampX(content.left - Math.min(56, content.left * 0.55));
    const marginRoom = Math.min(content.left, W - content.right);   // space beside the sections

    const pts = [], icons = [];
    const stopAt = (x, y, icon) => { pts.push([x, y]); if (icon) icons.push([icon, x, y]); };

    // 1. Around the title, where the decoration is seen most.
    //    Wide screens: signpost (bottom left) -> mountain -> over the title -> forest -> lake -> down.
    //    Narrow screens: signpost -> over the title -> down (no room beside the text for more).
    const top = parts[0].top + 14, mid = (title.left + title.right) / 2;
    if (lede.left > 150) {
      const L = lede.left - 80, R = lede.right + 80;
      stopAt(L + 20, parts[0].bottom - 50, 'signpost');
      stopAt(L - 40, title.bottom + 40, 'mountain');
      pts.push([L + 10, top + 34], [mid - 120, top + 6], [mid + 120, top + 10], [R - 10, title.top + 14]);
      stopAt(R + 24, title.bottom + 30, 'forest');
      stopAt(R - 6, lede.bottom + 70, 'lake');
    } else {
      // (beside the title, level with it: just below it, it sat on the file's chip once a list was loaded)
      stopAt(clampX(title.left - 46), title.top + (title.bottom - title.top) * 0.55, 'signpost');
      pts.push([mid - 70, top + 4], [mid + 70, top + 8], [clampX(title.right + 36), title.top + 34]);
    }
    pts.push([out(1), parts[0].bottom - 30]);

    // 2. Gentle S-curves across each gap between sections, alternating direction,
    //    and down the margins in between
    let dir = -1;                                             // first crossing goes right to left
    const sideStops = [];
    for (let i = 0; i < parts.length - 1; i++) {
      if (i === parts.length - 2) { dir = -dir; break; }      // the last gap, above the footer: the route ends there (3, below)
      const y = (parts[i].bottom + parts[i + 1].top) / 2;
      const from = dir < 0 ? content.right - 40 : content.left + 40;
      const to = dir < 0 ? content.left + 40 : content.right - 40;
      pts.push([from, y + 3], [(from + to) / 2, y - 5], [to, y + 2]);
      if (i < parts.length - 2) {
        // Down the side of the next section. Each bend's shape depends on the points either side of it,
        // so in a very long section (every lifer, a long trip) one point far down would pull the curves
        // near the title out of shape. Instead: reach the side near the top, as on a short page, then
        // follow the margin down with a gentle bend every 500 px or so.
        const next = parts[i + 1], tall = next.bottom - next.top;
        const stop = [out(dir), next.top + Math.min(tall * 0.45, 260)];
        pts.push(stop);
        sideStops.push(stop);
        const legs = Math.floor((next.bottom - 220 - stop[1]) / 500);
        for (let k = 1; k <= legs; k++) {
          const y2 = stop[1] + (next.bottom - 220 - stop[1]) * k / (legs + 1);
          pts.push([clampX(out(dir) + dir * (k % 2 ? 9 : -9)), y2]);
        }
      }
      dir = -dir;
    }

    // 3. The end: X marks the spot, in the open space above the footer. From the side the route came down, it sweeps in
    //    to the middle in one curve and stops there, on every screen (it used to run on round the footer: through its
    //    words on a phone, in a long flat line beneath it on a computer, its X half under the tab bar)
    const foot = parts[parts.length - 1], pager = $('#section-pager');
    const side = dir;                                         // the side the route came down: 1 right, -1 left
    const above = Math.max(parts[parts.length - 2].bottom, pager && pager.offsetParent ? box(pager).bottom : 0);
    const endY = Math.max(above + 34, foot.top + 40), mx = W / 2;
    // The last turn is one curve of its own, not more points on the route: down the side, then a single bend to the X
    const ox = out(side), y1 = above - Math.min(110, (above - parts[parts.length - 2].top) * 0.35);
    pts.push([ox, y1]);
    const turn = ' C' + [[ox, endY + 14], [mx + (ox - mx) * 0.55, endY + 12], [mx + side * 22, endY]].map(q => q.map(v => v.toFixed(1)).join(',')).join(' ');
    icons.push(['x', mx, endY]);
    if (sideStops.length >= 2 && marginRoom >= 60) {          // forest and lake at bends, if they fit beside the sections
      const f = sideStops[Math.floor((sideStops.length - 1) / 2)];
      const l = sideStops[sideStops.length - 1];
      icons.push(['forest', f[0], f[1]], ['lake', l[0], l[1]]);
    }

    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.style.height = H + 'px';
    // Each icon is drawn twice: first a slightly fatter "halo" in the paper colour (hides the
    // route behind it, so the icon looks solid), then the icon itself.
    const s = ICON_SCALE, half = 12 * s;
    const place = ([name, x, y]) => {
      const ic = ICONS[name];
      const cx = Math.max(half + 2, Math.min(W - half - 2, x));          // keep icons on screen
      return 'translate(' + Math.round(cx - ic.ax * s) + ',' + Math.round(y - ic.ay * s) + ') scale(' + s + ')';
    };
    svg.innerHTML = '<path class="route" d="' + smoothPath(pts) + turn + '"/>' +
      icons.map(ic =>
        '<g transform="' + place(ic) + '">' +
          '<g class="halo">' + ICONS[ic[0]].art + '</g>' +
          '<g class="icon" stroke="#5e574b" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">' + ICONS[ic[0]].art + '</g>' +
        '</g>'
      ).join('');
  }

  // Redraw whenever the layout can change: first load, fonts arriving, new data, resizing
  let trailFrame = 0;
  const redrawTrail = () => { cancelAnimationFrame(trailFrame); trailFrame = requestAnimationFrame(() => { drawTrail(); drawScatter(); }); };
  // The footer's folds: one open at a time (the name attribute does this in newer browsers), and the route moves to fit
  const folds = [...document.querySelectorAll('.colophon-folds > details')];
  folds.forEach(d => d.addEventListener('toggle', () => {
    if (d.open) folds.forEach(o => { if (o !== d) o.open = false; });
    redrawTrail();
  }));
  // "Privacy and your data" (and "What's shared?") buttons anywhere open that fold and bring it into view
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-fold]');
    if (!b) return;
    const d = document.getElementById(b.dataset.fold);
    if (!d) return;
    d.open = true;
    d.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    d.querySelector('summary').focus({ preventScroll: true });
  });

  // ---------- Decoration: your latest lifers' stickers, scattered in the margins ----------
  // Like stickers in a field notebook: the newest lifers, tilted, in the empty space either side
  // of the page. Only where there is room (wide screens), never over the content. A seeded random
  // number generator keeps each bird in the same place every time the page is redrawn.
  // Where the stickers go. The places are fixed (the birds in them are random each load):
  // up to 28 down the page, plus set places around the title card and the footer. Each place is the
  // centre of a sticker: x from the page's centre (c) or across a margin (left/right, 0 = by the
  // page, 1 = the window edge); y in pixels below the top of the title card (or the footer).
  // "in" and "out" keep a sticker inside or outside the dotted route.
  const SCATTER_BODY = 28;
  const HEAD_PLACES = [
    { c: -265, y: 80, where: 'in' },          // beside the heading, left
    { c: -305, y: 280, where: 'in' },         // by the buttons, left
    { left: 0.45, y: 255, where: 'out' },     // left margin
    { left: 0.35, y: 455, where: 'any' },     // left margin, lower
    { c: 315, y: 80, where: 'in' },           // beside the heading, right
    { c: 290, y: 300, where: 'in' },          // by the buttons, right, inside the route
    { right: 0.55, y: 350, where: 'out' },    // right margin, outside the route
  ];
  const FOOT_PLACES = [{ left: 0.5, y: 40, where: 'any' }, { right: 0.5, y: 95, where: 'any' }];
  const SCATTER_ALL = SCATTER_BODY + HEAD_PLACES.length + FOOT_PLACES.length;
  // Once a sticker has popped in, drop the animation so hovering can straighten it
  $('#lifer-scatter').addEventListener('animationend', e => e.target.classList.remove('pop'));
  let scatterKey = '';
  const scatterEls = new Map();          // place -> its sticker on the page
  let scatterHint = '';
  function clearScatter() { $('#lifer-scatter').innerHTML = ''; scatterEls.clear(); scatterKey = ''; scatterHint = ''; }
  // A fresh random choice of birds each time a file is shown (their places stay the same);
  // kept while it's on screen, so resizing the window doesn't reshuffle them.
  let scatterPick = null;                // { text, birds }
  function seeded(text) {
    let h = 2166136261;
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  }
  function drawScatter() {
    const box = $('#lifer-scatter');
    if (!current || !stickers || $('#dashboard').hidden) { clearScatter(); $('#sticker-controls').hidden = true; return; }
    // The switch and Shuffle only where there's room for stickers (set first: it changes the title card's height)
    const roomy = document.documentElement.clientWidth >= 760;           // the same rule as the stickers themselves
    if ($('#sticker-controls').hidden === roomy) $('#sticker-controls').hidden = !roomy;
    // A new file, the other kind of bird, or Shuffle: pick again (a name fix keeps them)
    if (!scatterPick || scatterPick.text !== current.text || scatterPick.mode !== stickerMode) {
      const pool = stickerMode === 'all'
        ? checklist.species.filter(sp => !sp.extinct && stickerFor_(sp, stickers))       // any living bird with a sticker
        : current.d.lifers.filter(l => stickerFor_(checklist.species[l.i], stickers));
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }   // shuffle
      scatterPick = { text: current.text, mode: stickerMode, birds: pool.slice(0, SCATTER_ALL) };
      clearScatter();                                            // new birds: let them pop in
    }
    const birds = scatterPick.birds;
    const main = $('main').getBoundingClientRect(), top = $('.masthead').getBoundingClientRect().top + scrollY;
    // Where the sections start: the foot of the title area, which is the same on every page. (Not the top of
    // #dashboard: a section's own top margin can show through it, a few px different on Home, and that was enough
    // to nudge the stickers beside the title each time you went Home and back.)
    const headBottom = $('#dashboard').hidden ? $('#dashboard').getBoundingClientRect().top + scrollY : $('.masthead').getBoundingClientRect().bottom + scrollY;
    const footTop = $('.colophon').getBoundingClientRect().top + scrollY;
    const pageBottom = document.documentElement.scrollHeight;
    const left = main.left + 16, right = main.right - 16, width = document.documentElement.clientWidth;
    const gutter = Math.min(left, width - right) - 20;          // room either side of the page
    const key = birds.map(b => b.sci).join() + '|' + Math.round(width) + '|' + Math.round(left) + '|' + Math.round(footTop);   // (left: a map section's wider page)
    if (key === scatterKey) return;                              // nothing has moved
    const fresh = !scatterKey;                                   // first time: let them pop in
    scatterKey = key;
    // Stickers round the title and the footer only need open space there (each is checked to stay on
    // screen and off the words); the ones down the sides need a margin wide enough to hold them.
    // So: none on phones, title and footer ones on anything wider, and the side ones where there's room.
    if (width < 760 || !birds.length) { clearScatter(); return; }
    const margins = gutter >= 120;                                 // 140 px of margin each side, or the page wins (REDESIGN.md, Page width)
    const size = Math.min(124, Math.max(0, gutter) * 0.9);     // never wider than the margin

    // What a sticker mustn't cover: the words (not their full-width blocks), buttons, the route's icons
    const pageBox = r => ({ l: r.left, r: r.right, t: r.top + scrollY, b: r.bottom + scrollY });
    const textBox = el => { const rg = document.createRange(); rg.selectNodeContents(el); return pageBox(rg.getBoundingClientRect()); };
    const blocked = [];
    [...document.querySelectorAll('.masthead > *, .colophon > *')].filter(el => el.offsetParent && !el.hidden).forEach(el => {
      if (el.id === 'controls') [...el.children, ...el.querySelectorAll('.binoculars')].forEach(c => blocked.push(pageBox(c.getBoundingClientRect())));
      else if (el.tagName === 'DETAILS') blocked.push(el.open ? pageBox(el.getBoundingClientRect()) : textBox(el.querySelector('summary')));
      else if (el.textContent.trim()) blocked.push(textBox(el));
    });
    document.querySelectorAll('#trail > g').forEach(g => blocked.push(pageBox(g.getBoundingClientRect())));
    // …nor anything in the page itself: with the title folded down, the stickers placed around it would
    // otherwise reach the sections below
    blocked.push({ l: main.left, r: main.right, t: headBottom, b: footTop });
    const placedBoxes = [];                                      // the stickers placed so far
    const clearOfStickers = (x, y, s, gap) => placedBoxes.every(o => x + s + gap < o.l || x - gap > o.r || y + s + gap < o.t || y - gap > o.b);
    const clear = (x, y, s, gap) => blocked.every(o => x + s + gap < o.l || x - gap > o.r || y + s + gap < o.t || y - gap > o.b);

    // The dotted route, as points on the page, to tell "inside the loop" from "outside it"
    const route = $('#trail .route'), routePts = [];
    if (route && route.getTotalLength) {
      const m = route.getScreenCTM(), len = route.getTotalLength();
      for (let d = 0; d <= len; d += 8) {
        const p = route.getPointAtLength(d).matrixTransform(m);
        routePts.push([p.x, p.y + scrollY]);
      }
    }
    const insideRoute = (cx, cy) => {
      const xs = routePts.filter(p => Math.abs(p[1] - cy) < 10).map(p => p[0]);
      return xs.some(x => x < cx) && xs.some(x => x > cx);     // the route on both sides of it
    };

    // A set place, turned into a spot on this screen. If it would touch text, an icon or another
    // sticker (or be on the wrong side of the route), the nearest clear spot is used instead,
    // searching outwards in rings. Always the same answer for the same layout.
    const placeSpot = (pl, s, y0) => {
      const cx = pl.c !== undefined ? width / 2 + pl.c
        : pl.left !== undefined ? left - 12 - (left - 24) * pl.left
          : right + 12 + (width - right - 24) * pl.right;
      const cy = y0 + pl.y;
      const edge = 6 + s * 0.14;                                  // room for its tilt, which makes it a little wider
      const ok = (x, y) => x >= edge && x + s <= width - edge && clear(x, y, s, 14) &&
        (pl.where === 'any' || insideRoute(x + s / 2, y + s / 2) === (pl.where === 'in'));
      for (let r = 0; r <= 180; r += 12) {
        const tries = r ? Math.max(8, Math.round(r / 4)) : 1;
        for (let a = 0; a < tries; a++) {
          const x = cx - s / 2 + r * Math.cos(2 * Math.PI * a / tries), y = cy - s / 2 + r * Math.sin(2 * Math.PI * a / tries);
          if (ok(x, y)) { blocked.push({ l: x, r: x + s, t: y, b: y + s }); placedBoxes.push({ l: x, r: x + s, t: y, b: y + s }); return [x, y]; }
        }
      }
      return null;                                                 // no room: leave this one out
    };

    // Down the page: alternating sides, with a random place, size and tilt in each slot. The slots are measured from the
    // top, not shared out over the page's height, so a page that grows or shrinks (a guess in a game, a longer list)
    // gains or loses stickers at its foot and all the others stay exactly where they are
    const nHead = HEAD_PLACES.length, nFoot = FOOT_PLACES.length;
    const step = size * 1.3;
    box.style.height = pageBottom + 'px';
    const headPlaced = [];                                       // where the title-card stickers landed, for the hint
    // The title's places first, then down the sides, then the footer's (which fit in around the rest)
    const order = birds.map((b, i) => i), isFoot = i => i >= nHead && i < nHead + nFoot;
    const spots = new Map();                                     // place -> where its sticker goes
    order.filter(i => !isFoot(i)).concat(order.filter(isFoot)).forEach(i => {
      const rnd = seeded('place ' + i);                           // the place's own numbers: the same every load
      const part = i < nHead ? 'head' : i < nHead + nFoot ? 'foot' : 'body';
      let x, y, s;
      if (part === 'body') {
        const k = i - nHead - nFoot, onLeft = k % 2 === 0;
        if (!margins) return;
        s = Math.round(size * (0.8 + rnd() * 0.2));
        const room = Math.max(0, gutter - s);
        x = onLeft ? left - 12 - s - rnd() * room : right + 12 + rnd() * room;
        y = headBottom + step * (k + 0.2 + rnd() * 0.6);
        if (y + s > footTop - 8) return;                           // the page ends above here
        // Clear of the stickers already placed (the title's can reach down into the margins when the title area is
        // tall): nudged up or down within its own slot, else left out. (Tucking a little over the page's edge is fine.)
        if (!clearOfStickers(x, y, s, 10)) {
          const lo = headBottom + step * k, hi = Math.min(headBottom + step * (k + 1), footTop - s);
          let spot = null;
          for (let d = 12; d <= step && !spot; d += 12) for (const yy of [y + d, y - d]) if (yy >= lo && yy <= hi && clearOfStickers(x, yy, s, 10)) { spot = yy; break; }
          if (spot === null) return;
          y = spot;
        }
        blocked.push({ l: x, r: x + s, t: y, b: y + s });
        placedBoxes.push({ l: x, r: x + s, t: y, b: y + s });
      } else {
        // By the title and the footer they aren't squeezed into a margin, so they keep a steady size
        s = Math.round(76 + rnd() * 22);
        const spot = part === 'head' ? placeSpot(HEAD_PLACES[i], s, top) : placeSpot(FOOT_PLACES[i - nHead], s, footTop);
        if (!spot) return;
        [x, y] = spot;
        if (part === 'head') headPlaced.push({ x, y, s });
      }
      const turn = Math.round((rnd() * 2 - 1) * 14);
      spots.set(i, { x: Math.round(x), y: Math.round(y), s, turn });
    });
    // Each place keeps its own sticker on the page for as long as its bird is the same, only moved if it must be. (They
    // used to be taken off and made again whenever the page's height changed, so they flashed at every guess in a game.)
    birds.forEach((b, i) => {
      const at = spots.get(i);
      let el = scatterEls.get(i);
      if (el && el.dataset.sci !== b.sci) { el.remove(); scatterEls.delete(i); el = null; }
      if (!at) { if (el) el.hidden = true; return; }
      if (!el) {
        // A button that opens the bird's fact file. Out of the tab order: the lifer list has the same birds for keyboards.
        el = document.createElement('button');
        el.type = 'button'; el.className = 'scatter-sticker bird-link' + (fresh ? ' pop' : ''); el.dataset.sci = b.sci; el.tabIndex = -1; el.title = b.common;
        el.style.animationDelay = (i * 60) + 'ms';
        el.innerHTML = '<img src="' + esc(stickerFor_(checklist.species[b.i], stickers).thumb) + '" alt="">';
        scatterEls.set(i, el);
        box.append(el);
      }
      // (a few pixels' difference, as between Home and a section, isn't worth a move)
      if (!el.hidden && el.style.top && !isFoot(i) && Math.abs(parseFloat(el.style.top) - at.y) <= 12 && Math.abs(parseFloat(el.style.left) - at.x) <= 12) return;
      el.hidden = false;
      el.style.left = at.x + 'px'; el.style.top = at.y + 'px'; el.style.width = el.style.height = at.s + 'px';
      el.style.setProperty('--turn', at.turn + 'deg');
    });
    const hint = stickerHint(headPlaced, routePts, clear, width);
    if (hint !== scatterHint || !box.querySelector('.sticker-hint')) {
      box.querySelectorAll('.sticker-hint, .sticker-hint-arrow').forEach(h => h.remove());
      box.insertAdjacentHTML('beforeend', hint);
      scatterHint = hint;
    }
  }

  // A hint that the stickers can be clicked: "click me" and a dotted arrow pointing at the
  // leftmost sticker by the title (where eyes usually land first). The label goes on whichever
  // side of the bird is clear of text, other stickers and the dotted route. Shown every time the
  // page loads, until a sticker is clicked on that page. (Remembering the click for good, and then
  // for the browser tab, both made it look as if it had stopped working.)
  let hintDone = false;
  function stickerHint(placed, routePts, clear, width) {
    if (!placed.length || hintDone) return '';
    const p = placed.reduce((a, b) => (b.x < a.x ? b : a));
    const cx = p.x + p.s / 2, cy = p.y + p.s / 2, W = 74, H = 24;      // the bird's centre; the label's size
    const awayFromRoute = (x, y) => routePts.every(([rx, ry]) => Math.hypot(rx - x, ry - y) > 14);
    // Where the label could go, nearest first: below, below-right, right, above, below-left
    const options = [[cx - W / 2, p.y + p.s + 34], [p.x + p.s * 0.75, p.y + p.s + 26], [p.x + p.s + 30, cy - H / 2],
      [cx - W / 2, p.y - H - 34], [p.x - W - 6, p.y + p.s + 26]];
    for (const [lx, ly] of options) {
      if (lx < 6 || lx + W > width - 6 || !clear(lx, ly, Math.max(W, H), 6)) continue;
      // The arrow: from the label's nearest edge to just outside the bird, bowed a little
      const ax = Math.max(lx, Math.min(lx + W, cx)), ay = ly + H / 2 < cy ? ly + H : ly + H / 2 > cy + p.s / 2 ? ly : ly + H / 2;
      const d = Math.hypot(cx - ax, cy - ay), ux = (cx - ax) / d, uy = (cy - ay) / d;
      const bx = cx - ux * p.s * 0.48, by = cy - uy * p.s * 0.48;      // stop at the bird's edge
      const mx = (ax + bx) / 2 - uy * 12, my = (ay + by) / 2 + ux * 12;
      const label = [[lx, ly], [lx + W, ly], [lx, ly + H], [lx + W, ly + H], [lx + W / 2, ly + H / 2]];
      const arrow = [0.25, 0.5, 0.75, 1].map(t => [(1 - t) ** 2 * ax + 2 * (1 - t) * t * mx + t * t * bx, (1 - t) ** 2 * ay + 2 * (1 - t) * t * my + t * t * by]);
      if (!label.concat(arrow).every(([x, y]) => awayFromRoute(x, y))) continue;   // keep off the red dotted line
      // Arrowhead: two short strokes back from the tip
      const hx = bx - mx, hy = by - my, hl = Math.hypot(hx, hy) || 1;
      const head = [28, -28].map(deg => {
        const r = deg * Math.PI / 180, vx = -hx / hl, vy = -hy / hl;
        return 'M' + bx.toFixed(1) + ' ' + by.toFixed(1) + 'l' + (8 * (vx * Math.cos(r) - vy * Math.sin(r))).toFixed(1) + ' ' + (8 * (vx * Math.sin(r) + vy * Math.cos(r))).toFixed(1);
      }).join('');
      return '<svg class="sticker-hint-arrow" aria-hidden="true" style="left:0;top:0" width="1" height="1">' +
          '<path class="hint-line" d="M' + ax.toFixed(1) + ' ' + ay.toFixed(1) + 'Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + bx.toFixed(1) + ' ' + by.toFixed(1) + '"/>' +
          '<path class="hint-head" d="' + head + '"/></svg>' +
        '<div class="sticker-hint" style="left:' + Math.round(lx) + 'px;top:' + Math.round(ly) + 'px;width:' + W + 'px;height:' + H + 'px">click me</div>';
    }
    return '';                                                       // nowhere clear: no hint
  }
  $('#lifer-scatter').addEventListener('click', e => {
    if (!e.target.closest('.scatter-sticker')) return;
    hintDone = true;                                                 // until the page is loaded again
    document.querySelectorAll('#lifer-scatter .sticker-hint, #lifer-scatter .sticker-hint-arrow').forEach(h => h.remove());
  });
  // Stickers of: your lifers or all birds (remembered in this browser), and Shuffle
  const STICKER_MODE_KEY = 'lifelist.stickerMode';
  let stickerMode = 'lifers';
  try { if (localStorage.getItem(STICKER_MODE_KEY) === 'all') stickerMode = 'all'; } catch (e) { /* not remembered */ }
  function showStickerMode() {
    $('#sticker-controls .mode-switch').dataset.mode = stickerMode;
    $('#sticker-controls .mode-switch').querySelectorAll('button').forEach(b => {
      b.setAttribute('aria-checked', String(b.dataset.mode === stickerMode));
      b.tabIndex = b.dataset.mode === stickerMode ? 0 : -1;        // one tab stop; arrow keys switch
    });
  }
  function setStickerMode(mode) {
    stickerMode = mode;
    try { localStorage.setItem(STICKER_MODE_KEY, mode); } catch (e) { /* not remembered */ }
    showStickerMode();
    drawScatter();                                               // a different kind of bird: picks again
  }
  showStickerMode();
  $('#sticker-controls .mode-switch').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (b && b.dataset.mode !== stickerMode) setStickerMode(b.dataset.mode);
  });
  $('#sticker-controls .mode-switch').addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    setStickerMode(stickerMode === 'all' ? 'lifers' : 'all');
    $('#sticker-controls .mode-switch [data-mode="' + stickerMode + '"]').focus();
  });
  $('#sticker-shuffle').addEventListener('click', () => { scatterPick = null; drawScatter(); });

  addEventListener('resize', redrawTrail);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawTrail);
