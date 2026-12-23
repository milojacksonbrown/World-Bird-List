// The Hide's light: it changes as the watch goes, by the time of day. `gone` is how much of the watch has passed, 0 to 1.
(function (root) {
  'use strict';
  const blend = (a, b, k) => a.map((v, n) => v + (b[n] - v) * k), clamp = v => Math.min(1, Math.max(0, v));
  /** Goes through [when, colour] stops in order, blending between them. */
  const along = (stops, at) => { const n = Math.max(1, stops.findIndex(s => s[0] >= at)), [a, b] = [stops[n - 1], stops[n]]; return blend(a[1], b[1], clamp((at - a[0]) / (b[0] - a[0]))); };
  // Each time of day: what the scene's colours are multiplied by as the watch goes (never lower than about 0.7, or lookalikes couldn't
  // be told apart), the sky in the dial, and where the sun is in the dial at the start and the end (degrees from straight up).
  // Dawn: moonlight, then gold as the sun comes up, then plain day. Day: plain all through. Dusk: plain, gold, the sunset, then moonlight.
  const TIMES = {
    dawn: { scene: [[0, [0.74, 0.76, 0.88]], [0.35, [0.8, 0.8, 0.9]], [0.62, [1, 0.86, 0.74]], [0.85, [1, 0.97, 0.92]], [1, [1, 1, 1]]],
      sky: [[0, [34, 40, 82]], [0.35, [92, 88, 128]], [0.62, [236, 160, 108]], [0.85, [150, 190, 206]], [1, [124, 180, 202]]], sun: [-115, -40] },
    day: { scene: [[0, [1, 1, 1]], [1, [1, 1, 1]]], sky: [[0, [112, 178, 214]], [1, [120, 180, 206]]], sun: [-28, 28] },
    dusk: { scene: [[0, [1, 1, 1]], [0.5, [1, 1, 1]], [0.78, [1, 0.88, 0.72]], [0.9, [0.86, 0.74, 0.76]], [1, [0.72, 0.72, 0.86]]],
      sky: [[0, [120, 178, 200]], [0.5, [132, 180, 192]], [0.78, [232, 150, 84]], [0.9, [124, 72, 98]], [1, [34, 38, 80]]], sun: [40, 106] }
  };
  const of = time => TIMES[time] || TIMES.dusk;
  /** The colour the scene's multiplied by, `gone` of the way through a watch at this `time` of day (dusk if none's given). */
  const tint = (gone, time) => along(of(time).scene, clamp(gone));

  const WIDE = 36, HIGH = 20;
  /** The dial, like the moon dial on an old clock: a disc with the sun on one side and the moon on the other turns behind an arch
   *  (at dawn the sun comes up from the left, by day it's high, at dusk it goes down on the right). */
  function dial(gone, time) {
    const g = clamp(gone), t = of(time), cx = WIDE / 2 - 0.5, cy = HIGH - 3, sky = along(t.sky, g), turn = (t.sun[0] + (t.sun[1] - t.sun[0]) * g) * Math.PI / 180;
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
      if (sky[0] + sky[1] + sky[2] < 260 && HidePixels.speck(x, y + 40) > 0.96) return [226, 220, 200];                    // stars, while it's dark
      return sky;
    });
  }
  root.HideLight = { tint, dial, TIMES };
  if (typeof module !== 'undefined') module.exports = root.HideLight;
})(typeof window === 'undefined' ? globalThis : window);
