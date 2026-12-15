  // ===== Part: How your birds are doing: the IUCN Red List as it touches your list. (docs/js/app/93-status.js) =====
  // The numbers come from statusSummary_ and threatenedNear_ (dashboard-data.js, tested). AviList gives each species'
  // current Red List category, not its trend, so this says where your birds stand, not whether they're rising or falling.

  // The Red List's own colours, as the IUCN uses them
  const RED_LIST = { CR: { name: 'Critically Endangered', colour: '#d81e05' }, EN: { name: 'Endangered', colour: '#fc7f3f' }, VU: { name: 'Vulnerable', colour: '#f9e814' },
    NT: { name: 'Near Threatened', colour: '#cce226' }, LC: { name: 'Least Concern', colour: '#60c659' }, DD: { name: 'Data Deficient', colour: '#d1d1c6' } };
  const STATUS_FIRST = 12;
  let statusAll = false, statusShow = 'threatened';             // which list: threatened, or Near Threatened
  const statusBadge = code => '<span class="rl-badge rl-' + code + '" title="' + esc(RED_LIST[code].name) + '">' + code + '</span>';

  function renderStatus(d) {
    const box = $('#status-body');
    if (!box) return;
    const s = statusSummary_(d.lifers, checklist), n = s.threatened.length;
    const share = c => (s.assessed ? 100 * c.mine / s.assessed : 0);
    box.innerHTML =
      '<p class="status-lead"><strong>' + num(n) + '</strong> of your ' + num(s.assessed + s.unassessed) + ' lifers ' + (n === 1 ? 'is' : 'are') +
        ' threatened with extinction (Vulnerable or worse on the IUCN Red List): ' + num(n) + ' of the world\'s ' + num(s.threatenedWorld) + ' threatened birds.' +
        (s.unassessed ? ' <span class="status-unassessed">(' + num(s.unassessed) + ' of yours aren\'t assessed yet, many of them newly split species.)</span>' : '') + '</p>' +
      // Your lifers by category: one bar, in the Red List's colours, the world's count beside each
      '<div class="rl-bar" role="img" aria-label="' + esc(s.cats.filter(c => c.mine).map(c => num(c.mine) + ' ' + RED_LIST[c.code].name).join(', ')) + '">' +
        s.cats.filter(c => c.mine).map(c => '<span class="rl-' + c.code + '" style="flex-grow:' + share(c).toFixed(2) + '"></span>').join('') + '</div>' +
      '<ul class="rl-key">' + s.cats.map(c => '<li>' + statusBadge(c.code) + '<span class="rl-key-name">' + esc(RED_LIST[c.code].name) + '</span>' +
        '<span class="rl-key-n"><strong>' + num(c.mine) + '</strong> of ' + num(c.world) + '</span></li>').join('') +
        (s.unassessed ? '<li><span class="rl-badge rl-NA" title="Not yet assessed">–</span><span class="rl-key-name">Not yet assessed</span><span class="rl-key-n"><strong>' + num(s.unassessed) + '</strong></span></li>' : '') + '</ul>' +
      // Your threatened birds, most at risk first
      // (a switch: the threatened ones, or the Near Threatened, the next step down the list)
      (n || s.nearThreatened.length ? (() => { const nt = statusShow === 'near' && s.nearThreatened.length ? s.nearThreatened : s.threatened; return '<div class="status-birds-top"><h3 class="status-head">Your birds most at risk</h3>' +
        '<div class="mode-switch status-switch" role="radiogroup" aria-label="Which birds to show" data-mode="' + (statusShow === 'near' ? 'near' : 'threatened') + '">' +
        '<button type="button" role="radio" data-status-show="threatened" aria-checked="' + (statusShow !== 'near') + '">Threatened <span>' + num(n) + '</span></button>' +
        '<button type="button" role="radio" data-status-show="near" aria-checked="' + (statusShow === 'near') + '">Near Threatened <span>' + num(s.nearThreatened.length) + '</span></button></div></div>' +
        (nt.length ? '' : '<p class="ai-note">None on your list.</p>') + '<ul class="status-birds">' + (statusAll ? nt : nt.slice(0, STATUS_FIRST)).map(t => {
        const sp = checklist.species[t.i];
        return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 52) + '<span class="status-bird-text">' + birdButton(sp.sci, esc(sp.common)) +
          '<span class="status-bird-meta">' + statusBadge(t.code) + ' ' + esc(RED_LIST[t.code].name) + (t.date ? ' · first seen ' + esc(date(new Date(t.date + 'T12:00:00'))) : '') + '</span></span></li>';
      }).join('') + '</ul>' +
        (nt.length > STATUS_FIRST ? '<button type="button" class="text-button" data-status-all>' + (statusAll ? 'Show fewer' : 'Show all ' + num(nt.length)) + '</button>' : ''); })() : '') +
      // The families of yours most at risk
      (s.families.length ? '<h3 class="status-head">Your families most at risk</h3><ul class="status-fams">' + s.families.map(f =>
        '<li><span class="status-fam-name">' + esc(f.familyEn) + '</span><span class="status-fam-n">' + num(f.mine) + ' of its ' + num(f.threatened) + ' threatened species</span>' +
        '<span class="status-fam-bar" aria-hidden="true"><i style="width:' + (100 * f.mine / Math.max(1, f.threatened)).toFixed(1) + '%"></i></span></li>').join('') + '</ul>' : '') +
      // Near you
      '<h3 class="status-head">Threatened birds near you</h3>' +
      '<p class="caption">Threatened and Near Threatened birds reported to eBird in the last 30 days within 25 km of you, and not on your list yet: a chance to see one, and to add to what\'s known about it.</p>' +
      '<p><button type="button" class="button" data-status-near>📍 Look near me</button></p><div id="status-near" aria-live="polite"></div>' +
      '<p class="ai-note">Red List categories from the IUCN, as given in AviList. They say how much risk a species faces now, not whether its numbers are rising or falling.</p>';
  }

  $('#status-body').addEventListener('click', e => {
    if (e.target.closest('[data-status-all]')) { statusAll = !statusAll; renderStatus(current.d); return; }
    const show = e.target.closest('[data-status-show]');
    if (show) { statusShow = show.dataset.statusShow; statusAll = false; renderStatus(current.d);
      const again = $('#status-body [data-status-show="' + statusShow + '"]'); if (again) again.focus(); return; }
    if (!e.target.closest('[data-status-near]')) return;
    const out = $('#status-near');
    if (!navigator.geolocation) { out.innerHTML = '<p class="ai-note">This browser can\'t tell where you are.</p>'; return; }
    out.innerHTML = '<p class="working">Finding where you are (your browser will ask first)…</p>';
    navigator.geolocation.getCurrentPosition(async pos => {
      const round = x => Math.round(x * 100) / 100;                // to about a kilometre, as Around me sends it
      out.innerHTML = '<p class="working">Asking eBird…</p>';
      try {
        const reply = await askLyrebird({ action: 'recent', near: { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude), km: NEAR_ME_KM } });
        if (!reply || !reply.ok) throw new Error((reply && reply.message) || 'no answer');
        const near = threatenedNear_(reply, checklist, new Set(current.d.lifers.map(l => l.i)));
        out.innerHTML = near.length ? '<ul class="status-birds">' + near.map(t => {
          const sp = checklist.species[t.i];
          return '<li>' + birdIcon(sp.sci, sp.family, sp.order, 52) + '<span class="status-bird-text">' + birdButton(sp.sci, esc(sp.common)) +
            '<span class="status-bird-meta">' + statusBadge(t.code) + ' ' + esc(RED_LIST[t.code].name) + '</span>' +
            '<span class="status-bird-meta">' + esc(placeLabel_(t.loc) || 'A reported sighting') + (t.date ? ', ' + esc(date(new Date(String(t.date).slice(0, 10) + 'T12:00:00'))) : '') + '</span></span></li>';
        }).join('') + '</ul>' : '<p class="ai-note">No threatened or Near Threatened birds new for you have been reported near you lately.</p>';
      } catch (err) {
        out.innerHTML = '<p class="ai-note">Sorry, eBird couldn\'t be asked just now (' + esc(err.message) + ').</p>';
      }
    }, err => {
      out.innerHTML = '<p class="ai-note">' + (err.code === 1 ? 'No problem: your location stays private.' : 'Your location couldn\'t be found just now.') + '</p>';
    }, { maximumAge: 10 * 60 * 1000, timeout: 15000 });
  });
