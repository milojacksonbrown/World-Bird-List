  // ===== Part: the bird wheel, in Families. (docs/js/app/67-wheel.js) =====
  // Every bird family on one wheel: big groups in the middle ring, their orders, then the families round the edge,
  // in the order the family tree (the Open Tree of Life) puts them, so neighbouring slices are relatives. Each slice
  // fills with colour as you see more of it. Tap a slice to zoom in; a family lists its birds. The data and the rules
  // are in docs/js/birdgames.js (wheelData_); the family tree is loaded by Field notes' loadTree.
  let wheelFocus = 'birds';             // the slice zoomed into (a key from wheelData_)
  let wheelFamily = '';                 // a family whose birds are listed beside the wheel
  const WHEEL_HUES = [28, 200, 340, 265, 95, 45, 185, 5, 150, 310, 220];

  /** A slice of a ring, as an SVG path: from angle a0 to a1 (radians, clockwise from the top), radii r0 to r1. */
  function wheelArc(a0, a1, r0, r1) {
    const p = (a, r) => (260 + r * Math.sin(a)).toFixed(1) + ' ' + (260 - r * Math.cos(a)).toFixed(1), big = a1 - a0 > Math.PI ? 1 : 0;
    // A whole ring (one slice all the way round): two half circles each way, as an arc can't start and end at one point
    if (a1 - a0 >= Math.PI * 2 - 1e-3) {
      return 'M' + p(0, r1) + 'A' + r1 + ' ' + r1 + ' 0 1 1 ' + p(Math.PI, r1) + 'A' + r1 + ' ' + r1 + ' 0 1 1 ' + p(0, r1) + 'Z' +
        'M' + p(0, r0) + 'A' + r0 + ' ' + r0 + ' 0 1 0 ' + p(Math.PI, r0) + 'A' + r0 + ' ' + r0 + ' 0 1 0 ' + p(0, r0) + 'Z';
    }
    return 'M' + p(a0, r1) + 'A' + r1 + ' ' + r1 + ' 0 ' + big + ' 1 ' + p(a1, r1) + 'L' + p(a1, r0) + 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + p(a0, r0) + 'Z';
  }
  /** A slice's colour: its group's hue, paler the less of it you've seen. */
  const wheelFill = (hue, node) => { const share = node.species ? node.seen / node.species : 0; return 'hsl(' + hue + ', ' + (share ? 48 : 22) + '%, ' + (93 - 45 * Math.sqrt(share)).toFixed(0) + '%)'; };
  /** How much of the wheel a slice takes: its families' species, gently evened out (the songbirds would fill half of it otherwise). */
  const wheelWeight = n => (n.level === 'family' ? Math.sqrt(n.species) : n.children.reduce((t, c) => t + wheelWeight(c), 0));

  async function drawWheel() {
    const box = $('#bird-wheel');
    if (!box || !current) return;
    await loadTree();
    if (!treeIdx) { box.innerHTML = '<p class="ai-note">The family tree couldn\'t be fetched just now. Try again in a moment.</p>'; return; }
    const root = wheelData_(treeIdx, checklist, new Set(current.d.lifers.map(l => l.i)));
    const all = [], hueOf = new Map();
    const walk = (n, up, hue) => { n.up = up; n.hue = hue; all.push(n); (n.children || []).forEach((c, k) => walk(c, n, up ? hue : WHEEL_HUES[k % WHEEL_HUES.length])); };
    walk(root, null, 0);
    root.children.forEach(g => hueOf.set(g.key, g.hue));
    const focus = all.find(n => n.key === wheelFocus) || root;
    // The rings below the slice zoomed into: up to three
    const rings = [], r0 = 78, width = focus.level === 'root' ? 58 : focus.level === 'group' ? 80 : 150;
    const lay = (n, a0, a1, depth) => {
      if (depth > 0) rings.push({ n, a0, a1, depth });
      if (!n.children || depth >= 3) return;
      // The big groups share the whole wheel more evenly still (the songbirds are well over half the families)
      const weigh = c => (c.level === 'group' ? Math.sqrt(c.species) : wheelWeight(c));
      const total = n.children.reduce((t, c) => t + weigh(c), 0);
      let a = a0;
      n.children.forEach(c => { const span = (a1 - a0) * weigh(c) / total; lay(c, a, a + span, depth + 1); a += span; });
    };
    lay(focus, 0, Math.PI * 2, 0);
    // Names on the slices only where the whole name fits, curved along the slice (upright on the lower half); every
    // slice is named in the middle when pointed at or tabbed to, and in the list beside the wheel
    const defs = [];
    const slices = rings.map(({ n, a0, a1, depth }, k) => {
      const ri = r0 + (depth - 1) * width, ro = ri + width - 2, mid = (a0 + a1) / 2, rm = (ri + ro) / 2;
      const full = n.level === 'order' ? n.name.charAt(0).toUpperCase() + n.name.slice(1) : n.name;
      const short = full.split(/,| and /)[0].trim();
      const room = (a1 - a0) * rm - 12, fits = t => t.length * 6.4 <= room;
      const words = fits(full) ? full : short !== full && short.length >= 4 && fits(short) ? short : '';
      let label = '';
      if (words && (a1 - a0) < Math.PI * 1.9) {
        const lower = mid > Math.PI / 2 && mid < Math.PI * 1.5, p = a => (260 + rm * Math.sin(a)).toFixed(1) + ' ' + (260 - rm * Math.cos(a)).toFixed(1);
        defs.push('<path id="wl' + k + '" d="M' + (lower ? p(a1) + 'A' + rm + ' ' + rm + ' 0 0 0 ' + p(a0) : p(a0) + 'A' + rm + ' ' + rm + ' 0 0 1 ' + p(a1)) + '"/>');
        label = '<text dy="4"><textPath href="#wl' + k + '" startOffset="50%" text-anchor="middle">' + esc(words) + '</textPath></text>';
      }
      const said = n.name + (n.latin && n.level !== 'group' ? ' (' + n.latin + ')' : '') + ': ' + n.seen + ' of ' + n.species + ' species seen';
      return '<path class="wheel-slice' + (n.key === wheelFamily ? ' on' : '') + '" d="' + wheelArc(a0, a1, ri, ro) + '" fill="' + wheelFill(n.hue, n) + '" tabindex="0" role="button" data-wheel="' + esc(n.key) + '" ' +
        'data-name="' + esc(full) + '" data-n="' + esc(num(n.seen) + ' of ' + num(n.species)) + '" aria-label="' + esc(said) + '"></path>' + label;
    }).join('');
    const share = focus.species ? Math.round(focus.seen / focus.species * 100) : 0;
    const centreName = focus.level === 'order' ? focus.name.charAt(0).toUpperCase() + focus.name.slice(1) : focus.name;
    const centre = '<circle cx="260" cy="260" r="' + (r0 - 4) + '" class="wheel-centre"' + (focus.up ? ' tabindex="0" role="button" data-wheel-out aria-label="Zoom out"' : '') + '/>' +
      '<text x="260" y="' + (focus.up ? 246 : 252) + '" text-anchor="middle" class="wheel-centre-name" data-default="' + esc(centreName) + '">' + esc(centreName.length > 20 ? centreName.split(/,| and /)[0] : centreName) + '</text>' +
      '<text x="260" y="' + (focus.up ? 266 : 272) + '" text-anchor="middle" class="wheel-centre-n" data-default="' + esc(num(focus.seen) + ' of ' + num(focus.species) + ' · ' + share + '%') + '">' + num(focus.seen) + ' of ' + num(focus.species) + ' · ' + share + '%</text>' +
      (focus.up ? '<text x="260" y="286" text-anchor="middle" class="wheel-centre-out">← zoom out</text>' : '');
    // Surprising relatives: only those in what's on the wheel now (zoomed into, or the family picked)
    const fam = wheelFamily && all.find(n => n.key === wheelFamily);
    const under = n => (n.level === 'family' ? [n.key] : (n.children || []).flatMap(under));
    const here = new Set(fam ? [fam.key] : focus.level === 'root' ? [] : under(focus));
    const surprises = WHEEL_SURPRISES_.filter(([k]) => here.has(k));
    const surpriseCard = surprises.length ? '<div class="wheel-surprise"><strong>Surprising relatives</strong>' + surprises.map(([, t]) => '<p>' + esc(t) + '</p>').join('') + '</div>' : '';
    let info;
    if (fam) {
      const birds = checklist.species.filter(sp => sp.family === fam.key && !sp.extinct), seen = new Set(current.d.lifers.map(l => l.i));
      const mine = birds.filter(sp => seen.has(sp.i)).map(sp => sp.i), notYet = birds.filter(sp => !seen.has(sp.i));
      // Its nearest relatives: the families that branch off closest; where those are whole orders (as the songbirds and
      // parrots are, for falcons), the orders are named instead
      const near = (() => { const t = treeIdx.tip.get(fam.key); return t === undefined ? [] : treeIdx.tips[treeIdx.parent[t]].filter(f => f !== fam.key); })();
      const orderOfFam = f => (all.find(n => n.key === f) || {}).order;
      const nearOrders = [...new Set(near.map(orderOfFam))].filter(o => o && o !== fam.order);
      const rel = nearOrders.length && near.length > 3 ? nearOrders.slice(0, 3).map(o => NOTES_ORDER_EN_[o] || o) : near.slice(0, 3).map(f => (all.find(n => n.key === f) || { name: f }).name);
      info = '<h4>' + esc(fam.name) + ' <i>' + esc(fam.latin) + '</i></h4>' +
        '<p>' + (mine.length ? 'You\'ve seen ' + num(mine.length) + ' of its ' + num(fam.species) + ' species:' : 'None of its ' + num(fam.species) + ' species seen yet.') + '</p>' +
        (mine.length ? birdWall(mine) : '') +
        (rel.length ? '<p class="wheel-rel">Closest relatives: ' + esc(gamesList_(rel)) + '.</p>' : '') + surpriseCard +
        (notYet.length ? '<details class="wheel-notyet"><summary>Still to see: ' + num(notYet.length) + '</summary><ul class="wheel-birds">' +
          notYet.slice(0, 80).map(sp => '<li>' + birdButton(sp.sci, esc(sp.common)) + '</li>').join('') +
          (notYet.length > 80 ? '<li class="ai-note">… and ' + num(notYet.length - 80) + ' more</li>' : '') + '</ul></details>' : '') +
        '<p><button type="button" class="text-button" data-wheel-close>Back to ' + esc(centreName) + '</button></p>';
    } else {
      const kids = (focus.children || []).slice().sort((a, b) => b.species - a.species);
      info = '<h4>' + esc(centreName) + (focus.latin && focus.level !== 'root' && focus.level !== 'group' ? ' <i>' + esc(focus.latin) + '</i>' : '') + '</h4>' +
        '<p class="ai-note">' + (focus.level === 'root'
          ? 'Every bird family, arranged as the family tree arranges them: neighbouring slices are relatives. The middle ring is eleven big groups, then their orders, then the families round the edge. The more of a slice you\'ve seen, the deeper its colour. Point at a slice to see its name in the middle; tap it to zoom in.'
          : 'Tap a slice (or a name below) to zoom in; a family shows the birds you\'ve seen in it. Tap the middle to zoom out.') + '</p>' + surpriseCard +
        '<ul class="wheel-kids">' + kids.map(c => '<li><button type="button" class="text-button" data-wheel="' + esc(c.key) + '">' + esc(c.level === 'order' ? c.name.charAt(0).toUpperCase() + c.name.slice(1) : c.name) + '</button> <span class="ai-note">' + num(c.seen) + ' of ' + num(c.species) + '</span></li>').join('') + '</ul>';
    }
    box.innerHTML = '<div class="wheel-wrap"><svg class="wheel" viewBox="0 0 520 520" role="group" aria-label="' + esc('The bird wheel: ' + centreName) + '"><defs>' + defs.join('') + '</defs>' + slices + centre + '</svg>' +
      '<div class="wheel-info" aria-live="polite">' + info + '</div></div>' +
      '<p class="ai-note wheel-source">The family tree: the Open Tree of Life\'s synthesis of published studies (opentree16.1, CC0), one species for each AviList family. Slices are sized by each family\'s number of species, evened out so the smallest can still be seen.</p>';
    // The middle names whatever slice is pointed at or tabbed to
    const svg = box.querySelector('.wheel'), cName = svg.querySelector('.wheel-centre-name'), cN = svg.querySelector('.wheel-centre-n');
    const show = el => { const t = el && el.dataset.name; cName.textContent = t ? (t.length > 22 ? t.split(/,| and /)[0] : t) : cName.dataset.default.length > 20 ? cName.dataset.default.split(/,| and /)[0] : cName.dataset.default; cN.textContent = t ? el.dataset.n : cN.dataset.default; };
    ['mouseover', 'focusin'].forEach(ev => svg.addEventListener(ev, e => show(e.target.closest('.wheel-slice'))));
    ['mouseleave', 'focusout'].forEach(ev => svg.addEventListener(ev, () => show(null)));
  }

  $('#count-detail').addEventListener('click', e => {
    const more = e.target.closest('#bird-wheel [data-wall-more]');
    if (more) { const wall = more.previousElementSibling; wall.classList.add('all'); more.remove(); return; }
    const go = e.target.closest('[data-wheel]'), out = e.target.closest('[data-wheel-out]'), find = e.target.closest('[data-wheel-find]'), close = e.target.closest('[data-wheel-close]');
    if (!go && !out && !find && !close) return;
    if (go) {
      const key = go.dataset.wheel;
      if (key.startsWith('order:') || key.startsWith('group:')) { wheelFocus = key; wheelFamily = ''; }
      else {                                                             // a family: zoomed to its order, its birds beside the wheel
        wheelFamily = key;
        const sp = checklist.species.find(x => x.family === key);
        if (sp) {
          // (an order with only this family would be one plain ring: its group instead, so it's seen among its neighbours)
          const alone = new Set(checklist.species.filter(x => x.order === sp.order).map(x => x.family)).size === 1;
          const g = WHEEL_GROUPS_.find(([, o]) => o.includes(sp.order));
          wheelFocus = alone && g ? 'group:' + g[0] : 'order:' + sp.order;
        }
      }
    } else if (out) {
      wheelFamily = '';
      wheelFocus = wheelFocus.startsWith('order:') ? (() => { const sp = checklist.species.find(x => 'order:' + x.order === wheelFocus); const g = sp && WHEEL_GROUPS_.find(([, o]) => o.includes(sp.order)); return g ? 'group:' + g[0] : 'birds'; })() : 'birds';
    } else if (find) {
      // A surprising relative: zoom to its order, the family picked
      const sp = checklist.species.find(x => x.family === find.dataset.wheelFind);
      if (sp) { wheelFocus = 'order:' + sp.order; wheelFamily = sp.family; }
      const g = sp && WHEEL_GROUPS_.find(([, o]) => o.includes(sp.order));
      if (g && g[1].length > 1) wheelFocus = 'group:' + g[0];           // (its group, so its relatives show too)
    } else wheelFamily = '';
    drawWheel().then(() => { const el = $('#bird-wheel [data-wheel="' + (wheelFamily || wheelFocus) + '"]'); if (el && e.detail === 0) el.focus(); });
  });
  // Slices are buttons for the keyboard too
  $('#count-detail').addEventListener('keydown', e => {
    const el = e.target.closest && e.target.closest('#bird-wheel [data-wheel], #bird-wheel [data-wheel-out]');
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  });
