// The Hide, a test of one habitat: from inside the hide, pick up the binoculars to look out, spot a bird while it's in
// the clear, and name it. Come back in for the guidebook, or a snack. Ten birds and a vagrant, five minutes, the same for everyone each day.
// Nothing is sent; your notebook is kept on this device (notebook.js). For testing: ?day=2026-12-25 plays another day, ?place=forest a habitat, ?at=200 starts
// that many seconds in, ?fps shows how smooth it is.
(function () {
  'use strict';
  const { WATCH, SNACKS, POINTS, plan, habitatOn, whereIs, worth, vagrantAt, offer } = HideDay, $ = s => document.querySelector(s);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // The full-size stickers' home, as in ../data/stickers.json (a test keeps them the same)
  const CDN = 'https://cdn.jsdelivr.net/gh/alchaincyf/huashu-bird-sticker@3b42ef839501b93166e578075c4ea97adb4c4fa5/stickers/';
  const file = b => b.sci.replace(' ', '_') + '.webp', small = b => '../stickers/' + file(b);
  const box = $('#view'), canvas = $('#scene'), pen = canvas.getContext('2d'), card = $('#card'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const asked = new URLSearchParams(location.search), now = new Date(), two = n => String(n).padStart(2, '0');
  const today = /^\d{4}-\d\d-\d\d$/.test(asked.get('day') || '') ? asked.get('day') : now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  // The habitats take turns by the day (?place=forest to choose one, for testing)
  const HABITATS = [HideWetland, HideForest, HideJungle, HideCoast, HideGrassland], picked = HABITATS.find(h => h.id === asked.get('place')), { habitat, turn } = picked ? { habitat: picked } : habitatOn(today, HABITATS);
  const day = plan(today, habitat, turn), everyone = day.birds.concat(day.vagrant), view = createHideView(day.place, everyone), look = view.look;

  // `inside`: in the hide, with the scene beyond the slot; `until`: when the watch ends, later if you've had a snack; `pending`: the
  // bird you've spotted and not yet named, with its close-up
  let hide = null, inside = true, going = false, until = WATCH, pending = null, open = false, over = false, clock = Math.min(WATCH - 5, +asked.get('at') || 0), last = 0, cell = 1, points = 0, glasses = false, zoomTo = 1, speed = 0, held = 0, nudging = 0, pointer = null, flash = 0;
  const tried = new Map(), found = new Map(), frames = [];                   // each bird named: what it scored; and how long each frame took
  // The notebook, kept on this device. Only the day's first watch goes in it: once today has an entry, this watch is practice
  const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const notes = store ? HideNotebook.load(store) : { days: {} }, practice = HideNotebook.watched(notes, today), earlier = notes.days[today];
  /** Writes today's watch down as it stands: the birds named so far, and the points. (Not a practice one.) */
  const keep = () => { if (!practice && store) HideNotebook.save(store, HideNotebook.jot(notes, today, habitat.id, [...found.keys()], points)); };
  const say = t => { if ($('#say').textContent !== t) $('#say').textContent = t; };
  const time = s => Math.floor(s / 60) + ':' + two(Math.floor(s % 60));
  /** The time left: the dial turned to it, the hide's walls dimmed to match, and in the last half minute the seconds. */
  let told = '';
  function tell() {
    const left = time(Math.ceil(until - clock)), gone = clock / until, low = until - clock <= 30;
    if (told === left) return;
    told = left;
    const face = HideLight.dial(gone);
    face.setAttribute('aria-hidden', 'true');
    $('#clock').replaceChildren(...(low ? [String(Math.ceil(until - clock))] : []), face);
    $('#clock').setAttribute('aria-label', 'Time left: ' + left);
    const t = HideLight.tint(gone);
    $('#shutter').style.filter = t[2] === 1 ? '' : 'brightness(' + ((t[0] + t[1] + t[2]) / 3).toFixed(2) + ')';
  }
  const about = () => everyone.map(bird => ({ bird, at: whereIs(day, bird, clock) })).filter(b => b.at);

  // ---------- Drawing ----------
  function fit() {
    const dpr = window.devicePixelRatio || 1, w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    const px = Math.max(1, Math.round(Math.max(h * dpr / 230, w * dpr / 420)));
    cell = px / dpr;
    view.resize(Math.ceil(w / cell), Math.ceil(h / cell));
    canvas.width = view.buffer.width; canvas.height = view.buffer.height;
    canvas.style.width = canvas.width * cell + 'px'; canvas.style.height = canvas.height * cell + 'px';
    if (hide) { hide.fit(cell); label(); }
  }
  /** The binoculars: two round eyepieces side by side, overlapping more on a narrow view. Everything else goes dark. */
  function eyepieces() {
    const W = canvas.width, H = canvas.height, lap = W > H * 1.25 ? 0.55 : 0.42, r = Math.min(H * 0.47, W * 0.485 / (1 + lap)), off = r * lap, a = Math.acos(lap);
    pen.save();
    pen.fillStyle = '#17150f';
    pen.beginPath(); pen.rect(0, 0, W, H);
    pen.moveTo(W / 2, H / 2 - Math.sin(a) * r); pen.arc(W / 2 - off, H / 2, r, -a, a, true); pen.arc(W / 2 + off, H / 2, r, Math.PI - a, Math.PI + a, true);
    pen.fill('evenodd');
    pen.restore();
    radius = r; apart = off;
  }
  let radius = 100, apart = 0;                            // an eyepiece's radius, and how far each is from the middle
  /** Is this point of the view inside either eyepiece (or `within` that much of one)? */
  const inEyepiece = (x, y, within) => Math.hypot(Math.max(0, Math.abs(x - canvas.width / 2) - apart), y - canvas.height / 2) < radius * within;
  function draw() {
    view.draw(clock, about());
    pen.imageSmoothingEnabled = false;
    pen.drawImage(view.buffer, 0, 0);
    const light = HideLight.tint(clock / until);
    if (light[2] < 1) {                                    // the evening, laid over the finished picture
      pen.globalCompositeOperation = 'multiply';
      pen.fillStyle = 'rgb(' + light.map(v => Math.round(v * 255)) + ')';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.globalCompositeOperation = 'source-over';
    }
    if (look.zoom > 1.6) {
      eyepieces();
      const x = Math.round(canvas.width / 2), y = Math.round(canvas.height / 2), g = Math.round(radius * 0.42);
      pen.fillStyle = 'rgba(251, 248, 241, 0.85)';         // the corners to get a bird inside
      for (const a of [-1, 1]) for (const b of [-1, 1]) { pen.fillRect(x + a * g - (a > 0 ? 7 : 0), y + b * g * 0.8, 8, 1); pen.fillRect(x + a * g, y + b * g * 0.8 - (b > 0 ? 7 : 0), 1, 8); }
    }
    if (flash > 0 && !still.matches) { pen.fillStyle = 'rgba(255, 255, 255, ' + flash * 0.8 + ')'; pen.fillRect(0, 0, canvas.width, canvas.height); }
  }
  function frame(at) {
    const gap = Math.min(100, at - last), s = gap / 1000;   // (away from the page, the clock waits)
    last = at;
    if (!open) view.prepare(6);
    if (open && !over && !helping) {                       // (reading How to play, the sun waits)
      clock = Math.min(until, clock + s);
      tell();
      if (clock >= until) finish('The light has gone.'); else rare(s);
    }
    // Looking round with the arrows, held: gathering speed, so a tap is a small step
    const across = nudging + (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0), down = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
    push = across || down ? Math.min(1, push + s * 2.5) : 0;
    if (across && !card.open) look.yaw += across * s * (glasses ? 0.22 : 0.8) * (0.35 + 0.65 * push);
    if (down && glasses && !card.open) look.pitch += down * s * view.F * 0.22 * (0.35 + 0.65 * push);
    if (!held && speed) { look.yaw += speed * gap; speed *= Math.pow(0.994, gap); if (Math.abs(speed) < 0.00001) speed = 0; }
    if (look.zoom !== zoomTo) { const k = still.matches ? 1 : Math.min(1, gap / 90); look.zoom += (zoomTo - look.zoom) * k; if (Math.abs(look.zoom - zoomTo) < 0.02) look.zoom = zoomTo; }
    flash = Math.max(0, flash - s * 4);
    if (open && !over && !card.open) { if (at - (frame.was || 0) < 1000) frames.push(at - frame.was); }
    frame.was = at;
    if (!over) draw();
    if (!$('#meter').hidden && frames.length % 20 === 1) $('#meter').textContent = smoothness();
    requestAnimationFrame(frame);
  }
  /** How smooth it's been. A slow frame is one that took over 1/30 s to come: a stutter you'd see. */
  function smoothness() {
    if (frames.length < 40) return 'too soon to say';
    const slow = frames.filter(f => f > 34).length;
    return Math.round(frames.length * 1000 / frames.reduce((a, b) => a + b, 0)) + ' frames a second, ' + Math.round(slow / frames.length * 1000) / 10 + '% slow, the slowest ' + Math.round(Math.max(...frames)) + ' ms';
  }

  // ---------- Looking ----------
  /** Raises the binoculars towards a direction (or straight ahead), or lowers them. */
  function raise(up, to) {
    glasses = up; zoomTo = up ? view.ZOOM : 1; speed = 0;
    if (up) { if (look.zoom === 1) look.zoom = 1.01; if (to) { look.yaw = to.yaw; look.pitch = to.pitch; } }
    $('#zoom-label').textContent = up ? 'Zoom out' : 'Zoom in';
    $('#zoom').classList.toggle('out', up);
    if (!inside) say(up ? 'Get a bird in the corners, then press Spot bird. Double tap to put the binoculars down.' : HINT);
  }
  const HINT = 'Look along the slot. Tap a bird, or point at it and zoom in, to raise your binoculars to it.';
  let from = null, push = 0, tapped = null;
  const keys = new Set();
  canvas.addEventListener('pointerdown', e => {
    if (!playing()) return;
    canvas.setPointerCapture(e.pointerId);
    from = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, at: e.timeStamp, moved: false };
    held = 1; speed = 0;
  });
  canvas.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
    if (!from || !from.moved && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 7) return;          // a tap wobbles a little
    from.moved = true;
    const k = 1 / cell / look.zoom, d = -(e.clientX - from.lx) * k / view.F * 1.25;
    look.yaw += d;
    if (glasses) look.pitch -= (e.clientY - from.ly) * k * 1.25;
    speed = speed * 0.6 + 0.4 * d / Math.max(1, e.timeStamp - from.at);
    from.lx = e.clientX; from.ly = e.clientY; from.at = e.timeStamp;
  });
  const letGo = e => {
    if (!from) return;
    const tap = !from.moved && e.type === 'pointerup';
    if (e.timeStamp - from.at > 80 || glasses) speed = 0;
    from = null; held = 0;
    if (!tap) return;
    const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / cell, y = (e.clientY - r.top) / cell;
    // Zoomed in, a second tap soon after the first, in about the same place, puts the binoculars down (the first tap, if it found
    // no bird, has only said so; if it found one, the card is open and this tap never reaches the view)
    const again = glasses && tapped && e.timeStamp - tapped.t < 350 && Math.hypot(e.clientX - tapped.x, e.clientY - tapped.y) < 40;
    tapped = glasses && !again ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : null;
    if (again) raise(false); else if (glasses) spot(x, y); else raise(true, view.aim(x, y));
  };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
  // The arrows turn for as long as they're held
  [['#left', -1], ['#right', 1]].forEach(([id, d]) => {
    const b = $(id), stop = () => { nudging = 0; };
    b.addEventListener('pointerdown', e => { if (open && !over) { b.setPointerCapture(e.pointerId); speed = 0; nudging = d; } });
    ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach(n => b.addEventListener(n, stop));
    b.addEventListener('click', e => { if (open && !over && !e.detail) look.yaw += d * (glasses ? 0.04 : 0.15); });       // pressed with a keyboard
    b.addEventListener('contextmenu', e => e.preventDefault());
  });
  const playing = () => open && !over && !card.open && !inside && !going;
  /** Zooms in with the binoculars (at whatever the mouse is pointing to, if it is), or back out. */
  function zoom(atPointer) {
    if (!playing()) return;
    if (glasses || !atPointer || !pointer) return raise(!glasses);
    const r = canvas.getBoundingClientRect();
    raise(true, view.aim((pointer.x - r.left) / cell, (pointer.y - r.top) / cell));
  }
  const trySpot = () => { if (!playing()) return; if (glasses) spot(); else say('Zoom in first, then spot.'); };
  // (After a click the keys go back to the view, so Space and Enter don't press the same button again)
  $('#zoom').addEventListener('click', e => { zoom(false); if (e.detail) canvas.focus({ preventScroll: true }); });
  $('#spot').addEventListener('click', e => { trySpot(); if (e.detail && !card.open) canvas.focus({ preventScroll: true }); });
  // A trackpad: two fingers look round, a pinch zooms (browsers send a pinch as a scroll with Ctrl held)
  let pinched = 0;
  canvas.addEventListener('wheel', e => {
    if (!playing()) return;
    e.preventDefault();
    if (e.ctrlKey) { if (e.timeStamp - pinched > 500 && Math.abs(e.deltaY) > 1 && (e.deltaY < 0) !== glasses) { pinched = e.timeStamp; zoom(true); } return; }
    const k = (e.deltaMode ? 16 : 1) / cell / look.zoom;
    speed = 0;
    look.yaw += (e.deltaX || (glasses ? 0 : e.deltaY)) * k / view.F;
    if (glasses) look.pitch += e.deltaY * k;
  }, { passive: false });
  // The keyboard, wherever the page's focus is: arrows (or WASD) look, Space zooms, Enter spots, Escape zooms
  // out, then goes back inside; 1 to 4 pick a name
  const LOOK = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down' };
  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (card.open) { const b = /^[1-4]$/.test(e.key) && card.querySelectorAll('[data-name]')[e.key - 1]; if (b && !b.disabled) b.click(); return; }
    if (inside && open && !over && !going && e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); return goOut(); }
    if (!playing()) return;
    const way = LOOK[e.key];
    if (way) { e.preventDefault(); speed = 0; pointer = null; keys.add(way); return; }
    if (e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return;             // that button's own key
    const does = { ' ': () => zoom(true), Enter: trySpot, Escape: () => { if (glasses) raise(false); else goIn(); } }[e.key];
    if (does && !e.repeat) { e.preventDefault(); does(); }
  });
  document.addEventListener('keyup', e => keys.delete(LOOK[e.key]));
  window.addEventListener('blur', () => keys.clear());

  // ---------- The rare bird alert ----------
  let state = 'coming', alertFor = 0;                     // the vagrant's, as last seen; and how much longer the alert shows (it waits for a card to close)
  const spareNow = () => Math.max(0, Math.floor(WATCH - clock)) * POINTS.second;
  function rare(s) {
    const had = found.has(day.vagrant.id), now = vagrantAt(day, clock);
    if (alertFor > 0 && !card.open) alertFor -= s;
    if (now !== state) {
      state = now;
      // It says that something's here, not what or where: finding it is still up to you
      if (state === 'here' && !had) { alertFor = 7; $('#alert').replaceChildren(sized(HidePixels.tag(['RARE BIRD ALERT', 'SOMETHING IS HERE'], 9))); say('Rare bird alert! Something that shouldn\'t be here has just turned up.'); }
      // All ten named, and deciding whether to stay: the offer keeps up with it
      const note = card.querySelector('.hide-offer');
      if (card.open && note) { note.textContent = offer(state, spareNow()); if (state === 'gone') { card.querySelector('[data-on]').remove(); card.querySelector('[data-done]').focus(); } }
      else if (state === 'gone' && !had && birdsFound() === day.birds.length && (!pending || pending.bird !== day.vagrant)) say(offer(state, spareNow()));
    }
    $('#alert').hidden = had || state !== 'here' || alertFor <= 0;
    $('#birds').classList.toggle('alert', state === 'here' && !had);
  }
  const sized = c => { c.style.width = c.width * cell + 'px'; c.style.height = c.height * cell + 'px'; return c; };

  // ---------- In the hide, and out ----------
  const shelf = $('#shelf'), prop = name => shelf.querySelector('[data-prop="' + name + '"]');
  /** Puts each thing's button over it, with its tag. */
  function label() {
    prop('notebook').hidden = !hide.props.some(p => p.name === 'notebook');               // (it hangs on the wall, when there's room for it)
    hide.props.forEach((p, k) => {
      const b = prop(p.name), snack = SNACKS[p.name], had = b.dataset.had, next = hide.props.filter(q => !q.w).map(q => Math.abs(q.x - p.x)).filter(Boolean), W = box.clientWidth;
      const words = p.name === 'book' ? ['GUIDEBOOK'] : p.name === 'glasses' ? ['LOOK OUT'] : p.name === 'notebook' ? ['NOTEBOOK'] : [p.name.toUpperCase(), had ? 'ALL GONE' : '+' + snack.seconds + ' SEC  -' + snack.cost + ' PTS'];
      const tag = HidePixels.tag(words, k + 3), w = tag.width * cell, wide = p.w || Math.min(120, ...next);
      // Hung under the thing, but never off the edge of the picture
      tag.setAttribute('aria-hidden', 'true');
      tag.style.cssText = 'width:' + w + 'px;height:' + tag.height * cell + 'px;left:' + (Math.max(4, Math.min(W - w - 4, p.x - w / 2)) - p.x + wide / 2) + 'px';
      b.style.cssText = 'left:' + p.x + 'px;top:' + p.top + 'px;width:' + wide + 'px;height:' + (p.bottom - p.top + tag.height * cell) + 'px';
      b.replaceChildren(tag);
      if (!snack) return;
      b.setAttribute('aria-label', (p.name === 'tea' ? 'Tea' : 'Sandwich') + (had ? ', all gone' : ': ' + snack.seconds + ' more seconds, for ' + snack.cost + ' points'));
      if (had) b.setAttribute('aria-disabled', 'true');
    });
  }
  /** Shows the controls for where you are: the shelf inside, the binoculars' buttons outside. */
  function settle() {
    shelf.hidden = !(inside && open && !going && !over);
    $('#back').hidden = inside || going || over;
    $('#controls').classList.toggle('idle', inside);
    document.querySelector('.hide-keys').classList.toggle('idle', inside);
    label();
  }
  async function goOut() {
    if (!inside || going || over) return;
    going = true; settle();
    await hide.out();
    inside = going = false; settle();
    if (over) return;
    say(HINT);
    canvas.focus({ preventScroll: true });
  }
  async function goIn() {
    if (inside || going || over) return;
    raise(false); keys.clear(); speed = nudging = 0;
    inside = going = true; settle();
    await hide.back();
    going = false; settle();
    if (over) return;
    say(pending ? 'Your bird might be in the guidebook.' : INSIDE);
    prop(pending ? 'book' : 'glasses').focus({ preventScroll: true });
  }
  const INSIDE = 'Pick up the binoculars to look out. A snack buys more time, for points.';
  /** Tea or the sandwich: more time, for points. Once each. */
  function snack(name) {
    const { seconds, cost } = SNACKS[name];
    if (points < cost) return say('That costs ' + cost + ' points, and you have ' + points + '. Name some birds first.');
    points -= cost; until += seconds;
    keep();
    prop(name).dataset.had = 'yes';
    hide.use(name);
    label(); tally();
    say((name === 'tea' ? 'A hot cup of tea. ' : 'A cheese and tomato sandwich. ') + seconds + ' more seconds, for ' + cost + ' points.');
    prop('glasses').focus({ preventScroll: true });
  }
  let byTouch = false;
  shelf.addEventListener('pointerdown', e => { byTouch = e.pointerType === 'touch'; });
  shelf.addEventListener('keydown', () => { byTouch = false; });
  shelf.addEventListener('click', e => {
    const b = e.target.closest('[data-prop]');
    if (!b || !open || over || going) return;
    const name = b.dataset.prop, first = byTouch && !b.classList.contains('picked');
    shelf.querySelectorAll('.picked').forEach(p => p.classList.remove('picked'));
    if (SNACKS[name] && b.dataset.had) return say('That\'s all gone.');
    // A finger can't hover, so its first tap on a snack shows the price and its second pays it
    if (SNACKS[name] && first) { b.classList.add('picked'); return say((name === 'tea' ? 'Tea: ' : 'A sandwich: ') + SNACKS[name].seconds + ' more seconds, for ' + SNACKS[name].cost + ' points. Tap again to have it.'); }
    if (name === 'glasses') goOut(); else if (name === 'book') openBook(); else if (name === 'notebook') openNotebook(); else snack(name);
  });
  $('#back').addEventListener('click', goIn);

  // ---------- Spotting ----------
  /** Spots a bird: the one nearest a tapped point, or nearest the middle. It has to be in the eyepiece and mostly in the clear. */
  function spot(x, y) {
    draw();
    const mx = canvas.width / 2, my = canvas.height / 2, tapped = x !== undefined, ax = tapped ? x : mx, ay = tapped ? y : my;
    const near = view.seen().map(s => Object.assign(s, { far: Math.max(0, Math.hypot(s.x - ax, s.y - ay) - Math.max(s.r.w, s.r.h) / 3) }))
      .filter(s => inEyepiece(s.x, s.y, 1.05) && s.far < (tapped ? 22 : radius * 0.5) && s.part > 0.04).sort((a, b) => a.far - b.far);
    const s = near.find(k => k.part >= 0.4 && !found.has(k.bird.id)) || near[0];
    if (!s) return say(tapped ? 'Nothing there. Keep watching.' : 'No bird in the corners. Line one up first.');
    if (found.has(s.bird.id)) return say('You\'ve named that one: ' + s.bird.names[0] + '.');
    if (s.part < 0.4) return say('Too hidden to be sure. Wait for a clearer view.');
    const shot = closeUp(s);
    flash = 1;
    ask(s.bird, shot);
  }

  /** What you saw, for the card: the bird in the middle, reeds and all. Taken by turning the view to it for a moment, further
   *  out if it's too tall to fit, so there's always scene to every edge. */
  function closeUp(s) {
    const was = { yaw: look.yaw, pitch: look.pitch, zoom: look.zoom }, W = view.buffer.width, H = view.buffer.height;
    const need = r => Math.max(44, r.w * 0.85, (r.foot - r.y) * 1.35), at = view.aim(s.x, s.y);
    look.yaw = at.yaw; look.pitch = at.pitch;
    look.zoom = Math.max(1.05, was.zoom * Math.min(1, Math.min(W, H) * 0.9 / need(s.r)));
    view.draw(clock, about());
    const now = view.seen().find(k => k.bird === s.bird) || s, size = Math.round(Math.min(W, H, need(now.r))), shot = document.createElement('canvas');
    const edge = (v, whole) => Math.round(Math.max(0, Math.min(whole - size, v - size / 2)));                          // never past the picture's edge
    shot.width = shot.height = size;
    shot.getContext('2d').drawImage(view.buffer, edge(now.x, W), edge(now.y, H), size, size, 0, 0, size, size);
    Object.assign(look, was);
    draw();
    return shot;
  }

  // ---------- How to play: on the first visit, and from the ? at any time ----------
  let helping = false;
  function howTo() {
    if (over || card.open) return;
    const P = POINTS;
    helping = true;
    card.classList.remove('reading');
    card.innerHTML = heading('How to play') + '<ol class="hide-steps">' +
      '<li>You start inside the hide. Pick up the <b>binoculars</b> on the shelf to look out. Drag, or use the arrows, to look round.</li>' +
      '<li>Tap a bird (or zoom in on it), get it in the circles, and press <b>Spot bird</b>. Zoomed in, a double tap puts the binoculars down.</li>' +
      '<li><b>Name it</b> from four choices. Stuck? Go back inside for the <b>guidebook</b>, though naming without it scores more.</li>' +
      '<li>Ten birds use this place today, and one <b>vagrant</b> that shouldn\'t be here, which turns up once. Name them all before the sun sets, in five minutes.</li>' +
      '<li>Every bird you name goes in your <b>notebook</b>, on the wall. Only your first watch of the day counts: any more are practice.</li></ol>' +
      '<table class="hide-points"><caption class="note">Points</caption>' +
      '<tr><td>A bird named first time</td><td>' + P.first + '</td></tr>' +
      '<tr><td>…without the guidebook</td><td>+' + P.unaided + '</td></tr>' +
      '<tr><td>Each wrong name</td><td>−' + P.wrong + '</td></tr>' +
      '<tr><td>The vagrant (each wrong name costs ' + P.wrong * 2 + ')</td><td>' + P.vagrant + '</td></tr>' +
      '<tr><td>All ten and the vagrant</td><td>+' + P.complete + '</td></tr>' +
      '<tr><td>Each second left, once all ten are named</td><td>' + P.second + '</td></tr>' +
      '<tr><td>Tea or a sandwich buys time, but costs points</td><td>−' + SNACKS.tea.cost + ' / −' + SNACKS.sandwich.cost + '</td></tr></table>' +
      '<div class="hide-names"><button type="button" class="button primary" data-ok>' + (open ? 'Back to the hide' : 'Got it') + '</button><button type="button" class="button" data-notebook>Open your notebook</button></div>';
    card.showModal();
    // (the notebook's here too, for a view too short to hang it on the wall)
    card.onclick = e => { if (e.target.closest('[data-ok]')) card.close(); else if (e.target.closest('[data-notebook]')) { card.close(); openNotebook(); } };
    card.addEventListener('close', () => { helping = false; try { localStorage.setItem('lifelist.hide.howto', '1'); } catch (e) { /* no storage */ } }, { once: true });
  }
  $('#help').addEventListener('click', howTo);

  // ---------- The cards, on the hide's own paper ----------
  /** A card's heading: read out as words, drawn in the hide's lettering (dress() draws it). */
  const heading = t => '<h2 id="card-title" class="hide-letters" tabindex="-1" autofocus aria-label="' + esc(t) + '" data-words="' + esc(t.toUpperCase()) + '"></h2>';
  let paper = '';
  /** Draws a card's headings, and paper to fit it. (The guidebook has its own.) */
  function dress() {
    const across = card.clientWidth, down = card.clientHeight;
    if (!across) return;
    card.querySelectorAll('[data-words]').forEach(h => {
      if (h.firstChild) return;
      const line = h.dataset.words, big = Math.max(1, Math.min(2, Math.floor(h.clientWidth / cell / (line.length * 6)))), c = HidePixels.words(line, big, [70, 48, 34]);
      c.setAttribute('aria-hidden', 'true');
      c.style.width = c.width * cell + 'px';
      h.append(c);
    });
    if (card.classList.contains('reading')) { card.style.backgroundImage = paper = ''; return; }
    const size = across + ' ' + down;
    if (paper !== size) { paper = size; card.style.backgroundImage = 'url(' + HidePixels.card(Math.round(across / cell), Math.round(down / cell), 5).toDataURL() + ')'; }
  }
  new ResizeObserver(dress).observe(card);
  new MutationObserver(dress).observe(card, { childList: true });

  // ---------- Naming ----------
  function ask(bird, shot) {
    keys.clear();
    pending = { bird, shot };
    card.classList.remove('reading');
    // Wrong names so far, and whether you've looked it up: remembered, as you may leave the card for the guidebook, or altogether
    const tries = tried.get(bird.id) || { wrong: new Set(), read: false }, fresh = !tries.wrong.size && !tries.read;
    tried.set(bird.id, tries);
    const names = bird.names.map(n => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    card.innerHTML = heading('What is it?') + '<p class="note" role="status">The sun\'s still going down.' + (fresh ? ' Name it first time, without the guidebook, for ' + POINTS.unaided + ' extra.' : '') + '</p><div class="hide-names">' +
      names.map((n, k) => '<button type="button" class="button" data-name="' + esc(n) + '"' + (tries.wrong.has(n) ? ' disabled' : '') + '><span class="hide-key" aria-hidden="true">' + (k + 1) + '</span>' + esc(n) + '</button>').join('') +
      (tries.read ? '' : '<button type="button" class="button hide-book" data-lookup>' + BOOK + (inside ? 'Check the guidebook' : 'Go in and look it up') + '</button>') + '</div>';
    shot.className = 'hide-close';
    shot.setAttribute('role', 'img'); shot.setAttribute('aria-label', 'The bird through your binoculars');
    card.prepend(shot);
    if (!card.open) card.showModal(); else card.querySelector('[data-name]:not([disabled])').focus();
    card.onclick = e => {
      if (e.target.closest('[data-lookup]')) { card.close(); return inside ? openBook() : goIn(); }
      const b = e.target.closest('[data-name]');
      if (!b) return;
      if (b.dataset.name === bird.names[0]) { named(bird, tries.wrong.size, tries.read); return; }
      tries.wrong.add(b.dataset.name);
      b.disabled = true;
      card.querySelector('.note').textContent = 'Not that one. ' + clue(bird);
      card.querySelector('[data-name]:not([disabled])').focus();
    };
  }
  const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .500 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .500-9 2zM12 6.500v14"/></svg>';

  // ---------- The guidebook ----------
  /** Its pages: every bird you're after today, as a shape; the ones you've named filled in; and `now`, the one you've spotted and
   *  not named, filled in too, large, but without its name: its picture is easier to tell from its lookalikes than a small model
   *  is. The vagrant isn't in the book, having no business here: it's a question mark, even when it's the one you've spotted. */
  function guidebook(now) {
    const tile = (b, alt, kind) => '<li' + (kind ? ' class="' + kind + '"' : '') + '><img src="' + small(b) + '" alt="' + alt + '" width="96" height="96"></li>', mystery = (kind, alt) => '<li class="' + kind + 'mystery"><span role="img" aria-label="' + alt + '">?</span></li>', stray = now === day.vagrant;
    const page = day.birds.filter(b => b !== now).map(b => (found.has(b.id) ? tile(b, esc(b.names[0])) : tile(b, 'Not found yet', 'unknown'))).join('');
    return '<div class="hide-guide"><div class="hide-page-left">' + heading('Guidebook') + '<p>' + (stray ? 'This one isn\'t in the guidebook. You\'re on your own.' : now ? 'Here it is, in colour. Which name fits?' : 'The birds that live here. Yours fill in as you name them.') + '</p><button type="button" class="button primary" data-shut>' + (now ? 'Back to the names' : 'Close the book') + '</button></div>' +
      '<div class="hide-page-right"><ul>' + (stray ? mystery('now ', 'Not in the guidebook') : now ? tile(now, 'The bird you\'ve spotted', 'now') : '') + page +
      (stray ? '' : found.has(day.vagrant.id) ? tile(day.vagrant, esc(day.vagrant.names[0]) + ', the vagrant') : mystery('', 'The vagrant, not found')) + '</ul></div></div>';
  }
  let turning = false;                                    // the cover's on the move
  async function openBook() {
    if (turning) return;
    turning = true;
    const now = pending && pending.bird, calm = still.matches;
    if (now) tried.get(now.id).read = true;
    card.innerHTML = guidebook(now);
    card.classList.add('reading');
    card.onclick = e => { if (e.target.closest('[data-shut]')) shutBook(); };
    const guide = card.querySelector('.hide-guide');
    if (now) guide.querySelector('h2').after(pending.shot);
    if (!calm) guide.classList.add('turning');             // (the left-hand page isn't there until the cover lands on it)
    card.showModal();
    dress();
    HideBook.dress(guide, cell);
    guide.querySelector('.button').focus({ preventScroll: true });
    if (now && now !== day.vagrant) sharpen(guide.querySelector('.now img'), now);
    if (!calm) await HideBook.swing(guide, cell, 1);
    guide.classList.remove('turning');
    turning = false;
  }
  async function shutBook() {
    const guide = card.querySelector('.hide-guide');
    if (turning || !guide) return;
    turning = true;
    card.scrollTop = 0;
    if (!still.matches) { guide.classList.add('turning'); await HideBook.swing(guide, cell, -1); }
    turning = false;
    if (over || !guide.isConnected) return;
    card.close();
    card.classList.remove('reading');
    if (pending) ask(pending.bird, pending.shot); else prop('glasses').focus({ preventScroll: true });
  }
  /** Swaps a small sticker for the full-size one, once it's here (or not at all, without signal). */
  function sharpen(img, bird) {
    const big = new Image();
    big.onload = () => { img.src = big.src; };
    big.src = CDN + bird.family + '/' + file(bird);
  }
  // (a vagrant from another of the habitats says where it should have been)
  const clue = b => b.clue + (isVagrant(b) && b.habitats ? ' It belongs in ' + HABITATS.find(h => b.habitats.includes(h.id)).HOME + '.' : '');
  const isVagrant = b => b === day.vagrant, birdsFound = () => day.birds.filter(b => found.has(b.id)).length;
  function tally() {
    $('#found').textContent = birdsFound() + ' of ' + day.birds.length;
    $('#points').textContent = points + (practice ? ' practice points' : ' points');
    $('#birds').innerHTML = day.birds.map((b, k) => { const got = day.birds.filter(x => found.has(x.id)).sort((p, q) => found.get(p.id).turn - found.get(q.id).turn)[k];
      return got ? '<li class="found"><img src="' + small(got) + '" alt="' + esc(got.names[0]) + '" width="96" height="96"></li>' : '<li>?</li>'; }).join('') +
      (found.has(day.vagrant.id) ? '<li class="found vagrant"><img src="' + small(day.vagrant) + '" alt="' + esc(day.vagrant.names[0]) + ', the vagrant" width="96" height="96"></li>' : '<li class="vagrant" aria-label="The vagrant, not found">★</li>');
  }
  function named(bird, wrong, read) {
    const got = worth(isVagrant(bird), wrong, read), name = bird.names[0];
    pending = null;
    found.set(bird.id, { got, wrong, turn: found.size });
    points += got;
    keep();
    tally();
    const all = birdsFound() === day.birds.length, caught = found.has(day.vagrant.id), done = all && (caught || state === 'gone');
    card.innerHTML = '<img class="sticker-big" src="' + small(bird) + '" alt="" width="96" height="96"><h2 id="card-title">' + esc(name) + '</h2><p><i>' + esc(bird.sci) + '</i></p><p>' +
      (isVagrant(bird) ? '<b>A vagrant!</b> ' : '') + esc(clue(bird)) + '</p><p><b>+' + got + ' points</b>' + (wrong || read ? '' : ', with ' + POINTS.unaided + ' for not needing the guidebook') + '</p>' + (all && !caught ? '<p class="note hide-offer">' + offer(state, spareNow()) + '</p>' : '') +
      '<div class="hide-names">' + (all ? '<button type="button" class="button primary" data-done>Finish</button>' : '') + (done ? '' : '<button type="button" class="button' + (all ? '' : ' primary') + '" data-on>' + (all ? 'Keep looking' : 'Keep watching') + '</button>') + '</div>';
    sharpen(card.querySelector('.sticker-big'), bird);
    card.querySelector('.button').focus();
    say(all ? (caught ? 'All ten named, and the vagrant too.' : offer(state, spareNow())) : inside ? INSIDE : 'Find another, or zoom out to look round.');
    if (all) $('#finish').hidden = false;
    card.onclick = e => { if (e.target.closest('[data-done]')) finish('All ten named.'); else if (e.target.closest('[data-on]')) card.close(); };
  }
  function finish(why) {
    if (over) return;
    over = true;
    $('#alert').hidden = true;
    card.classList.remove('reading');
    if (!going) settle();
    const all = birdsFound() === day.birds.length, spare = all ? spareNow() : 0, first = day.birds.filter(b => found.has(b.id) && !found.get(b.id).wrong).length;
    const complete = all && found.has(day.vagrant.id) ? POINTS.complete : 0;       // every bird of the day, the vagrant too
    points += spare + complete;
    keep();
    tally();
    const missed = day.birds.filter(b => !found.has(b.id)), v = day.vagrant;
    ending = heading((practice ? 'Practice: ' : '') + points + ' points') + '<p>' + esc(why) + ' You named ' + birdsFound() + ' of ' + day.birds.length + (first ? ', ' + first + ' first time' : '') + (spare ? ', with ' + spare + ' points for the time left' : '') + '.</p>' + (complete ? '<p><b>Every bird of the day: +' + complete + ' points.</b></p>' : '') +
      '<div class="hide-row">' + day.birds.concat(v).map(b => '<img' + (found.has(b.id) ? '' : ' class="missed"') + ' src="' + small(b) + '" alt="' + esc(b.names[0]) + (found.has(b.id) ? '' : ', missed') + '" width="96" height="96">').join('') + '</div>' +
      (missed.length && missed.length < 10 ? '<p class="note">Missed: ' + missed.map(b => esc(b.names[0])).join(', ') + '.</p>' : '') +
      '<p class="note">' + (found.has(v.id) ? 'And you caught the vagrant, the ' + esc(v.names[0]) + '.' : 'The vagrant was the ' + esc(v.names[0]) + '.') + '</p>' +
      '<p class="note">' + (practice ? 'Only your first watch of the day counts' + (earlier ? ': it scored ' + earlier.points + ' points' : '') + '. Practice isn\'t written down.' : 'Every bird you named is in your notebook.') + '</p>' +
      '<div class="hide-names"><button type="button" class="button primary" data-again>Watch again, for practice</button><button type="button" class="button" data-notebook>Open your notebook</button></div>';
    showEnd();
  }
  let ending = '';
  /** The day's result, again: after the watch, and when the notebook's shut. */
  function showEnd() {
    card.classList.remove('reading');
    card.innerHTML = ending;
    if (!card.open) card.showModal();
    card.onclick = e => { if (e.target.closest('[data-again]')) location.reload(); else if (e.target.closest('[data-notebook]')) openNotebook(); };
  }

  // ---------- The notebook ----------
  const AT = { coast: 'at the coast', grassland: 'on the grassland' }, at = id => AT[id] || 'in the ' + id;
  const when = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  /** Every bird you've named, on any day: its sticker in pencil, named in the hide's lettering, a grid to each habitat. Hovered,
   *  focused or tapped, a tag says how often you've seen it, and when and where it was first. */
  function openNotebook() {
    if (card.open && !over) return;
    const { watches, best } = HideNotebook.summary(notes), sections = HideNotebook.pages(notes, HideBirds, HABITATS);
    const met = sections.reduce((n, s) => n + s.seen.length, 0), all = sections.reduce((n, s) => n + s.seen.length + s.left, 0);
    card.classList.remove('reading');
    card.innerHTML = heading('Notebook') + '<p>' + (watches ? 'You\'ve seen ' + met + ' of ' + all + ' birds, over ' + watches + (watches === 1 ? ' watch' : ' watches') + '. Your best: ' + best + ' points.' : 'Empty so far. Every bird you name goes in here, and stays.') + '</p>' +
      (practice ? '<p class="note">This watch is practice, so it isn\'t written down.</p>' : '') + '<div class="hide-notebook">' +
      sections.map(s => '<section><h3 class="hide-letters" aria-label="' + esc(s.name) + ', ' + s.seen.length + ' of ' + (s.seen.length + s.left) + '" data-words="' + esc((s.name + '  ' + s.seen.length + ' of ' + (s.seen.length + s.left)).toUpperCase()) + '"></h3>' +
        (s.seen.length ? '<ul>' + s.seen.map(e => {
          const times = e.times === 1 ? 'once' : e.times + ' times', first = when(e.first), where = e.places[0];
          return '<li><button type="button" class="hide-sketch" aria-label="' + esc(e.bird.names[0]) + ': seen ' + times + ', first on ' + first + (where ? ', ' + at(where) : '') + '" data-tip="' +
            esc(['SEEN ' + times.toUpperCase(), 'FIRST ' + first.toUpperCase()].concat(where ? [at(where).toUpperCase()] : []).join('|')) + '"><img src="' + small(e.bird) + '" alt="" width="96" height="96"><span class="hide-name" data-name="' + esc(e.bird.names[0].toUpperCase()) + '"></span></button></li>';
        }).join('') + '</ul>' : '<p class="note">None yet.</p>') + '</section>').join('') + '<span class="hide-tip" aria-hidden="true" hidden></span></div>' +
      '<div class="hide-names"><button type="button" class="button primary" data-shut>Close the notebook</button></div>';
    if (!card.open) card.showModal();
    card.scrollTop = 0;
    pencil();
    const tip = card.querySelector('.hide-tip');
    let held = null;                                       // the one a tap has opened, which stays till another tap
    const show = b => {
      if (!b) { tip.hidden = true; return; }
      const c = HidePixels.tag(b.dataset.tip.split('|'), 7), box = tip.parentElement.getBoundingClientRect(), r = b.getBoundingClientRect(), w = c.width * cell;
      c.style.width = w + 'px'; c.style.height = c.height * cell + 'px';
      tip.replaceChildren(c);
      tip.style.left = Math.max(0, Math.min(box.width - w, r.left - box.left + r.width / 2 - w / 2)) + 'px';
      tip.style.top = r.top - box.top + 2 + 'px';                                        // (over its own sticker, leaving the names round it clear)
      tip.hidden = false;
    };
    const grid = card.querySelector('.hide-notebook');
    grid.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') show(e.target.closest('.hide-sketch') || held); });
    grid.addEventListener('pointerleave', () => show(held));
    grid.addEventListener('focusin', e => show(e.target.closest('.hide-sketch')));
    grid.addEventListener('focusout', () => show(held));
    card.onclick = e => {
      const b = e.target.closest('.hide-sketch');
      if (b) { held = held === b ? null : b; show(held); return; }
      if (!e.target.closest('[data-shut]')) return;
      if (over) showEnd(); else card.close();
    };
  }
  /** Writes each bird's name under its sticker in the hide's lettering, on as many lines as it needs, every name the same size:
   *  smaller all round if one long word wouldn't fit its column. */
  function pencil() {
    const names = [...card.querySelectorAll('.hide-name')];
    if (!names.length) return;
    const room = names[0].clientWidth, most = Math.max(4, Math.floor((room / cell + 1) / 6));
    const drawn = names.map(n => {
      const lines = [];
      for (const word of n.dataset.name.split(' ')) {
        const last = lines.length - 1;
        if (last >= 0 && (lines[last] + ' ' + word).length <= most) lines[last] += ' ' + word; else lines.push(word);
      }
      return lines.map(l => { const c = HidePixels.words(l, 1, [70, 48, 34]); c.setAttribute('aria-hidden', 'true'); return c; });
    });
    const widest = Math.max(...drawn.flat().map(c => c.width)), k = Math.min(cell, room / widest);
    names.forEach((n, i) => { drawn[i].forEach(c => { c.style.width = c.width * k + 'px'; }); n.replaceChildren(...drawn[i]); });
  }
  // Escape shuts the book; it leaves any other card too, except the last
  card.addEventListener('cancel', e => { if (over) e.preventDefault(); else if (card.classList.contains('reading')) { e.preventDefault(); shutBook(); } });
  // (`close` comes a moment late: by then another card, or the book, may be open in its place)
  card.addEventListener('close', () => { if (over || !open || card.open) return; card.classList.remove('reading'); label(); if (inside && !going) prop(pending ? 'book' : 'glasses').focus({ preventScroll: true }); else if (!inside) canvas.focus({ preventScroll: true }); });
  $('#finish').addEventListener('click', () => finish('All ten named.'));


  /** For the screen checks, which play it as a person would: the clock, and each bird about now, with where to look for it. */
  window.hideNow = () => ({ clock, inside: inside || going, left: until - clock, glasses: look.zoom === view.ZOOM, found: [...found.keys()], vagrant: day.vagrant.id, birds: view.seen().map(s => { const r = canvas.getBoundingClientRect(); return { id: s.bird.id, name: s.bird.names[0], part: s.part, flying: s.at.flying, x: r.left + s.x * cell, y: r.top + s.y * cell, inside: inEyepiece(s.x, s.y, 0.8) }; }) });

  // Opened over the app, its cross asks the app to shut it; on a page of its own, it's a link to the app
  if (window.parent !== window) document.querySelector('.hide-home').addEventListener('click', e => { e.preventDefault(); window.parent.postMessage('leave the hide', location.origin); });

  // ---------- Start ----------
  const ready = everyone.map(b => { const i = new Image(); i.src = small(b); return i; });     // the stickers, here before they're wanted
  $('#meter').hidden = !asked.has('fps');
  tell();
  tally();
  HideBook.stamp(day.place.STAMP);
  hide = hideShutter($('#shutter'), view.picture, day.place.id);
  fit();
  new ResizeObserver(fit).observe(box);
  raise(false);
  settle();
  if (practice) $('#open').textContent = 'Open the shutter, for practice';
  say((practice ? 'Practice: you\'ve had today\'s watch, so this one won\'t count. ' : '') + 'Ten birds use this ' + habitat.name.toLowerCase() + ' today, and one that shouldn\'t be here. You have until the sun sets, in five minutes.');
  $('#open').addEventListener('click', async () => {
    $('#open').remove();
    while (!view.prepare(12) || (ready.some(i => !i.complete) && performance.now() < 6000)) await new Promise(requestAnimationFrame);                    // (anything not drawn yet)
    await hide.open();
    open = true;
    keep();
    settle();
    say(practice ? 'Practice. ' + INSIDE : INSIDE);
    prop('glasses').focus({ preventScroll: true });
  }, { once: true });
  // The first visit: how to play, before the shutter opens
  let seen = null;
  try { seen = localStorage.getItem('lifelist.hide.howto'); } catch (e) { seen = '1'; }
  if (!seen && !asked.has('day')) howTo();                                                       // (not in tests that pick a day)
  requestAnimationFrame(t => { last = t; frame(t); });
})();
