  // ===== Part: Maps on a phone: a sheet in place of pop-ups, bigger controls, full screen, a quieter credit. (docs/js/app/68-mapkit.js) =====
  // Shared by Explore's map, Plan my trip's and Your trips'. Tested at phone size: a pop-up on a 260 px map ran off its
  // top and covered the zoom buttons, a tap on the land changed the place, and the controls were 30 px (a finger needs 44).

  /** Fingers, not a mouse: a phone-sized screen, or a touch screen. */
  const touchy = () => matchMedia('(max-width: 640px)').matches || matchMedia('(pointer: coarse)').matches;

  // ---------- The sheet: a place's details along the bottom of the screen, the map left free above it ----------
  // A short card at first (the place and its count); a tap on its handle, or a swipe up, shows all of it; a swipe down,
  // its ×, Escape or a tap on the map closes it. It sits above the phone's tab bar (or the screen's foot, full screen).
  let sheetOn = null;                                        // { marker, onClose } while it's open
  function openSheet(marker, html, extra) {
    closeSheet();
    const box = $('#map-sheet');
    box.querySelector('.map-sheet-body').innerHTML = html;
    box.classList.remove('full');
    box.querySelector('.map-sheet-grip').setAttribute('aria-expanded', 'false');
    box.hidden = false;
    sheetOn = { marker, onClose: extra && extra.onClose };
    const el = marker && marker.getElement && marker.getElement();
    if (el) el.classList.add('picked');
    placeOverlays();
    if (extra && extra.onOpen) extra.onOpen(box);
    keepClearOfSheet(marker);
    box.querySelector('.map-sheet-close').focus({ preventScroll: true });
  }
  function closeSheet() {
    const box = $('#map-sheet');
    box.hidden = true;
    if (!sheetOn) return;
    const s = sheetOn;
    sheetOn = null;
    const el = s.marker && s.marker.getElement && s.marker.getElement();
    if (el) el.classList.remove('picked');
    placeOverlays();
    if (s.onClose) s.onClose();
  }
  /** The sheet and the "Back to the list" chip: above the tab bar (none full screen), the chip above the sheet. */
  function placeOverlays() {
    const tabs = document.querySelector('.tab-bar'), full = document.querySelector('.map-full');
    const foot = !full && tabs && getComputedStyle(tabs).display !== 'none' && !tabs.hidden ? Math.max(0, innerHeight - tabs.getBoundingClientRect().top) : 0;
    const sheet = $('#map-sheet');
    sheet.style.bottom = foot + 'px';
    const back = $('#map-back');
    back.style.bottom = (foot + (sheet.hidden ? 0 : sheet.offsetHeight) + 10) + 'px';
  }
  /** The marker the sheet is about, where it can be seen: the map brought on screen, the marker in the part above the sheet. */
  function keepClearOfSheet(marker) {
    const map = marker && marker._map;
    if (!map) return;
    let box = map.getContainer().getBoundingClientRect();
    const sheetTop = $('#map-sheet').getBoundingClientRect().top;
    if (box.top < 0 || Math.min(box.bottom, sheetTop) - Math.max(box.top, 0) < 180) {
      window.scrollBy({ top: box.top - 64, behavior: 'instant' });       // the map's top near the screen's (below the sticky bar)
      box = map.getContainer().getBoundingClientRect();
    }
    const top = Math.max(box.top, 0), bottom = Math.min(box.bottom, $('#map-sheet').getBoundingClientRect().top);
    const y = box.top + map.latLngToContainerPoint(marker.getLatLng()).y;
    if (y < top + 50 || y > bottom - 30) map.panBy([0, y - (top + bottom) / 2], { animate: true });
  }
  // The sheet's own controls: its ×, its handle (a tap, or a swipe up or down), Escape
  (() => {
    const box = $('#map-sheet');
    const grow = on => { box.classList.toggle('full', on); box.querySelector('.map-sheet-grip').setAttribute('aria-expanded', String(on)); placeOverlays(); };
    box.querySelector('.map-sheet-close').addEventListener('click', closeSheet);
    box.querySelector('.map-sheet-grip').addEventListener('click', () => grow(!box.classList.contains('full')));
    let startY = null;
    box.querySelector('.map-sheet-bar').addEventListener('touchstart', e => { startY = e.touches[0].clientY; }, { passive: true });
    box.querySelector('.map-sheet-bar').addEventListener('touchend', e => {
      if (startY === null) return;
      const dy = e.changedTouches[0].clientY - startY;
      startY = null;
      if (dy < -30) grow(true);
      else if (dy > 40) { if (box.classList.contains('full')) grow(false); else closeSheet(); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOn) closeSheet(); });
    addEventListener('resize', () => { if (sheetOn || !$('#map-back').hidden) placeOverlays(); });
  })();

  /**
   * A marker's details: in a pop-up with a mouse, in the sheet with fingers. html is a function (made when opened).
   * extra: { onOpen(box), onClose() } for both (a pop-up's open and close too).
   */
  function bindPlace(m, html, popupOpts, extra) {
    extra = extra || {};
    m._placeHtml = html;
    m._placeExtra = extra;
    if (touchy()) m.on('click', () => openSheet(m, html(), extra));
    else {
      m.bindPopup(html, popupOpts);
      if (extra.onOpen) m.on('popupopen', e => extra.onOpen(e.popup.getElement()));
      if (extra.onClose) m.on('popupclose', extra.onClose);
    }
    return m;
  }
  /** Opens a marker's details (from a list's 📍, say): its pop-up, or the sheet. */
  function openPlace(m) {
    if (m.getPopup()) m.openPopup();
    else if (m._placeHtml) openSheet(m, m._placeHtml(), m._placeExtra);
  }

  // ---------- A tap on the land: offered, not taken ----------
  // A finger tapping the map to steady it, or ending a pan a little off, used to change the whole search to that
  // country. With fingers, a tap now offers it ("Ireland: show its birds"); a mouse click still goes straight there.
  function landTap(map, e, name, go) {
    if (!touchy()) { go(); return; }
    if (sheetOn) { closeSheet(); return; }                  // the first tap closes the sheet, as tapping away does
    const pop = L.popup({ className: 'place-offer', closeButton: false, autoPan: false, offset: [0, -2] })
      .setLatLng(e.latlng).setContent('<button type="button" class="place-offer-go">' + esc(name) + ': show its birds →</button>').openOn(map);
    pop.getElement().querySelector('button').addEventListener('click', () => { map.closePopup(pop); go(); });
  }

  // ---------- Buttons on a map: fit the pins, full screen; a quieter credit; the sheet closed by a tap on the map ----------
  /**
   * o: { fit() -> LatLngBounds or null (what "Fit the pins" fits to; no button without it), fitMax,
   *      full: the element that fills the screen (the map and anything laid over it) }
   */
  function mapControls(map, o) {
    const Buttons = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const box = L.DomUtil.create('div', 'leaflet-bar map-buttons');
        const button = (cls, label, svg, act) => {
          const b = L.DomUtil.create('a', cls, box);
          b.href = '#'; b.setAttribute('role', 'button'); b.title = label; b.setAttribute('aria-label', label); b.innerHTML = svg;
          L.DomEvent.on(b, 'click', e => { L.DomEvent.preventDefault(e); L.DomEvent.stopPropagation(e); act(b); });
          return b;
        };
        if (o.fit) button('map-fit', 'Fit the pins', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/><circle cx="10" cy="10" r="2"/></svg>', () => {
          const b = o.fit();
          if (b && b.isValid()) map.fitBounds(b, { padding: [36, 36], maxZoom: o.fitMax || 12 });
        });
        if (o.full) button('map-full-button', 'Full screen', '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/></svg>', b => fullScreen(map, o.full, b));
        L.DomEvent.disableClickPropagation(box);
        return box;
      },
    });
    map.addControl(new Buttons());
    // The credit: with fingers, an ⓘ that opens to the full credit (two lines of it took a fifth of a phone's map)
    if (touchy()) {
      const credit = map.getContainer().querySelector('.leaflet-control-attribution');
      if (credit) {
        map.getContainer().classList.add('credit-compact');
        credit.setAttribute('title', 'Map credits');
        credit.addEventListener('click', e => { if (e.target.closest('a')) return; map.getContainer().classList.toggle('credit-open'); });
      }
    }
    map.on('click', () => { if (sheetOn && sheetOn.marker && sheetOn.marker._map === map) closeSheet(); });
  }
  /** The map (and what's laid over it) filling the screen, and back; Escape comes back too. */
  function fullScreen(map, el, button) {
    const on = !el.classList.contains('map-full');
    el.classList.toggle('map-full', on);
    document.body.classList.toggle('map-full-on', on);
    if (button) { button.title = on ? 'Leave full screen' : 'Full screen'; button.setAttribute('aria-label', button.title); button.setAttribute('aria-pressed', String(on)); }
    map.invalidateSize();
    placeOverlays();
    if (on) {
      const leave = e => { if (e.key === 'Escape' && !sheetOn && el.classList.contains('map-full')) { fullScreen(map, el, button); } };
      el._leave = leave;
      document.addEventListener('keydown', leave);
    } else if (el._leave) { document.removeEventListener('keydown', el._leave); el._leave = null; }
  }

  // The browser's Back button (or a swipe back) opens another section: full screen is left too, or the page couldn't scroll
  window.addEventListener('hashchange', () => {
    const b = document.querySelector('.map-full .map-full-button');
    if (b) b.click();
  });

  // ---------- "Back to the list": after a list's 📍 took you up to the map ----------
  let backTo = null;
  /** Remembers the list row to come back to, and shows the chip (on a phone, where the list is far below the map). */
  function offerBack(row) {
    if (!touchy() || !row) return;
    backTo = row;
    $('#map-back').hidden = false;
    placeOverlays();
  }
  function hideBack() { backTo = null; $('#map-back').hidden = true; }
  $('#map-back').addEventListener('click', () => {
    const row = backTo;
    hideBack();
    closeSheet();
    if (!row || !row.isConnected) return;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    const focus = row.querySelector('button, a');
    if (focus) focus.focus({ preventScroll: true });
  });
