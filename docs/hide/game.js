// The Hide, a bird hide in a different habitat every day: from inside the hide, pick up the binoculars to look out, spot a bird while it's in
// the clear, and name it. Come back in for your notebook, a cup of tea or your sandwich. Fifteen birds and a vagrant, five minutes, the same for everyone each day.
// Your notebook is kept on this device (notebook.js). With your list shared in Friends, a few numbers about it go to Lyrebird for the
// friends' board (never which birds: see friendsNow). For testing: ?day=2026-12-25 plays another day, ?place=forest a habitat, ?at=200 starts
// that many seconds in, ?fps shows how smooth it is.
(function () {
  'use strict';
  const { WATCH, POWERS, plan, habitatOn, whereIs, vagrantAt, offer } = HideDay, $ = s => document.querySelector(s);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // The full-size stickers' home, as in ../data/stickers.json (a test keeps them the same)
  const CDN = 'https://cdn.jsdelivr.net/gh/alchaincyf/huashu-bird-sticker@3b42ef839501b93166e578075c4ea97adb4c4fa5/stickers/';
  const file = b => b.sci.replace(' ', '_') + '.webp', small = b => '../stickers/' + file(b);
  /** A bird as the notebook draws it: flat pixels, by hand (sprites.js), or its sticker if it has no sprite yet. */
  /** A bird's wax seal (grey, green or red: how hard it is to see), turned its own way. */
  const seals = new Map(), rarity = b => b.rarity || 'common', seal = b => {
    const turn = [...b.id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 3, key = rarity(b) + turn;
    if (!seals.has(key)) seals.set(key, HidePixels.seal(rarity(b), turn).toDataURL());
    return '<img class="hide-seal" src="' + seals.get(key) + '" alt="" width="15" height="15">';
  };
  const drawnBirds = new Map(), pix = b => { if (!drawnBirds.has(b.id)) { const c = HidePixels.sprite(b.id); drawnBirds.set(b.id, c ? c.toDataURL() : small(b)); } return drawnBirds.get(b.id); };
  const box = $('#view'), canvas = $('#scene'), pen = canvas.getContext('2d'), card = $('#card'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const asked = new URLSearchParams(location.search), now = new Date(), two = n => String(n).padStart(2, '0');
  const today = /^\d{4}-\d\d-\d\d$/.test(asked.get('day') || '') ? asked.get('day') : now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate());
  // The habitats take turns by the day (?place=forest to choose one, for testing)
  const HABITATS = [HideWetland, HideForest, HideJungle, HideCoast, HideGrassland], picked = HABITATS.find(h => h.id === asked.get('place')), { habitat, turn } = picked ? { habitat: picked } : habitatOn(today, HABITATS);
  // Your seat: a random name of your own, made the first time and kept on this device, that deals you your own birds. Everyone has
  // the same place and time each day; the birds in it are yours. (On a ?day= of the test page, no seat unless it gives ?seat=.)
  const seat = asked.has('seat') || asked.has('day') ? asked.get('seat') || '' : (() => {
    try { let s = localStorage.getItem('lifelist.hide.seat'); if (!s) localStorage.setItem('lifelist.hide.seat', s = Math.random().toString(36).slice(2, 10)); return s; } catch (e) { return ''; }
  })();
  const day = plan(today, habitat, turn, seat), everyone = day.birds.concat(day.vagrant), view = createHideView(day.place, everyone), look = view.look;
  if (HideDay.TIMES.includes(asked.get('time'))) day.time = asked.get('time');                // (?time=dawn to choose the time of day, for testing)
  // What's said, by the time of day: how long you have, the timer going on while you name a bird, and why the watch ended
  const WORDS = {
    dawn: { until: 'You have until the sun is up, in five minutes.', rule: 'You have five minutes until sunrise.', going: 'The sun\'s still coming up.', end: 'The sun is up.' },
    day: { until: 'You have five minutes, while the sun is high.', rule: 'You have five minutes.', going: 'The clock\'s still going.', end: 'Your five minutes are up.' },
    dusk: { until: 'You have until the sun sets, in five minutes.', rule: 'You have five minutes until sunset.', going: 'The sun\'s still going down.', end: 'The light has gone.' }
  }[day.time];

  // `inside`: in the hide, with the scene beyond the slot; `until`: when the watch ends; `pending`: the
  // bird you've spotted and not yet named, with its close-up
  let hide = null, inside = true, going = false, until = WATCH, pending = null, open = false, over = false, clock = Math.min(WATCH - 5, +asked.get('at') || 0), last = 0, cell = 1, fine = 1, glasses = false, zoomTo = 1, speed = 0, held = 0, nudging = 0, pointer = null, flash = 0;
  const tried = new Map(), found = new Map(), frames = [];                   // each bird named: how it was named; and how long each frame took
  // The notebook, kept on this device. Only the day's first watch goes in it: once today has an entry, this watch is practice
  const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const notes = store ? HideNotebook.load(store) : { days: {} }, practice = HideNotebook.watched(notes, today), earlier = notes.days[today];
  /** Writes today's watch down as it stands: the birds named so far, and how. (Not a practice one.) */
  const keep = () => { if (!practice && store) HideNotebook.save(store, HideNotebook.jot(notes, today, habitat.id, [...found.keys()], triesOf())); };
  /** How many tries each bird named took: one more than its wrong names, and at least two if it was looked up in the book. */
  const triesOf = () => Object.fromEntries([...found].map(([id, f]) => [id, Math.max(f.wrong + 1, f.read ? 2 : 1)]));
  const say = t => { if ($('#say').textContent !== t) $('#say').textContent = t; };
  const time = s => Math.floor(s / 60) + ':' + two(Math.floor(s % 60));
  /** The time left: the dial turned to it, the clock on the hide's wall set, the walls dimmed to match, and in the last half minute the seconds. */
  let told = '';
  function tell() {
    const left = time(Math.ceil(until - clock)), gone = clock / until, low = until - clock <= 30;
    if (told === left) return;
    told = left;
    const face = HideLight.dial(gone, day.time);
    face.setAttribute('aria-hidden', 'true');
    $('#clock').replaceChildren(...(low ? [String(Math.ceil(until - clock))] : []), face);
    $('#clock').setAttribute('aria-label', 'Time left: ' + left);
    if (hide) hide.time(clock, until);                     // (and the clock on the hide's wall)
    const t = HideLight.tint(gone, day.time);
    $('#shutter').style.filter = Math.min(...t) === 1 ? '' : 'brightness(' + ((t[0] + t[1] + t[2]) / 3).toFixed(2) + ')';
  }
  const about = () => everyone.map(bird => ({ bird, at: whereIs(day, bird, clock) })).filter(b => b.at);

  // ---------- The powers: the tea and the sandwich, once each, one at a time ----------
  const used = {}, worn = new Set();                        // when each was had (the clock then), and which have worn off
  const remaining = name => used[name] === undefined ? 0 : Math.max(0, used[name] + POWERS[name].seconds - clock);
  /** The power on now, if any. */
  const active = () => Object.keys(used).find(remaining);
  const DOES = { tea: 'you hear the birds you haven\'t found calling, for twenty seconds', sandwich: 'two names to choose from instead of four, for a minute' };
  const SMALL = { tea: 'BECOME CAFFEINATED|AND HEAR BIRDSONG', sandwich: 'GAIN FOOD FOR THOUGHT|AND PICK FROM TWO NAMES' };   // (| where the line breaks, given room)
  const ENDS = { tea: 'The tea\'s worn off: the birds have gone quiet.', sandwich: 'Food for thought, all digested: four names again.' };
  /** Says so once a power has worn off. */
  function wearing() {
    for (const name in used) if (!remaining(name) && !worn.has(name)) { worn.add(name); label(); if (!over) say(ENDS[name]); }
  }
  /** Caffeinated: a note over each bird you haven't found as it calls (every few seconds, each to its own rhythm), or at the edge
   *  of the view, pointing the way, if it's out of sight along the slot. Hidden ones too: you hear what you can't see. */
  const NOTE = ['..##.', '..#.#', '..#..', '..#..', '.##..', '###..', '.#...'];
  function pixels(rows, x, y, ink) {
    pen.fillStyle = ink;
    rows.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') pen.fillRect(x + i, y + j, 1, 1); });
  }
  function note(x, y, way) {
    x = Math.round(x); y = Math.round(y);
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) pixels(NOTE, x + dx, y + dy, '#2a2118');       // (its outline, so it shows on sky or reeds)
    pixels(NOTE, x, y, '#fbf8f1');
    if (way) {                                             // (an arrow beside it, pointing along the slot)
      const ax = way < 0 ? x - 4 : x + 7, rows = way < 0 ? ['..#', '.##', '###', '.##', '..#'] : ['#..', '##.', '###', '##.', '#..'];
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) pixels(rows, ax + dx, y + 1 + dy, '#2a2118');
      pixels(rows, ax, y + 1, '#fbf8f1');
    }
  }
  const beat = id => [...id].reduce((n, ch) => n * 31 + ch.charCodeAt(0) >>> 0, 7);
  function songs(birds) {
    if (!remaining('tea')) return;
    const W = canvas.width, H = canvas.height, zoomed = look.zoom > 1.6, boxes = new Map(view.boxes().map(b => [b.bird.id, b.r]));
    for (const { bird, at } of birds) {
      if (found.has(bird.id)) continue;
      const h = beat(bird.id), every = 2.6 + (h % 9) / 6, p = (clock + (h % 97) / 31) % every;
      if (p > 1.3) continue;                               // (between calls)
      const bob = -Math.round(Math.sin(p / 1.3 * Math.PI) * 3), r = boxes.get(bird.id), [sx, sy] = view.onScreen(at.x, at.y, at.z);
      const x = r ? r.x + r.w / 2 - 2 : sx, y = r ? r.y - 9 + bob : sy - 12 + bob;
      if (x >= 2 && x <= W - 8 && y >= 2 && y <= H - 8 && (!zoomed || inEyepiece(x, y, 0.95))) note(x, y, 0);
      else {                                               // out of sight: at the edge on its side, at its height
        const way = sx < W / 2 ? -1 : 1, ey = Math.max(4, Math.min(H - 12, y)), ex = zoomed ? W / 2 + way * (apart + radius * 0.8) : way < 0 ? 6 : W - 14;
        note(Math.max(6, Math.min(W - 14, ex)), ey, way);
      }
    }
  }
  /** The power on, and how long it has left, at the foot of the view. */
  const badges = new Map();
  function badge() {
    const name = active();
    if (!name) return;
    const words = POWERS[name].name.toUpperCase() + ' ' + Math.ceil(remaining(name));
    if (!badges.has(words)) badges.set(words, HidePixels.words(words, 1, [251, 248, 241]));
    const c = badges.get(words);
    const x = Math.round((canvas.width - c.width) / 2), y = canvas.height - c.height - 5;   // (at the bottom, in the middle: Back inside is at the top)
    pen.fillStyle = 'rgba(23, 21, 15, 0.72)'; pen.fillRect(x - 2, y - 2, c.width + 4, c.height + 4);
    pen.drawImage(c, x, y);
  }

  // ---------- Drawing ----------
  function fit() {
    const dpr = window.devicePixelRatio || 1, w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    const px = Math.max(1, Math.round(Math.max(h * dpr / 230, w * dpr / 420)));
    cell = px / dpr;
    fine = Math.max(1, Math.round(px * 0.7)) / dpr;                          // (smaller lettering, still whole screen pixels, so still crisp)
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
    const birds = about();
    view.draw(clock, birds);
    pen.imageSmoothingEnabled = false;
    pen.drawImage(view.buffer, 0, 0);
    const light = HideLight.tint(clock / until, day.time);
    if (Math.min(...light) < 1) {                          // the light of the time of day, laid over the finished picture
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
    songs(birds); badge();
    if (flash > 0 && !still.matches) { pen.fillStyle = 'rgba(255, 255, 255, ' + flash * 0.8 + ')'; pen.fillRect(0, 0, canvas.width, canvas.height); }
  }
  function frame(at) {
    const gap = Math.min(100, at - last), s = gap / 1000;   // (away from the page, the clock waits)
    last = at;
    if (!open) view.prepare(6);
    if (open && !over && !helping) {                       // (reading How to play, the sun waits)
      clock = Math.min(until, clock + s);
      tell(); wearing();
      if (clock >= until) finish(WORDS.end); else rare(s);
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

  // ---------- The vagrant alert (a bird a long way from home) ----------
  let state = 'coming', alertFor = 0;                     // the vagrant's, as last seen; and how much longer the alert shows (it waits for a card to close)
  function rare(s) {
    const had = found.has(day.vagrant.id), now = vagrantAt(day, clock);
    if (alertFor > 0 && !card.open) alertFor -= s;
    if (now !== state) {
      state = now;
      // It says that something's here, not what or where: finding it is still up to you
      if (state === 'here' && !had) { alertFor = 7; $('#alert').replaceChildren(sized(HidePixels.tag(['VAGRANT ALERT', 'SOMETHING IS HERE'], 9))); say('Vagrant alert! Something that shouldn\'t be here has just turned up.'); }
      // All fifteen named, and deciding whether to stay: the offer keeps up with it
      const note = card.querySelector('.hide-offer');
      if (card.open && note) { note.textContent = offer(state); if (state === 'gone') { card.querySelector('[data-on]').remove(); card.querySelector('[data-done]').focus(); } }
      else if (state === 'gone' && !had && birdsFound() === day.birds.length && (!pending || pending.bird !== day.vagrant)) say(offer(state));
    }
    $('#alert').hidden = had || state !== 'here' || alertFor <= 0;
  }
  const sized = c => { c.style.width = c.width * cell + 'px'; c.style.height = c.height * cell + 'px'; return c; };

  // ---------- In the hide, and out ----------
  const shelf = $('#shelf'), prop = name => shelf.querySelector('[data-prop="' + name + '"]');
  /** Puts each thing's button over it, with its tag. */
  function label() {
    prop('poster').hidden = prop('note').hidden = prop('friends').hidden = true;     // (unless there's room on the wall for them)
    hide.props.forEach((p, k) => {
      const b = prop(p.name), power = POWERS[p.name], gone = b.dataset.had, next = hide.props.map(q => Math.abs(q.x - p.x)).filter(Boolean), W = box.clientWidth;
      // The tea and the sandwich: what to do, and under it, smaller, what it does for you. Every tag is centred under its thing:
      // where there isn't room either side, the lines are broken shorter (and the tag is taller) instead
      const room = 2 * Math.min(p.x, W - p.x) - 8, letters = Math.floor((room * 2 / cell - 22) / 6);
      const small = power && (gone ? 'ALL GONE' : active() ? 'ONCE ' + POWERS[active()].name.toUpperCase() + ' HAS WORN OFF' : SMALL[p.name]);
      const fit = (said, most) => { const one = said.split('|'); return one.every(l => l.length <= most) ? one : HidePixels.wrap(said.replace('|', ' '), most); };
      const tag = power ? HidePixels.fineTag(fit(p.name === 'tea' ? 'DRINK TEA' : 'EAT SANDWICH', Math.floor(letters / 2)), fit(small, letters), k + 3) : HidePixels.tag(fit(p.name === 'book' ? 'NOTEBOOK' : p.name === 'poster' ? 'TODAY\'S BIRDS' : p.name === 'note' ? 'HOW TO PLAY' : p.name === 'friends' ? 'LEADERBOARD' : 'LOOK OUT', Math.floor((room / cell - 13) / 6)), k + 3, undefined, true);
      const half = power ? 2 : 1, w = tag.width * cell / half, wide = Math.min(120, ...next);
      tag.setAttribute('aria-hidden', 'true');
      tag.style.cssText = 'width:' + w + 'px;height:' + tag.height * cell / half + 'px;left:' + (wide - w) / 2 + 'px';
      b.style.cssText = 'left:' + p.x + 'px;top:' + p.top + 'px;width:' + wide + 'px;height:' + (p.bottom - p.top + tag.height * cell / half) + 'px';   // (its tag hanging just under the shelf, its tip pointing up at it)
      b.replaceChildren(tag);
      b.hidden = false;
      if (!power) return;
      b.setAttribute('aria-label', (p.name === 'tea' ? 'Tea' : 'Sandwich') + ', ' + power.name + (gone ? ', all gone' : active() ? ', not while another is working' : ': ' + DOES[p.name]));
      b.toggleAttribute('aria-disabled', !!(gone || active()));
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
    say(remaining('tea') ? 'Caffeinated: follow the notes to the birds you haven\'t found.' : HINT);
    canvas.focus({ preventScroll: true });
  }
  async function goIn() {
    if (inside || going || over) return;
    raise(false); keys.clear(); speed = nudging = 0;
    inside = going = true; settle();
    await hide.back();
    going = false; settle();
    if (over) return;
    say(pending ? 'Look your bird up in the notebook.' : INSIDE);
    prop(pending ? 'book' : 'glasses').focus({ preventScroll: true });
  }
  const INSIDE = 'Pick up the binoculars to look out. The tea and the sandwich each help once, one at a time.';
  /** The tea or the sandwich: its power, from now. Once each. */
  function power(name) {
    used[name] = clock;
    prop(name).dataset.had = 'yes';
    hide.use(name);
    label(); tally();
    say(name === 'tea' ? 'Caffeinated! For twenty seconds you can hear the birds you haven\'t found yet calling. Look out and follow the notes.' : 'Food for thought. For a minute, naming a bird, two of its four names are crossed out.');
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
    if (POWERS[name] && b.dataset.had) return say('That\'s all gone.');
    const busy = POWERS[name] && active();                  // (one at a time)
    if (busy) return say(busy === 'tea' ? 'You\'re still Caffeinated. Have the sandwich once Caffeinated has worn off.' : 'Still digesting. Have the tea once Food for thought has worn off.');
    // A finger can't hover, so its first tap on a snack says what it does and its second has it
    if (POWERS[name] && first) { b.classList.add('picked'); return say(POWERS[name].name + ': ' + DOES[name] + '. Tap again to have it.'); }
    if (name === 'glasses') goOut(); else if (name === 'book') openBook(); else if (name === 'poster') aboutToday(); else if (name === 'note') howTo(); else if (name === 'friends') friendsBoard(); else power(name);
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
    helping = true;
    card.classList.remove('reading');
    card.innerHTML = heading('How to play') + '<div class="hide-small"><ol class="hide-steps">' +
      ['Pick up the binoculars to look out. Drag to look around.',
        'Tap a bird, line it up in the circles and press Spot bird.',
        'Choose its name from four. Stuck? Check your notebook, but then it can\'t win gold.',
        'Fifteen birds visit today, plus one vagrant that\'s lost its way. ' + WORDS.rule,
        'Every bird you name goes in your notebook. Only your first watch of the day counts.'].map((t, k) => '<li><span class="hide-step" aria-hidden="true" data-big="1" data-ink="ink" data-words="' + (k + 1) + '."></span>' + penned(t, 1, 'ink', '', 'left') + '</li>').join('') + '</ol>' +
      '<p class="note">' + penned('Each bird gets a frame:', 1, 'soft') + '</p><ul class="hide-medals">' +
      [['gold', 'Gold: first try'], ['silver', 'Silver: second try, or looked up'], ['bronze', 'Bronze: third try'], ['wood', 'Wood: any more']]
        .map(([m, t]) => '<li><span class="hide-frame" data-medal="' + m + '"></span>' + penned(t, 1, 'ink', '', 'left') + '</li>').join('') + '</ul></div>' +
      '<div class="hide-names"><button type="button" class="button primary hide-plank" data-ok>' + penned(open ? 'Back to the hide' : 'Got it', 1, 'cream') + '</button></div>';
    card.showModal();
    frameAll(card);
    card.onclick = e => { if (e.target.closest('[data-ok]')) card.close(); };
    card.addEventListener('close', () => { helping = false; try { localStorage.setItem('lifelist.hide.howto', '1'); } catch (e) { /* no storage */ } }, { once: true });
  }
  $('#help').addEventListener('click', howTo);

  // ---------- The poster: the birds about today ----------
  /** Today's fifteen, in a muddle of the day's own (so where a bird is gives nothing away), and the vagrant last: the ones found
   *  today in their frames with their seals, the rest as shapes, keeping how hard each is to see a surprise (and the vagrant a
   *  question mark till it's found). It keeps the notebook for every bird, in order. */
  function aboutToday() {
    if (over || card.open) return;
    const tries = triesOf(), v = day.vagrant, muddle = b => beat(b.id + ' ' + day.date);
    const birds = day.birds.slice().sort((a, b) => muddle(a) - muddle(b)), left = birds.filter(b => !found.has(b.id)).length;
    card.classList.remove('reading');
    card.innerHTML = heading('Today\'s birds') + '<p>' + penned('Fifteen birds use this ' + habitat.name.toLowerCase() + ' today, and one that shouldn\'t be here.', 1, 'ink') + '</p>' +
      '<div class="hide-row hide-today">' + birds.concat(v).map(b => {
        const m = tries[b.id] && HideNotebook.medal(tries[b.id]);
        if (!m && b === v) return '<span class="hide-frame missed hide-unknown-vagrant" role="img" aria-label="The vagrant, not found yet"><span aria-hidden="true" data-big="2" data-ink="soft" data-words="?"></span></span>';
        return '<span class="hide-frame' + (m ? '' : ' missed') + '"' + (m ? ' data-medal="' + m + '"' : '') + '><img src="' + pix(b) + '" alt="' + (m ? esc(b.names[0]) + ', found, ' + rarity(b) : 'Not found yet') + '" width="96" height="96">' + (m && b !== v ? seal(b) : '') + '</span>';
      }).join('') + '</div>' +
      '<p class="note">' + penned(left ? left + ' still to find.' : 'You\'ve found all fifteen.', 1, 'soft') + '</p>' +
      '<div class="hide-names"><button type="button" class="button primary hide-plank" data-ok>' + penned('Back to the hide', 1, 'cream') + '</button></div>';
    card.showModal();
    frameAll(card);
    card.onclick = e => { if (e.target.closest('[data-ok]')) card.close(); };
  }

  // ---------- The friends' board: you and your friends, by the birds in your notebooks ----------
  // Only numbers go to Lyrebird and come back: how many different birds are in each notebook, and how many of them are scarce, rare
  // and vagrants (and, for the Leaderboard, how today's watch went). Never which birds, so nobody's finds are spoiled. Only with your
  // list shared in Friends; and nothing is sent from the test page (?day= and the like), though it shows your friends.
  const SCORE_KEY = 'lifelist.hide.score', SENT_KEY = 'lifelist.hide.sent';
  const real = !['day', 'seat', 'place', 'time', 'at'].some(k => asked.has(k));
  const stored = (key, none) => { try { return JSON.parse(store.getItem(key)) ?? none; } catch (e) { return none; } };
  const mine = () => { const m = store && stored('lifelist.share', null); return m && m.code && m.editKey ? m : null; };
  const friendList = () => { const f = store && stored('lifelist.friends', []); return Array.isArray(f) ? f.filter(x => x && x.code) : []; };
  let others = [];                                                                            // friends' notebooks, as Lyrebird last said
  /** A name as chalk can write it: its first word, in capitals. */
  const chalkName = n => String(n || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().split(/\s+/)[0] || 'FRIEND';
  /** Everyone on the board, in order: you (from your own notebook, so always up to date) and your friends. */
  function boardRows() {
    const rows = [{ you: true, book: HideNotebook.standing(notes, HideBirds, today).book }].concat(others);
    return HideNotebook.rank(rows, 'book').map(r => ({ name: r.you ? 'YOU' : chalkName(r.name), you: !!r.you, birds: r.book.species, scarce: r.book.scarce, rare: r.book.rare, vagrants: r.book.vagrants }));
  }
  /** The board on the wall written up again. */
  function chalkUp() { if (hide) { hide.friends = boardRows(); fit(); } }
  /** Asks the fast Lyrebird (only it keeps friends' things). `leaving`: sent even as the page closes. */
  async function askLyrebird(body, leaving) {
    if (typeof LYREBIRD_FAST_URL !== 'string' || !LYREBIRD_FAST_URL) return null;
    const res = await fetch(LYREBIRD_FAST_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), keepalive: !!leaving });
    return res.ok ? res.json() : null;
  }
  /** Your friends' notebooks, from Lyrebird, onto the board. */
  async function friendsNow() {
    const m = mine(), list = friendList();
    if (!m || !list.length) return;
    try {
      const reply = await askLyrebird({ action: 'share', op: 'scores', game: 'hide', day: today, codes: list.map(f => f.code).slice(0, 49) });
      if (!reply || !reply.ok || !Array.isArray(reply.results)) return;
      others = reply.results.filter(r => r.book && r.code !== m.code).map(r => ({ name: (list.find(f => f.code === r.code) || {}).name, book: r.book }));
      chalkUp();
    } catch (e) { /* the board shows just you, till next time */ }
  }
  /** Your numbers (and nothing else), kept for the Leaderboard on this device and sent to Lyrebird if they've changed since last time. */
  function scoreNow(leaving) {
    if (!real || !store) return;
    const s = HideNotebook.standing(notes, HideBirds, today);
    if (!s.book.watches) return;                                                             // (nothing in the notebook yet)
    const said = JSON.stringify(Object.assign({ day: today, book: s.book }, s.today ? { today: s.today } : {})), m = mine();   // (on a day not yet watched, the notebook alone)
    try { store.setItem(SCORE_KEY, said); } catch (e) { return; }
    if (!m || store.getItem(SENT_KEY) === said) return;
    askLyrebird(Object.assign({ action: 'share', op: 'score', game: 'hide', code: m.code, editKey: m.editKey }, JSON.parse(said)), leaving)
      .then(r => { if (r && r.ok) store.setItem(SENT_KEY, said); }).catch(() => { /* sent next time */ });
  }
  /** Everyone, full size, on a blackboard: tapping the board on the wall. */
  function friendsBoard() {
    if (over || card.open) return;
    const big = hide.bigBoard(), by = Math.max(1, Math.floor(Math.min(card.clientWidth || 364, window.innerWidth - 88) / big.width));
    card.classList.remove('reading'); card.classList.add('slate');
    card.innerHTML = '<img class="hide-chalk" src="' + big.toDataURL() + '" width="' + big.width * by + '" height="' + big.height * by + '" alt="Your friends\' notebooks: how many different birds each has, and how many are scarce, rare and vagrants">' +
      (others.length ? '' : '<p class="hide-chalk-note">' + penned(mine() ? 'Add friends in Life List to see them here.' : 'Share your list in Life List\'s Friends to see your friends here.', 1, 'cream') + '</p>') +
      '<div class="hide-names"><button type="button" class="button primary hide-plank" data-ok>' + penned('Back to the hide', 1, 'cream') + '</button></div>';
    card.showModal();
    card.onclick = e => { if (e.target.closest('[data-ok]')) card.close(); };
  }
  card.addEventListener('close', () => card.classList.remove('slate'));

  // ---------- The cards, on the hide's own paper ----------
  /** A card's heading: read out as words, drawn in the hide's lettering (dress() draws it). */
  const heading = t => '<h2 id="card-title" class="hide-letters" tabindex="-1" autofocus aria-label="' + esc(t) + '" data-words="' + esc(t.toUpperCase()) + '"></h2>';
  let paper = '';
  /** Draws a card's headings, and paper to fit it. (The notebook has its own.) */
  const INKS = { ink: [70, 48, 34], soft: [128, 98, 70], cream: [244, 234, 206], white: [250, 246, 236] };
  /** Words for the book, in the hide's lettering: `said` for screen readers as written, drawn in capitals (or `drawn`, if given). */
  //  `how` adds a class: 'one' keeps it on one line (a button on the scene), 'left' lines it up on the left (a list).
  const penned = (said, big, ink, drawn, how) => '<span class="visually-hidden">' + esc(said) + '</span><span class="hide-penned' + (how ? ' ' + how : '') + '" aria-hidden="true" data-big="' + big + '" data-ink="' + ink + '" data-words="' + esc((drawn || said).toUpperCase()) + '"></span>';
  /** Draws every [data-words] in `within` not yet drawn: everything in the game box is in the hide's lettering, never the app's. */
  function letter(within) {
    within.querySelectorAll('[data-words]').forEach(h => {
      if (h.firstChild) return;
      const size = h.closest('.hide-small') ? fine : cell;                // (a page of words, like How to play, in the smaller lettering)
      // (a heading as large as fits; other words at the size asked, in the ink asked, on as many lines as they need)
      const text = h.dataset.words, big = +h.dataset.big || Math.max(1, Math.min(2, Math.floor(h.clientWidth / size / (text.length * 6)))), ink = INKS[h.dataset.ink] || INKS.ink;
      const most = h.classList.contains('one') ? Infinity : Math.max(3, Math.floor((h.clientWidth / size + 1) / (6 * big))), lines = [];
      for (const word of text.split(' ')) { const last = lines.length - 1; if (last >= 0 && (lines[last] + ' ' + word).length <= most) lines[last] += ' ' + word; else lines.push(word); }
      lines.forEach(l => { const c = HidePixels.words(l, big, ink); c.setAttribute('aria-hidden', 'true'); c.style.width = c.width * size + 'px'; h.append(c); });
    });
  }
  function dress() {
    const across = card.clientWidth, down = card.clientHeight;
    if (!across) return;
    letter(card);
    if (card.classList.contains('reading')) { card.style.backgroundImage = paper = ''; return; }
    if (card.classList.contains('slate')) { const size = 'slate ' + across + ' ' + down; if (paper !== size) { paper = size; card.style.backgroundImage = 'url(' + hide.slate(Math.round(across / cell), Math.round(down / cell), 4).toDataURL() + ')'; } return; }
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
    // Wrong names so far, and whether you've looked it up: remembered, as you may leave the card for the notebook, or altogether
    const tries = tried.get(bird.id) || { wrong: new Set(), crossed: new Set(), read: false }, fresh = !tries.wrong.size && !tries.read;
    tried.set(bird.id, tries);
    const names = bird.names.map(n => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    // Food for thought: wrong names crossed out until two are left (always the same ones for a bird, so coming back changes nothing)
    if (remaining('sandwich')) {
      const left = names.filter(n => !tries.wrong.has(n)), wrong = left.filter(n => n !== bird.names[0]).sort((a, b) => beat(bird.id + a) - beat(bird.id + b));
      wrong.slice(0, Math.max(0, left.length - 2)).forEach(n => tries.crossed.add(n));
    }
    card.innerHTML = heading('What is it?') + '<p class="note" role="status">' + penned(WORDS.going + (fresh ? ' Get it first try, without the notebook, for gold.' : ''), 1, 'soft') + '</p><div class="hide-names">' +
      names.map((n, k) => '<button type="button" class="button hide-plank" data-name="' + esc(n) + '"' + (tries.wrong.has(n) || tries.crossed.has(n) ? ' disabled' : '') + (tries.crossed.has(n) ? ' data-crossed' : '') + '><span class="hide-key" aria-hidden="true" data-big="1" data-ink="soft" data-words="' + (k + 1) + '"></span>' + penned(n, 1, 'ink') + (tries.crossed.has(n) ? '<span class="visually-hidden">, crossed out</span>' : '') + '</button>').join('') +
      (tries.read ? '' : '<button type="button" class="button hide-book hide-plank" data-lookup>' + BOOK + penned(inside ? 'Look it up in the notebook' : 'Go in and look it up', 1, 'ink') + '</button>') + '</div>';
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
      card.querySelector('.note').innerHTML = penned('Not that one. ' + clue(bird), 1, 'soft');
      letter(card);
      card.querySelector('[data-name]:not([disabled])').focus();
    };
  }
  const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.500C10 5 7 4.500 3 4.500v14c4 0 7 .500 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .500-9 2zM12 6.500v14"/></svg>';

  // ---------- The book ----------
  // One book on the shelf: a tab for each habitat, with every bird that lives there, and one for the vagrants you've found. Birds
  // you've found are pencilled in, framed for how many tries naming them took: gold first time, then silver, bronze, and wood.
  // The ones found today are in colour. The rest are shapes, today's with a pin. Opened while you're naming a bird, today's tab
  // shows it large and in colour, without its name (and looking it up means silver at best). The vagrant isn't on today's page,
  // having no business here: it's a question mark, even when it's the one you've spotted.
  const MEDAL = { gold: ['GOLD', 'named first time'], silver: ['SILVER', 'named second time'], bronze: ['BRONZE', 'named third time'], wood: ['WOOD', 'named after three tries'] };
  const AT = { coast: 'at the coast', grassland: 'on the grassland' }, at = id => AT[id] || 'in the ' + id;
  const when = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const PAGE = 9;                                          // birds to a page
  let tab = habitat.id, leaf = 0;                         // the tab open, and the page of it
  const SCENE_NAMES = { misty: 'In the mist' }, sceneName = s => SCENE_NAMES[s] || s[0].toUpperCase() + s.slice(1);
  /** A tab's postcards: its habitat's three scenes, pinned in at a slant, but only those you've watched in (today's, with a red
   *  pin, counts already); the rest are outlines of where they'll go. The vagrants' are of where each was first found. */
  function postcards(t) {
    const h = HABITATS.find(x => x.id === t.id), sceneOf = (date, id) => { const x = HABITATS.find(y => y.id === id); return x && [x, HideDay.sceneOn(date, x, HABITATS)]; };
    let places;
    if (h) {
      const been = new Set([day.place].concat(Object.entries(notes.days || {}).filter(([, d]) => d && d.place === h.id).map(([date]) => HideDay.sceneOn(date, h, HABITATS))));
      places = h.SCENES.map(sc => [h, sc, been.has(sc)]);
    } else {
      const seen = new Map();
      t.birds.forEach(e => { const p = e.seen && sceneOf(e.seen.first, e.seen.places[0]); if (p) seen.set(p[1], p); });
      places = [...seen.values()].slice(-3).map(([x, sc]) => [x, sc, true]);
    }
    if (!places.length) return '';
    const caption = (x, sc) => h ? sceneName(sc.scene) : x.name;
    const words = places.map(([x, sc, got]) => got ? caption(x, sc) + (sc === day.place ? ', where you are today' : '') : 'one not visited yet').join('; ');
    return '<div class="hide-postcards" role="img" aria-label="Postcards: ' + esc(words) + '">' + places.map(([x, sc, got]) => !got ? '<figure class="hide-postcard hide-unvisited"><span class="hide-unseen" data-big="3" data-ink="white" data-words="?"></span><figcaption></figcaption></figure>' :
      '<figure class="hide-postcard' + (sc === day.place ? ' today' : '') + '"><img src="postcards/' + x.id + '-' + sc.scene + '.png" alt="" width="120" height="80">' +
      '<figcaption data-caption="' + esc(caption(x, sc).toUpperCase()) + '"></figcaption></figure>').join('') + '</div>';
  }
  /** The left-hand page: the tab's name, how much of it is found, its postcards (or, naming a bird, your close-up of it), and what to do. */
  function bookLeft(now, t) {
    const stray = now === day.vagrant, met = t.birds.filter(e => e.seen || found.has(e.bird.id)).length;
    return heading(t.name) + '<p>' + penned(t.id === 'vagrants' ? (met ? met + (met === 1 ? ' bird' : ' birds') + ' found a long way from home.' : 'None yet. A vagrant turns up somewhere every day.') : met + ' of ' + t.birds.length + ' found.', 1, 'ink') + '</p>' +
      (now ? '<p class="note">' + penned(stray ? 'This one isn\'t in this habitat. You\'re on your own.' : 'Here it is, in colour. Which name fits? Looked up, it can be silver at best.', 1, 'soft') + '</p>' : postcards(t)) +
      '<button type="button" class="button primary hide-plank" data-shut>' + penned(now ? 'Back to the names' : 'Close the book', 1, 'cream') + '</button>';
  }
  /** The tabs, sticking out of the book's edge: a colour and a little picture for each place. */
  const bookTabs = (tabs, t) => tabs.map(x => '<button type="button" role="tab" class="hide-tab" aria-selected="' + (x === t) + '" aria-label="' + esc(x.name) + '" title="' + esc(x.name) + '" data-tab="' + x.id + '"></button>').join('');
  /** The right-hand page: the tab's birds. */
  function bookRight(now, tabs, t) {
    const here = t.id === habitat.id, stray = now === day.vagrant;
    const tile = e => {
      const b = e.bird, s = e.seen, met = !!s || found.has(b.id), tries = [s && s.best, found.has(b.id) && triesOf()[b.id]].filter(Boolean);
      const m = tries.length ? HideNotebook.medal(Math.min(...tries)) : null;                // (the best frame it's earned: on a watch that counted, or today's, practice or not)
      const times = s && (s.times === 1 ? 'once' : s.times + ' times'), where = s && s.places[0];
      const words = met ? b.names[0] + (m ? ', ' + MEDAL[m][0].toLowerCase() + ', ' + MEDAL[m][1] : '') + (s ? ', seen ' + times + ', first on ' + when(s.first) + (where ? ', ' + at(where) : '') : ', found today') : 'Not found yet';
      const tip = met ? s ? ['SEEN ' + times.toUpperCase(), 'FIRST ' + when(s.first).toUpperCase()].concat(where ? [at(where).toUpperCase()] : []) : ['FOUND TODAY'] : [];
      return '<li><button type="button" class="hide-tile ' + (found.has(b.id) ? 'today' : met ? 'met' : 'unknown') + (m ? ' ' + m : '') + '" aria-label="' + esc(words + ', ' + rarity(b) + (met ? ', has a fact file' : '')) + '"' + (met ? ' data-bird="' + esc(b.names[0]) + '"' : '') + (tip.length ? ' data-tip="' + esc(tip.join('|')) + '"' : '') + '>' +
        '<span class="hide-frame"><img src="' + pix(b) + '" alt="" width="96" height="96">' + seal(b) + '</span><span class="hide-name"' + (met ? ' data-name="' + esc(b.names[0].toUpperCase()) + '"' : '') + '></span></button></li>';
    };
    const mystery = (big, words) => '<li class="hide-mystery' + (big ? ' now' : '') + '"><span class="hide-frame" role="img" aria-label="' + words + '">' + penned('?', 3, 'ink', null, 'one') + '</span><span class="hide-name"></span></li>';
    const rest = t.birds.filter(e => !(here && e.bird === now));
    // In the order of the book (commons, then scarce, then rare), with the bird you're naming, if any, first on today's tab. (Which
    // birds are about today is on the poster in the hide, not here.)
    const items = (here && stray ? [mystery(true, 'The bird you\'ve spotted: not from here')] : here && now ? ['<li class="now"><span class="hide-frame"><img src="' + pix(now) + '" alt="The bird you\'ve spotted" width="96" height="96"></span><span class="hide-name"></span></li>'] : [])
      .concat(rest.map(tile));
    const pages = Math.max(1, Math.ceil(items.length / PAGE)), p = Math.min(leaf, pages - 1), on = items.slice(p * PAGE, p * PAGE + PAGE);
    while (on.length < PAGE) on.push('<li class="hide-blank" aria-hidden="true"><span class="hide-frame"></span><span class="hide-name"></span></li>');   // (keeping its place, so every page is the same size)
    return '<div role="tabpanel" aria-label="' + esc(t.name) + ', page ' + (p + 1) + ' of ' + pages + '"><ul>' + on.join('') + '</ul></div>' +
      (t.id === 'vagrants' && !rest.length ? '<p class="note hide-none">' + penned('Spot a bird that shouldn\'t be where you find it, and it goes here.', 1, 'soft') + '</p>' : '') +
      '<div class="hide-pager"><button type="button" class="hide-turn" data-leaf="-1" aria-label="Page before"' + (p ? '' : ' disabled') + '><span aria-hidden="true" data-big="2" data-words="<"></span></button><span class="hide-page-no" aria-live="polite">' + penned('Page ' + (p + 1) + ' of ' + pages, 1, 'soft') + '</span>' +
      '<button type="button" class="hide-turn" data-leaf="1" aria-label="Next page"' + (p < pages - 1 ? '' : ' disabled') + '><span aria-hidden="true" data-big="2" data-words=">"></span></button></div>' +
      '<span class="hide-tip" hidden></span>';
  }
  const drawnFrames = new Map();                          // the frames drawn so far, as pictures
  const framed = (kind, size, seed) => { const k = kind + size + '|' + seed; if (!drawnFrames.has(k)) drawnFrames.set(k, HideBook.frame(kind, size, seed).toDataURL()); return drawnFrames.get(k); };
  /** Frames every `[data-medal]` square within, as in the notebook (the end of the day, a bird just named, how to play). */
  const frameAll = within => within.querySelectorAll('.hide-frame[data-medal]').forEach(f => { const w = Math.round(f.clientWidth / cell); if (w > 4) f.style.backgroundImage = 'url(' + framed(f.dataset.medal, Math.max(8, w), 1) + ')'; });
  /** Draws the book's pages for the tab that's open, in the hide's lettering. */
  function fillBook(guide, now) {
    const tabs = HideNotebook.tabs(notes, HideBirds, HABITATS), t = tabs.find(x => x.id === tab);
    guide.querySelector('.hide-page-left').innerHTML = bookLeft(now, t);
    guide.querySelector('.hide-page-right').innerHTML = bookRight(now, tabs, t);
    guide.querySelector('.hide-tabs').innerHTML = bookTabs(tabs, t);
    if (now && guide.querySelector('.hide-page-left h2')) guide.querySelector('.hide-page-left h2').after(pending.shot);
    guide.querySelectorAll('.hide-tab').forEach(b => b.append(HideBook.tab(b.dataset.tab, cell)));
    guide.querySelectorAll('.hide-postcard figcaption[data-caption]').forEach(f => { const c = HidePixels.words(f.dataset.caption, 1, [70, 48, 34]); c.setAttribute('aria-hidden', 'true'); c.style.width = c.width * cell * 0.75 + 'px'; f.append(c); });
    pencil(guide);
    dress();
    guide.querySelectorAll('.hide-frame').forEach((f, i) => {
      const li = f.closest('li'), t = f.closest('.hide-tile'), kind = li.classList.contains('hide-blank') ? null : li.classList.contains('now') ? 'now' : t && ['gold', 'silver', 'bronze', 'wood'].find(m => t.classList.contains(m)) || 'pencil';
      if (kind) f.style.backgroundImage = 'url(' + framed(kind, Math.max(12, Math.round(f.clientWidth / cell)), 1) + ')';   // (all drawn by the same hand: the same wobble on every one)
    });
    if (now && now !== day.vagrant && guide.querySelector('.now img')) sharpen(guide.querySelector('.now img'), now);
    HideBook.dress(guide, cell);
  }
  let turning = false;                                    // the cover's on the move
  async function openBook() {
    if (turning) return;
    turning = true;
    const now = pending && pending.bird, calm = still.matches;
    if (now) tried.get(now.id).read = true;
    tab = habitat.id; leaf = 0;
    card.innerHTML = '<div class="hide-guide"><div class="hide-page-left"></div><div class="hide-page-right"></div><div class="hide-tabs" role="tablist" aria-label="The notebook\'s pages"></div></div>';
    card.classList.add('reading');
    const guide = card.querySelector('.hide-guide');
    if (!calm) guide.classList.add('turning');             // (the left-hand page isn't there until the cover lands on it)
    card.showModal();
    fillBook(guide, now);
    card.onclick = e => {
      const to = e.target.closest('[data-tab]'), b = e.target.closest('.hide-tile[data-tip]');
      if (to && to.dataset.tab !== tab) { tab = to.dataset.tab; leaf = 0; pinned = null; fillBook(guide, now); guide.querySelector('[data-tab="' + tab + '"]').focus({ preventScroll: true }); return; }
      const turn = e.target.closest('[data-leaf]');
      if (turn && !turn.disabled) {
        const by = +turn.dataset.leaf;
        leaf = Math.max(0, leaf + by); pinned = null; fillBook(guide, now);
        const same = guide.querySelector('[data-leaf="' + by + '"]');
        (same.disabled ? guide.querySelector('[data-leaf="' + -by + '"]') : same).focus({ preventScroll: true });
        return;
      }
      const facts = e.target.closest('[data-facts]');
      if (facts) { factFile(facts.dataset.facts); return; }
      if (b && b.dataset.bird && !e.detail && shown === b) { factFile(b.dataset.bird); return; }   // (from the keyboard: Enter on a found bird)
      if (b) { pinned = pinned === b ? null : b; tag(pinned); return; }
      if (pinned && !e.target.closest('.hide-tip')) { pinned = null; tag(null); }
      if (e.target.closest('[data-shut]')) shutBook();
    };
    guide.querySelector('[data-shut]').focus({ preventScroll: true });
    if (!calm) await HideBook.swing(guide, cell, 1);
    guide.classList.remove('turning');
    turning = false;
    if (guide.isConnected && !guide.contains(document.activeElement)) guide.querySelector('[data-shut]').focus({ preventScroll: true });   // (the left-hand page was hidden till the cover landed)
  }
  // A tile's tag: shown while it's hovered or focused, or after a click or tap till another. Clicked or tapped, a found bird's tag has
  // a Fact file button: on purpose, two steps, so a slip of the finger never takes you out of the game.
  let pinned = null, shown = null;
  /** A found bird's fact file, on the site, in a tab of its own (so today's watch carries on here). */
  const factFile = name => window.open('../?bird=' + encodeURIComponent(name.replace(/ /g, '-')), '_blank', 'noopener');
  function tag(b) {
    const tip = card.querySelector('.hide-tip');
    if (!tip) return;
    const was = shown, had = !!tip.querySelector('[data-facts]');
    shown = b && b.dataset.tip ? b : null;
    if (!shown) { tip.hidden = true; return; }
    if (shown === was && !tip.hidden && had === (b === pinned && !!b.dataset.bird)) return;   // (already up as it is: never redrawn under a click)
    const lines = b.dataset.tip.split('|'), box = tip.parentElement.getBoundingClientRect(), r = b.getBoundingClientRect(), w = HidePixels.tag(lines, 7).width * cell;
    const middle = r.left - box.left + r.width / 2, left = Math.max(0, Math.min(box.width - w, middle - w / 2));
    const c = HidePixels.tag(lines, 7, (middle - left) / cell);      // (pushed in from the page's edge, its tip still over its bird)
    c.style.width = w + 'px'; c.style.height = c.height * cell + 'px';
    c.setAttribute('aria-hidden', 'true');
    tip.replaceChildren(c);
    if (b === pinned && b.dataset.bird) {
      tip.insertAdjacentHTML('beforeend', '<button type="button" class="button hide-plank hide-facts" data-facts="' + esc(b.dataset.bird) + '" aria-label="Open the fact file for ' + esc(b.dataset.bird) + '">' + penned('Fact file', 1, 'ink') + '</button>');
      letter(tip);
    }
    tip.style.left = left + 'px';
    tip.style.top = b.querySelector('.hide-frame').getBoundingClientRect().bottom - box.top - 2 + 'px';   // (hanging from its sticker, pointing up at it)
    tip.hidden = false;
  }
  card.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && card.classList.contains('reading')) tag(e.target.closest('.hide-tile') || pinned); });
  card.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && !e.relatedTarget?.closest?.('.hide-tile')) tag(pinned); });
  card.addEventListener('focusin', e => { if (card.classList.contains('reading')) tag(e.target.closest('.hide-tile') || pinned); });
  // Arrow keys move between the tabs, as tabs do
  card.addEventListener('keydown', e => {
    const t = e.target.closest('.hide-tab');
    if (!t || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const all = [...card.querySelectorAll('.hide-tab')], next = all[(all.indexOf(t) + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
    next.click();
  });
  async function shutBook() {
    const guide = card.querySelector('.hide-guide');
    if (turning || !guide) return;
    turning = true;
    card.scrollTop = 0;
    if (!still.matches) { guide.classList.add('turning'); await HideBook.swing(guide, cell, -1); }
    turning = false;
    if (!guide.isConnected) return;
    if (over) return showEnd();
    card.close();
    card.classList.remove('reading');
    if (pending) ask(pending.bird, pending.shot); else prop('glasses').focus({ preventScroll: true });
  }
  /** Writes each found bird's name under its sticker in the hide's lettering, on as many lines as it needs, every name the same
   *  size: smaller all round if one long word wouldn't fit its column. */
  function pencil(within) {
    const names = [...within.querySelectorAll('.hide-name[data-name]')];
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
    const widest = Math.max(...drawn.flat().map(c => c.width)), lines = Math.max(...drawn.map(d => d.length)), tall = drawn.flat()[0].height;
    const k = Math.min(cell, room / widest, (names[0].clientHeight - 2 * (lines - 1)) / (lines * tall));   // (every name fits its place, which is the same height for all)
    names.forEach((n, i) => { drawn[i].forEach(c => { c.style.width = c.width * k + 'px'; }); n.replaceChildren(...drawn[i]); });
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
    $('#practice').textContent = practice ? 'Practice' : '';
  }
  function named(bird, wrong, read) {
    const name = bird.names[0], m = HideNotebook.medal(Math.max(wrong + 1, read ? 2 : 1));
    pending = null;
    found.set(bird.id, { wrong, read, turn: found.size });
    keep();
    tally();
    const all = birdsFound() === day.birds.length, caught = found.has(day.vagrant.id), done = all && (caught || state === 'gone');
    card.innerHTML = '<img class="sticker-big" src="' + small(bird) + '" alt="" width="96" height="96">' + heading(name) + '<p>' + penned(bird.sci, 1, 'soft') + '</p><p>' +
      penned((isVagrant(bird) ? 'A vagrant! ' : '') + clue(bird), 1, 'ink') + '</p><p class="hide-medal"><span class="hide-frame" data-medal="' + m + '"></span>' + penned(MEDAL[m][0][0] + MEDAL[m][0].slice(1).toLowerCase() + ': ' + MEDAL[m][1] + '.', 1, 'ink', '', 'left') + '</p>' + (all && !caught ? '<p class="note hide-offer">' + penned(offer(state), 1, 'soft') + '</p>' : '') +
      '<div class="hide-names">' + (all ? '<button type="button" class="button primary hide-plank" data-done>' + penned('Finish', 1, 'cream') + '</button>' : '') + (done ? '' : '<button type="button" class="button hide-plank' + (all ? '' : ' primary') + '" data-on>' + penned(all ? 'Keep looking' : 'Keep watching', 1, all ? 'ink' : 'cream') + '</button>') + '</div>';
    sharpen(card.querySelector('.sticker-big'), bird);
    frameAll(card);
    card.querySelector('.button').focus();
    say(all ? (caught ? 'All fifteen named, and the vagrant too.' : offer(state)) : inside ? INSIDE : 'Find another, or zoom out to look round.');
    if (all) $('#finish').hidden = false;
    card.onclick = e => { if (e.target.closest('[data-done]')) finish('All fifteen named.'); else if (e.target.closest('[data-on]')) card.close(); };
  }
  function finish(why) {
    if (over) return;
    over = true;
    $('#alert').hidden = true;
    card.classList.remove('reading');
    if (!going) settle();
    keep();
    tally();
    scoreNow();
    chalkUp();
    // The day in medals: each bird in its frame, as in the notebook; the ones missed as shapes, unnamed, and a vagrant missed not even
    // that: a bird not found stays a mystery
    // (no tally of medals in words: each was shown as the bird was named, and the frames below say it again)
    const missed = day.birds.filter(b => !found.has(b.id)), v = day.vagrant, tries = triesOf();
    ending = heading((practice ? 'Practice: ' : '') + birdsFound() + ' of ' + day.birds.length + ' found') + '<p>' + penned(why + (Object.keys(tries).length ? '' : ' No birds named this time.'), 1, 'ink') + '</p>' +
      '<div class="hide-row">' + day.birds.concat(v).map(b => { const m = tries[b.id] && HideNotebook.medal(tries[b.id]);
        if (!m && b === v) return '<span class="hide-frame missed hide-unknown-vagrant" role="img" aria-label="The vagrant, not found"><span aria-hidden="true" data-big="2" data-ink="soft" data-words="?"></span></span>';
        return '<span class="hide-frame' + (m ? '' : ' missed') + '"' + (m ? ' data-medal="' + m + '"' : '') + '><img src="' + pix(b) + '" alt="' + (m ? esc(b.names[0]) + ', ' + m : 'Not found') + '" width="96" height="96"></span>'; }).join('') + '</div>' +
      '<p class="note">' + penned(found.has(v.id) ? 'And you caught the vagrant, the ' + v.names[0] + '.' : missed.length ? 'Some birds got away, and so did the vagrant.' : 'The vagrant got away.', 1, 'soft') + '</p>' +
      '<p class="note">' + penned(practice ? 'Only your first watch of the day counts' + (earlier ? ': it found ' + (earlier.birds || []).length + ' of ' + day.birds.length : '') + '. Practice isn\'t written down.' : 'Every bird you named is in your notebook.', 1, 'soft') + '</p>' +
      '<div class="hide-names"><button type="button" class="button primary hide-plank" data-again>' + penned('Watch again, for practice', 1, 'cream') + '</button><button type="button" class="button hide-plank" data-book>' + penned('Open your notebook', 1, 'ink') + '</button></div>';
    showEnd();
  }
  let ending = '';
  /** The day's result, again: after the watch, and when the notebook's shut. */
  function showEnd() {
    card.classList.remove('reading');
    card.innerHTML = ending;
    if (!card.open) card.showModal();
    frameAll(card);
    card.onclick = e => { if (e.target.closest('[data-again]')) location.reload(); else if (e.target.closest('[data-book]')) openBook(); };
  }

  // Escape shuts the book; it leaves any other card too, except the last
  card.addEventListener('cancel', e => { if (over) e.preventDefault(); else if (card.classList.contains('reading')) { e.preventDefault(); shutBook(); } });
  // (`close` comes a moment late: by then another card, or the book, may be open in its place)
  card.addEventListener('close', () => { if (over || !open || card.open) return; card.classList.remove('reading'); label(); if (inside && !going) prop(pending ? 'book' : 'glasses').focus({ preventScroll: true }); else if (!inside) canvas.focus({ preventScroll: true }); });
  $('#finish').addEventListener('click', () => finish('All fifteen named.'));


  /** For the screen checks, which play it as a person would: the clock, and each bird about now, with where to look for it. */
  window.hideNow = () => ({ friends: boardRows(), wall: hide && hide.onTheWall, clock, wallClock: hide && hide.peek(), inside: inside || going, left: until - clock, powers: { tea: remaining('tea'), sandwich: remaining('sandwich') }, glasses: look.zoom === view.ZOOM, found: [...found.keys()], vagrant: day.vagrant.id, birds: view.seen().map(s => { const r = canvas.getBoundingClientRect(); return { id: s.bird.id, name: s.bird.names[0], part: s.part, flying: s.at.flying, x: r.left + s.x * cell, y: r.top + s.y * cell, inside: inEyepiece(s.x, s.y, 0.8) }; }) });

  // Opened over the app, its cross asks the app to shut it; on a page of its own, it's a link to the app
  if (window.parent !== window) document.querySelector('.hide-home').addEventListener('click', e => { e.preventDefault(); window.parent.postMessage('leave the hide', location.origin); });

  // ---------- Start ----------
  const ready = everyone.map(b => { const i = new Image(); i.src = small(b); return i; });     // the stickers, here before they're wanted
  $('#meter').hidden = !asked.has('fps');
  tell();
  tally();
  hide = hideShutter($('#shutter'), view.picture, day.place.id);
  hide.time(clock, until);
  hide.friends = boardRows();
  fit();
  friendsNow();
  scoreNow();                                                                                    // (anything not sent last time)
  window.addEventListener('pagehide', () => scoreNow(true));
  new ResizeObserver(fit).observe(box);
  raise(false);
  settle();
  // (the buttons on the scene, in the hide's lettering too; drawn once the scene knows its pixel size)
  $('#open').innerHTML = penned('Open the shutter', 1, 'cream', '', 'one') + (practice ? penned(', for practice', 1, 'cream', 'for practice', 'one') : '');   // (on two lines: one was too wide for a phone)
  $('#back').insertAdjacentHTML('beforeend', penned('Back inside', 1, 'ink', '', 'one'));
  new ResizeObserver(() => requestAnimationFrame(() => { document.querySelectorAll('#view .hide-penned').forEach(h => h.replaceChildren()); letter($('#view')); })).observe($('#view'));
  say((practice ? 'Practice: you\'ve had today\'s watch, so this one won\'t count. ' : '') + 'Fifteen birds use this ' + habitat.name.toLowerCase() + ' today, and one that shouldn\'t be here. ' + WORDS.until);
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
