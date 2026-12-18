// The design system (REDESIGN.md): docs/styles.css uses only its named values.
// Outside the :root blocks, where the values are named, every colour, text size, shadow and corner must be one of
// those names, and spacing must be on the 4 px steps. Something that truly can't be (a brand wordmark, a pin's
// teardrop shape) says why on the same line, in a comment starting "why:".
//
// If this fails, use the named value it suggests, or add a /* why: ... */ comment saying why the raw one is needed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'docs', 'styles.css'), 'utf8');

/** Every declaration outside :root, with its line number and whether its line gives a reason. */
function declarations(css) {
  const lines = css.split('\n');
  const why = new Set(lines.map((l, i) => (/\/\*\s*why:/.test(l) ? i + 1 : 0)).filter(Boolean));
  // Comments become spaces (keeping line numbers); :root blocks are skipped, as that's where values are named
  const code = css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const out = [];
  const rule = /([^{}]*)\{([^{}]*)\}/g;
  let m;
  while ((m = rule.exec(code))) {
    if (/(^|\s|,):root\s*$/.test(m[1].trim()) || /^\s*:root\b/.test(m[1].trim())) continue;
    let at = m.index + m[0].indexOf('{') + 1;
    for (const d of m[2].split(';')) {
      const colon = d.indexOf(':');
      if (colon > 0) {
        const line = code.slice(0, at + d.search(/\S/)).split('\n').length;
        out.push({ prop: d.slice(0, colon).trim().toLowerCase(), value: d.slice(colon + 1).trim(), line, why: why.has(line) });
      }
      at += d.length + 1;
    }
  }
  return out;
}
const DECLS = declarations(SOURCE);
const where = d => 'line ' + d.line + ': ' + d.prop + ': ' + d.value;
/** The declarations that break a rule, unless their line says why. */
const breaking = test => DECLS.filter(d => !d.why && test(d)).map(where);

test('styles.css has its named values to use', () => {
  for (const name of ['--text-display', '--text-h1', '--text-h2', '--text-body', '--text-small', '--text-tiny',
    '--radius-small', '--radius-card', '--radius-round', '--shadow-raised', '--shadow-raised-hover', '--shadow-floating', '--white']) {
    assert.match(SOURCE, new RegExp(name + ':'), name + ' is missing from :root');
  }
});

test('colours: only named ones (var(--…)) outside :root', () => {
  const raw = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
  assert.deepEqual(breaking(d => raw.test(d.value.replace(/url\([^)]*\)/g, ''))), []);
});

test('text sizes: one of the six (var(--text-…)), or relative to the text around it', () => {
  const ok = v => /^(var\(--text-[a-z0-9]+\)|inherit|0|[0-9.]+em|[0-9.]+%)$/.test(v);
  // font: [style] [weight] size[/line-height] family — the size is the token before "/" or before the family
  const fontSize = v => { const m = /(?:^|\s)(var\(--text-[a-z0-9]+\)|-?[0-9.]+(?:rem|px|em|%))(?=\/|\s)/.exec(v); return m ? m[1] : null; };
  assert.deepEqual(breaking(d => (d.prop === 'font-size' && !ok(d.value)) || (d.prop === 'font' && fontSize(d.value) && !ok(fontSize(d.value)))), []);
});

