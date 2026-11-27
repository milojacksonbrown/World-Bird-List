  // ===== Part: Starting up, and the end of the page's one function. (docs/js/app/99-start.js) =====
  // …and whenever the page's height changes for any other reason (text appearing or
  // disappearing, sections shown or hidden), so the route always fits the final layout
  if (window.ResizeObserver) new ResizeObserver(redrawTrail).observe(document.body);

  init();
  redrawTrail();
})();
