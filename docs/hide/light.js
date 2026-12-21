// The Hide's light: the afternoon goes as the watch does. `gone` is how much of the watch has passed, 0 to 1. A snack makes the
// watch longer, so it puts the sun back up a little.
(function (root) {
  'use strict';
  const blend = (a, b, k) => a.map((v, n) => v + (b[n] - v) * k), clamp = v => Math.min(1, Math.max(0, v));
  /** Goes through [when, colour] stops in order, blending between them. */
  const along = (stops, at) => { const n = Math.max(1, stops.findIndex(s => s[0] >= at)), [a, b] = [stops[n - 1], stops[n]]; return blend(a[1], b[1], clamp((at - a[0]) / (b[0] - a[0]))); };
  // What the scene's colours are multiplied by: plain day, gold, then dusk. Never lower than about 0.7, or lookalikes couldn't be told apart
  const SCENE = [[0, [1, 1, 1]], [0.5, [1, 1, 1]], [0.82, [1, 0.88, 0.72]], [1, [0.78, 0.7, 0.76]]];
  const SKY = [[0, [120, 178, 200]], [0.5, [132, 180, 192]], [0.82, [232, 150, 84]], [1, [58, 56, 96]]];
  const tint = gone => along(SCENE, clamp(gone));

  const WIDE = 36, HIGH = 20;
  /** The dial, like the moon dial on an old clock: a disc with the sun on one side and the moon on the other turns behind an arch. */
  function dial(gone) {
    const g = clamp(gone), cx = WIDE / 2 - 0.5, cy = HIGH - 3, sky = along(SKY, g), turn = (-50 + 150 * g) * Math.PI / 180;     // the sun's a little past its rise at first, and just down at the end
    const at = a => [cx + Math.sin(a) * 10.5, cy - Math.cos(a) * 10.5], sun = at(turn), moon = at(turn + Math.PI);
    return HidePixels.paint(WIDE, HIGH, (x, y) => {
      const r = Math.hypot(x - cx, y - cy);
      if (y >= cy) return y === cy ? [150, 108, 66] : x < 1 || x > WIDE - 2 ? null : [92, 62, 40];                           // the wooden sill
      if (r > 17.4) return null;
      if (r > 15.2) return r > 16.4 ? [92, 62, 40] : [150, 108, 66];                                                        // the arch
      const s = Math.hypot(x - sun[0], y - sun[1]), m = Math.hypot(x - moon[0], y - moon[1]);
      if (s < 3.3) return [250, 206, 84];
      if (s < 5.2 && Math.round(Math.atan2(y - sun[1], x - sun[0]) / (Math.PI / 4) * 2) % 2 === 0) return [240, 170, 60];     // its rays
      if (m < 3.4) return Math.hypot(x - moon[0] - 1.6, y - moon[1] + 1) < 2.6 ? sky : [238, 232, 208];                      // a crescent
      if (g > 0.86 && HidePixels.speck(x, y + 40) > 0.96) return [226, 220, 200];                                           // the first stars
      return sky;
    });
  }
  root.HideLight = { tint, dial };
  if (typeof module !== 'undefined') module.exports = root.HideLight;
})(typeof window === 'undefined' ? globalThis : window);