test('shadows: flat, raised or floating (var(--shadow-…)); a thin ring round something chosen is fine', () => {
  const layers = v => { const out = []; let depth = 0, cur = ''; for (const ch of v) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  const ring = l => /^inset\b/.test(l) || /^0 0 0 [0-9.]+px\b/.test(l);
  const okLayer = l => l === 'none' || /^var\(--shadow-[a-z-]+\)$/.test(l) || ring(l);
  assert.deepEqual(breaking(d => d.prop === 'box-shadow' && !layers(d.value.replace(/\s*!important$/, '')).every(okLayer)), []);
});

test('corners: small, card or round (var(--radius-…)), or 50% for a circle', () => {
  const ok = v => v.split(/\s+/).every(b => /^(var\(--radius-[a-z]+\)|0|50%)$/.test(b));
  assert.deepEqual(breaking(d => /^border(-[a-z]+)*-radius$/.test(d.prop) && !ok(d.value)), []);
});

test('spacing: margins, padding and gaps on the 4 px steps (1-3 px only to nudge into line)', () => {
  const STEPS = new Set([0, 1, 2, 3, 4, 8, 12, 16, 24, 32, 48]);
  const spacing = /^(margin|padding)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(row-|column-)?gap$/;
  assert.deepEqual(breaking(d => spacing.test(d.prop) && (d.value.match(/-?[0-9.]+px/g) || []).some(n => !STEPS.has(Math.abs(parseFloat(n))))), []);
});

test('cards: no coloured strip along a top or left edge (lines drawn in a game, like Field notes\' tree, say why)', () => {
  assert.deepEqual(breaking(d => /^border-(top|left)$/.test(d.prop) && /^([3-9]|[1-9][0-9])px solid/.test(d.value)), []);
});

test('every named value is defined as something other than itself', () => {
  // (a find-and-replace once turned --story-mid: #2f5d47 into --story-mid: var(--story-mid), which CSS ignores, and the year card lost its colour)
  const loops = [...SOURCE.matchAll(/--([\w-]+):\s*var\(--([\w-]+)\)/g)].filter(m => m[1] === m[2]).map(m => '--' + m[1]);
  assert.deepEqual(loops, []);
});

test('controls: every switch in the page and its scripts uses the one .switch style', () => {
  // The old switches (mode-switch, sub-tabs, share-tabs, the Map / Satellite pairs) keep their names for their scripts,
  // but each must also be a .switch, so they all look the same. Game and Leaderboard tiles are tabs drawn as tiles.
  const root = path.join(__dirname, '..', 'docs');
  const files = ['index.html', ...fs.readdirSync(path.join(root, 'js', 'app')).map(f => path.join('js', 'app', f))];
  const missing = [];
  for (const f of files) {
    for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/class=\\?"([^"\\]*\b(mode-switch|sub-tabs|share-tabs|explore-base|day-base)\b[^"\\]*)\\?"/g)) {
      const cls = m[1].split(/\s+/);
      if (!cls.includes('switch') && !cls.includes('game-tiles')) missing.push(f + ': ' + m[1]);
    }
  }
  assert.deepEqual(missing, []);
  assert.doesNotMatch(SOURCE, /\.mode-switch::before|(^|\n)\.button\.small\s*\{/, 'the old sliding switch and small button styles are gone');
});

test('icons: style B discs take their colours from the named group and game colours, and buttons have no emoji', () => {
  // (Each section's button names its group's three colours; its picture is copied to its heading, the tab bar and
  // Home, so they all match. The old one-off --tint and --accent hex values on each button are gone.)
  const root = path.join(__dirname, '..', 'docs');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const navLinks = html.slice(html.indexOf('id="section-nav"'), html.indexOf('</nav>', html.indexOf('id="section-nav"'))).match(/<a href="#[a-z-]+-plate"[^>]*>/g);
  assert.ok(navLinks.length >= 10);
  for (const a of navLinks) assert.match(a, /style="--disc:var\(--(home|birds|birding|play|data)-disc\);--deep:var\(--\1-deep\);--wash:var\(--\1-wash\)"/, a);
  assert.doesNotMatch(html, /--tint/);
  // No emoji in a button's words (text symbols such as ✓ ▶ ★ are fine; bird content, such as a shared Flyway result, may still have them)
  const files = ['index.html', ...fs.readdirSync(path.join(root, 'js', 'app')).map(f => path.join('js', 'app', f))];
  const emojiButtons = [];
  for (const f of files) for (const m of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/<button[^>]*>([^<]*)/g)) {
    if (/\p{Extended_Pictographic}/u.test(m[1].replace(/[✓★☆♪▶]/g, ''))) emojiButtons.push(f + ': ' + m[1].trim());
  }
  assert.deepEqual(emojiButtons, []);
});
