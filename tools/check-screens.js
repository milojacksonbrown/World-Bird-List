#!/usr/bin/env node
/**
 * Checks the screens themselves, in a real browser (the Google Chrome on this computer, driven by
 * Playwright), the way the bugs of the last few weeks were found by hand: stickers that vanished,
 * a route crossing the title on a long page, a bar that made the page jump, a section that wouldn't
 * open, a card that didn't draw. The unit tests (node --test) check the data; this checks the page.
 *
 *   npm install            (once: the browser driver, playwright-core)
 *   npm run check:screens                       (everything: about 15 minutes, so just before a commit)
 *   npm run check:screens -- flyway             (only the parts with "flyway" in their name)
 *   npm run check:screens -- the bar, quiz      (several, with commas between)
 *   npm run check:screens -- --list             (the parts' names)
 *
 * A part that builds on others (friends' Flyway board needs today's Flyway finished) runs those first.
 *
 * It serves docs/ itself, uses the sample data, and blocks every outside service (Lyrebird, eBird,
 * GBIF, Wikipedia, map tiles), so it checks the page, not their answers, and gives the same result
 * every time. Screenshots of each section go to Tests/screenshots/ (not kept in git).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..', 'docs');
const SHOTS = path.join(__dirname, '..', 'Tests', 'screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
// Outside the site, only these are allowed through: the pinned libraries, fonts and the sticker pictures
const ALLOWED = /^https:\/\/(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)\//;

const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log((ok ? '  ✔ ' : '  ✖ ') + name + (detail ? ' (' + detail + ')' : '')); };

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// The Hide's notebook shows nine birds a page: this gathers what `pick` finds on every page of the open tab, turning them in the page
const HIDE_PAGES = `(pick => { const card = document.querySelector('#card'), out = []; let n = 0;
  for (;;) { out.push(...pick(card)); const next = card.querySelector('[data-leaf="1"]'); if (!next || next.disabled || ++n > 30) break; next.click(); }
  while (card.querySelector('[data-leaf="-1"]') && !card.querySelector('[data-leaf="-1"]').disabled) card.querySelector('[data-leaf="-1"]').click();
  return out; })`;

/** A page at a window size, with outside services blocked and its errors collected. */
async function openPage(browser, base, width, height, extra) {
  const context = await browser.newContext(Object.assign({ viewport: { width, height }, serviceWorkers: 'block' }, extra && extra.context));
  if (extra && extra.init) await context.addInitScript(extra.init, extra.initArg);
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    return url.startsWith(base) || ALLOWED.test(url) ? route.continue() : route.abort();
  });
  // (Not waiting for "load", which waits for every web font from Google: when Google answers slowly the page timed out,
  // though the site was there. The page's own controls appearing is what the checks need.)
  // (extra.at and extra.ready: another page than the app, and how to tell it's there)
  await page.goto(base + ((extra && extra.at) || '/'), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction((extra && extra.ready) || (() => !document.querySelector('#controls').hidden), null, { timeout: 30000 });
  return page;
}

/** Loads the sample data and closes the names-to-check pop-up. */
async function loadSample(page) {
  await page.click('#sample');
  await page.waitForFunction(() => !document.querySelector('#dashboard').hidden, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  if (await page.evaluate(() => document.querySelector('#names-dialog').open)) await page.click('#names-later');
  await page.waitForTimeout(500);
}

// Accessibility: axe (an open-source checker) looks at what's on screen against WCAG 2.2 A and AA.
// Problems it rates serious or critical are collected, and each screen size fails if there are any.
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
let axeProblems = [], axeLooked = false;                               // (axeLooked: something has been looked at since the last a11yCheck)
/** Opens a section by its address, as a link or a door would (only the open group's buttons are on screen). */
async function goTo(page, id) {
  await page.evaluate(sid => { if (location.hash !== '#' + sid) location.hash = sid; }, id);
  await page.waitForTimeout(300);
}

async function a11y(page, where) {
  // Let fades finish first: a colour half faded in isn't the colour anyone reads (and would fail contrast at random)
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().map(a => a.finished.catch(() => null))), new Promise(r => setTimeout(r, 2000))]));
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(AXE);
  const found = await page.evaluate(() => axe.run(document, { elementRef: true, runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    .then(r => r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => {
      // Map pins can sit on top of each other where places are close; WCAG 2.5.8 allows that when the same thing can be done
      // another way on the page, and every pin has a button in the list beside the map. Their size is still checked
      const nodes = v.nodes.filter(n => !(v.id === 'target-size' && n.element && n.element.closest('.leaflet-marker-icon') && /overlap|obscured|spacing/i.test(n.failureSummary || '') ) &&
        // Nor is something part-way under a bar stuck at the top too small (the section buttons, or Find birds' search):
        // that's only where the page happens to be scrolled
        !(v.id === 'target-size' && n.element && /obscured/i.test(n.failureSummary || '') && (() => {
          const r = n.element.getBoundingClientRect();
          return r.height >= 24 && [...document.querySelectorAll('#section-nav.stuck, .explore-bar.stuck')].some(bar => {
            const b = bar.getBoundingClientRect();
            return !bar.contains(n.element) && r.top < b.bottom && r.bottom > b.top;
          });
        })()));
      return nodes.length ? v.id + ' (' + nodes.slice(0, 2).map(n => n.target.join(' ') + ': ' + (n.failureSummary || '').split('\n')[1]).join(', ') + ')' : '';
    }).filter(Boolean)));
  axeLooked = true;
  found.forEach(f => axeProblems.push(where + ': ' + f));
}
const a11yCheck = name => { check('no serious accessibility problems (axe, WCAG 2.2 AA) ' + name, axeProblems.length === 0, axeProblems.slice(0, 40).join(' | ')); axeProblems = []; axeLooked = false; };

// The close button's gaps to the pop-up's border (top and right, in px), before and after scrolling its contents: never
// touching. The last number is how far the contents scrolled, to show they do
const closeGaps = page => page.evaluate(async () => {
  const d = document.querySelector('dialog[open]'), b = d.querySelector('.ff-close'), sc = d.querySelector('.ff-scroll'), gaps = [];
  for (const y of [0, 400]) {
    sc.scrollTop = y;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const D = d.getBoundingClientRect(), B = b.getBoundingClientRect(), cs = getComputedStyle(d);
    gaps.push(Math.round(B.top - D.top - parseFloat(cs.borderTopWidth)), Math.round(D.right - parseFloat(cs.borderRightWidth) - B.right));
  }
  gaps.push(sc.scrollTop);
  sc.scrollTop = 0;
  return gaps;
});

// The route's shape across the title: the same however long the page below it is
const routeTop = page => page.evaluate(() => {
  const p = document.querySelector('#trail path.route'), L = p.getTotalLength();
  const top = document.querySelector('main').getBoundingClientRect().top + scrollY;
  const ys = [], xs = [];
  for (let l = 0; l < L; l += 20) { const q = p.getPointAtLength(l); if (q.y < top + 60) { ys.push(q.y); xs.push(q.x); } }
  return [Math.min(...ys), Math.max(...ys), Math.min(...xs), Math.max(...xs)].map(Math.round);
});

// ---- The parts: each a few checks on one thing, with a name, so one can be run without the rest ----
//   wide: it uses the big page (1440 × 900) the wide parts share, with the sample data loaded. In a full run they follow
//         one another on it; on its own, a part gets a fresh one. (The others open and close a page of their own.)
//   needs: the parts whose results it uses, by name: they run first
//   last: it closes the wide page, so it runs whenever a wide part does
const PARTS = [];
const part = (name, options, run) => PARTS.push(Object.assign({ name, needs: [], run }, options));

/** The parts to run, in order: those whose names have the words asked for (any of them, commas between), and what they need. */
function choose(asked) {
  const plain = t => t.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const words = asked.join(' ').split(',').map(plain).filter(Boolean);
  if (!words.length) return PARTS;
  const chosen = new Set();
  const add = p => { chosen.add(p); p.needs.forEach(n => add(PARTS.find(q => q.name === n))); };
  for (const w of words) {
    const found = PARTS.filter(p => plain(p.name).includes(w));
    if (!found.length) { console.error('No part has "' + w + '" in its name. The parts are:\n  ' + PARTS.map(p => p.name).join('\n  ')); process.exit(1); }
    found.forEach(add);
  }
  if ([...chosen].some(p => p.wide)) PARTS.filter(p => p.last).forEach(add);
  return PARTS.filter(p => chosen.has(p));
}

(async () => {
  let browser, base, page;

  // ---- Shared by several parts ----
  let practice = '0', practised = '';                                  // the quiz's birds to practise, and what practising them says
  let flyBoard = '', flyWhy = '';                                      // today's flyway word, for the friends leaderboard check further on
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  const FRIEND = { code: 'SWIFT-K7Q4-M2XD', updated: Date.now() - 3 * 86400000, since: { updated: Date.now() - 40 * 86400000, added: ['Merops apiaster'] },
    summary: { v: 1, name: 'A test friend', birds: [['Erithacus rubecula', '2024-05-01', 'GB'], ['Upupa epops', '2025-04-10', 'ES'], ['Merops apiaster', '2025-04-11', 'ES'],
      ['Luscinia megarhynchos', '2025-04-12', 'ES']],          // a chat-family bird the sample hasn't: a family with a bird only each of you has
      states: { 'GB-ENG': [0], 'ES-AN': [1, 2, 3] },             // they share the states each bird was seen in
      trip: { from: '2026-10-20', to: '2026-10-25', countries: ['ES'], birds: ['Upupa epops', 'Merops apiaster', 'Otis tarda'] } } };
  const asked = [];
  let flySent = null, manyCount = 0, otherGames = null, keptSent = null;
  const gameSent = {};
  let planFails = false;
  // A section's heading isn't hidden under the stuck buttons, however it's opened (a door, the buttons, the pager),
  // on a phone and a computer, even from far down the page
  const headingsClear = async pg => {
    const bad = [];
    // Measured once the page has stopped scrolling (a section with a map can take a moment to start its smooth scroll)
    const settle = () => pg.evaluate(async () => { let last = -1, still = 0;
      for (let i = 0; i < 40 && still < 3; i++) { await new Promise(r => setTimeout(r, 100)); still = scrollY === last ? still + 1 : 0; last = scrollY; } });
    const measure = async () => { await settle(); return pg.evaluate(() => {
      const sec = document.querySelector('main > .current'), h = sec && sec.querySelector('h2');
      const bars = [...document.querySelectorAll('#section-nav, .mini-nav')].filter(e => { const s = getComputedStyle(e); return (s.position === 'sticky' || s.position === 'fixed') && e.offsetHeight && s.display !== 'none' && e.getBoundingClientRect().top < 200; });
      const under = Math.max(0, ...bars.map(e => e.getBoundingClientRect().bottom));
      return { id: (sec.id || 'count') + ': heading at ' + Math.round(h ? h.getBoundingClientRect().top : -1) + ' px, buttons to ' + Math.round(under) + ' px', ok: !!h && h.getBoundingClientRect().top >= under - 1 && h.getBoundingClientRect().top < innerHeight / 2 };
    }); };
    for (const id of ['count-plate', 'world-plate', 'lifers-plate', 'day-plate', 'explore-plate', 'plan-plate', 'friends-plate', 'quiz-plate']) {
      await pg.evaluate(() => scrollTo(0, document.body.scrollHeight)); await pg.waitForTimeout(150);
      await pg.evaluate(id => { location.hash = id; }, id); await pg.waitForTimeout(500);
      const m = await measure(); if (!m.ok) bad.push(m.id);
    }
    for (let k = 0; k < 2; k++) {
      await pg.evaluate(() => scrollTo(0, document.body.scrollHeight)); await pg.waitForTimeout(150);
      const next = await pg.$('#section-pager .pager-next'); if (!next) break;
      await next.click(); await pg.waitForTimeout(500);
      const m = await measure(); if (!m.ok) bad.push(m.id + ' (pager)');
    }
    return bad;
  };

  // ---- The parts, in the order a full run does them (the code of each is unchanged by which others run) ----
  part('First screen', { wide: true }, async () => {
    // ---- Wide screen: the first screen, then the sample data, section by section ----
    check('the first screen shows a tile per section', (await page.locator('[data-preview]').count()) === 11);
    check('the dotted route is drawn', (await page.evaluate(() => (document.querySelector('#trail path.route') || {}).getTotalLength?.() || 0)) > 1000);
    await page.screenshot({ path: path.join(SHOTS, '1440-first-screen.png') });
    await a11y(page, 'first screen');

    await page.click('#sample');
    await page.waitForFunction(() => !document.querySelector('#dashboard').hidden, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    check('names to check pops up after a file loads', await page.evaluate(() => document.querySelector('#names-dialog').open));
    const gapsNames = await closeGaps(page);
    check('its × sits inside its border too', gapsNames.slice(0, 4).every(g => g >= 8), gapsNames.join(', ') + ' px');
    if (await page.evaluate(() => document.querySelector('#names-dialog').open)) await page.click('#names-later');
    await page.waitForTimeout(800);
    check('it puts Names to check back among the sections', await page.evaluate(() => document.querySelector('#unmatched-plate').parentNode.id === 'dashboard'));
    check('once loaded, the title area folds down to the title', await page.evaluate(() =>
      !document.querySelector('.lede').offsetParent && !document.querySelector('#controls').offsetParent && !!document.querySelector('#change-file').offsetParent));
    const still = await page.evaluate(async () => {
      const at = () => Math.round(document.querySelector('main').getBoundingClientRect().top + scrollY) + '/' + Math.round(scrollY);
      const seen = new Set([at()]);
      for (let i = 0; i < 6; i++) { await new Promise(r => setTimeout(r, 400)); seen.add(at()); }
      return [...seen];
    });
    check('and the page stays still after it has loaded', still.length === 1, still.join(' then '));
    const stickers = await page.evaluate(() => [...document.querySelectorAll('#lifer-scatter .scatter-sticker:not([hidden])')].map(s => s.getBoundingClientRect())
      .map(r => [r.left, r.right]));
    check('bird stickers are on the page', stickers.length >= 8, stickers.length + ' stickers');
    check('no sticker pokes off the edge', stickers.every(([l, r]) => l >= 0 && r <= 1440));
    check('no two stickers overlap', await page.evaluate(() => {
      const r = [...document.querySelectorAll('#lifer-scatter .scatter-sticker:not([hidden])')].map(s => ({ l: s.offsetLeft, t: s.offsetTop, r: s.offsetLeft + s.offsetWidth, b: s.offsetTop + s.offsetHeight }));
      return r.every((a, i) => r.every((b, j) => j <= i || a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t));
    }));
    check('nothing makes the page scroll sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });

  part('Home', { wide: true }, async () => {
    check('a loaded list opens on Home', await page.evaluate(() => location.hash === '#home-plate' && !!document.querySelector('#home-plate').offsetParent && !document.querySelector('#count-plate').offsetParent));
    check('Home has no section buttons: its doors are the way on', await page.evaluate(() => !document.querySelector('#section-nav').offsetParent));
    // Speed: a list opens on Home without drawing Through the years (its charts and calendar took half a second on a phone)
    check('Home opens without drawing Through the years: its charts and calendar wait until it is first opened', await page.evaluate(() =>
      !document.querySelector('#years-calendar').innerHTML && !(window.Chart && Chart.getChart(document.querySelector('#chart-years')))));
    await page.screenshot({ path: path.join(SHOTS, '1440-home.png') });
    await goTo(page, 'count-plate');
    await page.waitForTimeout(500);
    let sharpWhy = '';
    check('Home\'s latest lifer is drawn sharp (the full-size sticker), with the others from that month a click away', await (async () => {
      await goTo(page, 'home-plate');
      // Up to a minute, as the big picture comes from the internet (it's usually there in a second or two). It has to be
      // drawn, with more pixels than the 96 px thumbnail: not just asked for.
      const full = await page.getAttribute('#home-doors .home-lifer img', 'data-full').catch(() => null);
      sharpWhy = !full ? 'no sticker there' : await page.waitForFunction(url => {
        const im = document.querySelector('#home-doors .home-lifer img');
        return im && im.src === url && im.complete && im.naturalWidth > 96;
      }, full, { timeout: 60000 }).then(() => '', () => 'the full-size picture was not drawn within a minute');
      const sharp = !sharpWhy;
      const more = await page.textContent('#home-doors .home-more-lifers').catch(() => '');
      if (!/^\+\d+ more that month$/.test(more.trim())) return false;
      await page.click('#home-doors .home-more-lifers');
      const lifers = await page.isVisible('#lifers-plate');
      await goTo(page, 'count-plate');                                   // back where the next checks start
      return sharp && lifers;
    })(), sharpWhy);
  });

  part('The bar: a section\'s buttons', { wide: true }, async () => {
    await goTo(page, 'count-plate');
    check('a section\'s buttons are a row of Home and the groups (as the phone\'s tab bar, its group marked), then its own group\'s sections', await page.evaluate(() =>
      [...document.querySelectorAll('#section-nav .nav-group-tab')].filter(b => b.offsetParent).map(b => b.textContent.trim()).join() === 'Home,Your birds,Go birding,Play & share' &&
      document.querySelector('#section-nav .nav-group-tab.here').textContent.trim() === 'Your birds' &&
      [...document.querySelectorAll('#section-nav a')].filter(a => a.offsetParent).map(a => a.textContent.trim()).join() === 'The count,Where in the world,Through the years,Latest lifers,Conservation,Your trips,Ask your list' &&
      [...document.querySelectorAll('#section-pager a')].every(a => ['#world-plate', '#count-plate'].includes(a.getAttribute('href')))));
    check('another group is one click away, not through Home, and coming back carries on where you were', await (async () => {
      await page.click('#section-nav .nav-group-tab:has-text("Go birding")');
      await page.waitForTimeout(500);
      const there = await page.evaluate(() => location.hash === '#explore-plate' && !!document.querySelector('#explore-plate').offsetParent);
      await page.click('#section-nav .nav-group-tab:has-text("Your birds")');
      await page.waitForTimeout(500);
      return there && await page.evaluate(() => location.hash === '#count-plate');
    })());
  });

  part('The count', { wide: true }, async () => {
    await goTo(page, 'count-plate');
    check('milestones are listed', (await page.locator('.milestone').count()) >= 1);
    check('the next lifer and family milestones are shown, with a goal for the year', (await page.locator('.milestone-next-card:not(.goal-card)').count()) === 2 && (await page.locator('.goal-card').count()) === 1);
    check('milestones show every kind, in date order, at first', await page.evaluate(() =>
      document.querySelector('[data-mkind="all"]').getAttribute('aria-pressed') === 'true' && new Set([...document.querySelectorAll('.milestone')].map(m => m.className)).size > 1));
    await page.click('[data-mkind="country"]');
    check('the milestone filter shows just one kind', await page.evaluate(() =>
      [...document.querySelectorAll('.milestone')].every(m => m.classList.contains('kind-place')) && document.querySelectorAll('.milestone').length > 0));
    check('Countries shows no progress cards', (await page.locator('.milestone-next-card').count()) === 0);
    await page.click('[data-mkind="lifers"]');
    check('Lifers shows only the lifer progress', await page.evaluate(() =>
      [...document.querySelectorAll('.milestone-next-card')].map(c => c.classList.contains('kind-lifer')).join() === 'true'));
    check('one kind shows every one of them, oldest included (the 10th lifer)', await page.evaluate(() =>
      [...document.querySelectorAll('.milestone-title')].some(t => /10th lifer/i.test(t.textContent))));
    await page.click('[data-mkind="all"]');
    // ---- The count's cards: lists below them, or their sections ----
    check('Threatened lists your threatened species, and Families the families you haven\'t seen', await (async () => {
      await page.click('#stats [data-stat="list:threatened"]');
      const threats = await page.locator('#count-detail .threat-list li').count();
      await page.click('#stats [data-stat="list:families"]');
      await page.click('#fam-tab-have');
      const have = await page.locator('#count-detail .fam-list li').count();
      await page.click('#count-detail .fam-list summary');
      await page.waitForSelector('#count-detail .fam-missing p', { timeout: 5000 });       // drawn as the family opens
      const missing = await page.locator('#count-detail .fam-missing').first().textContent();
      await page.click('#fam-tab-gaps');
      const gaps = await page.locator('#count-detail .gap-list li').count(), head = await page.textContent('#count-detail #fam-gaps h3');
      await page.click('#stats [data-stat="list:families"]');                       // and closes again
      return threats >= 1 && have >= 20 && /Not seen yet|every one/.test(missing) && gaps >= 10 && /Families you haven't seen yet/.test(head) && await page.evaluate(() => document.querySelector('#count-detail').hidden);
    })());
    check('the bird wheel: every family round a wheel, a slice zooms in, a family shows your stickers of it and its relatives (and surprises only where they apply), no name cut short', await (async () => {
      await page.click('#stats [data-stat="list:families"]');
      await page.click('#fam-tab-wheel');
      await page.waitForSelector('#bird-wheel .wheel-slice', { timeout: 15000 });
      const slices = await page.locator('#bird-wheel .wheel-slice').count();
      await page.click('#bird-wheel .wheel-kids [data-wheel]');                           // the biggest group, from the list beside it
      const zoomed = /zoom out/.test(await page.textContent('#bird-wheel .wheel'));
      // No surprises on the whole wheel; a family (picked by its slice) shows your stickers of it, its relatives, and its surprise
      const atTop = await page.locator('#bird-wheel .wheel-surprise').count();
      await page.click('#bird-wheel [data-wheel-out]');                                    // back out, then to the falcons' group
      await page.click('#bird-wheel .wheel-kids [data-wheel="group:Falcons and parrots"]');
      await page.click('#bird-wheel .wheel-slice[data-wheel="Falconidae"]');
      await page.waitForSelector('#bird-wheel .wheel-info .friend-wall', { timeout: 5000 });
      const falcons = await page.textContent('#bird-wheel .wheel-info'), stickers = await page.locator('#bird-wheel .wheel-info .friend-wall li').count();
      // Names on the slices are never cut short
      const cut = await page.evaluate(() => [...document.querySelectorAll('#bird-wheel textPath')].some(t => /…/.test(t.textContent)));
      await a11y(page, 'the bird wheel');
      await page.click('#fam-tab-have');
      await page.click('#stats [data-stat="list:families"]');
      return slices > 250 && zoomed && atTop === 0 && stickers >= 1 && /Falcons/.test(falcons) && /parrots/.test(falcons) && /Closest relatives/.test(falcons) && /Surprising relatives/.test(falcons) && !cut;
    })());
    check('the year card says what its numbers are', /species seen this year/.test(await page.textContent('#glance')));
  });

  part('Home: its doors', { wide: true }, async () => {
    check('Home: three doors (Your birds, Go birding, Play & share) with the headline numbers and today\'s four games, each opening its game', await (async () => {
      await goTo(page, 'home-plate');
      await page.waitForTimeout(500);
      const doors = await page.$$eval('#home-doors .home-door-name', l => l.map(x => x.textContent));
      const birds = await page.textContent('#home-doors [data-door="count-plate"]');
      const games = await page.$$eval('#today-card .today-game', l => l.map(b => b.dataset.today + ':' + (b.querySelector('.today-state') || { textContent: '' }).textContent));
      await page.click('#today-card [data-today="notes"]');
      await page.waitForTimeout(500);
      const opened = await page.evaluate(() => location.hash === '#quiz-plate' && document.querySelector('#games-tab-notes').getAttribute('aria-selected') === 'true');
      await page.click('#games-tab-quiz');
      await goTo(page, 'home-plate');
      await page.waitForTimeout(400);
      await page.click('#home-doors [data-door-group="count-plate"]');
      await page.waitForTimeout(400);
      const door = await page.evaluate(() => ['#count-plate', '#world-plate', '#years-plate', '#lifers-plate', '#day-plate', '#ask-plate'].includes(location.hash));
      return doors.join() === 'Your birds,Go birding,Play & share' && /\d+species/.test(birds.replace(/\s|,/g, '')) && /famil/.test(birds) && /countr/.test(birds) &&
        games.length === 4 && games.every(g => /:(|gave up|\d+\/\d+ ✓|\d+:\d\d ✓)$/.test(g)) && opened && door;
    })());
  });

  part('The count: a goal for the year', { wide: true }, async () => {
    await goTo(page, 'count-plate');
    check('a goal for the year: set it, and see how far there is to go', await (async () => {
      await page.fill('#milestones [data-goal-form] input', '700');
      await page.click('#milestones [data-goal-form] button[type="submit"]');
      const t = await page.textContent('#milestones .goal-card');
      await page.click('#milestones [data-goal-clear]');
      return /Your \d{4} goal/.test(t) && /to go/.test(t) && /an even pace/.test(t);
    })());
  });

  part('Through the years: the calendar and year story', { wide: true }, async () => {
    check('the calendar, and your year in birds: its highlights, and a card from Your trips', await (async () => {
      await goTo(page, 'years-plate');
      await page.click('#years-tab-calendar');
      const days = await page.locator('#years-calendar .cal-d[data-cal-day]').count();
      await page.click('#years-tab-year');
      const t = await page.textContent('#year-in-birds');
      await page.click('#year-in-birds [data-yib-card]');
      await page.waitForTimeout(800);
      const there = await page.evaluate(() => location.hash);
      await goTo(page, 'count-plate');
      await goTo(page, 'years-plate');
      await page.click('#years-tab-charts');
      await goTo(page, 'count-plate');
      return days >= 50 && /Your year in birds/.test(t) && /Best day/.test(t) && /Rarest lifer/.test(t) && there === '#day-plate';
    })());
    check('your year in birds as a story: a card at a time (the year, its first lifer, best day, rarest lifer…), on with a tap, back with ‹, closed with Escape', await (async () => {
      await goTo(page, 'years-plate');
      await page.click('#years-tab-year');
      await page.click('#year-in-birds [data-yib-story]');
      await page.waitForSelector('#year-story[open] .ys-stage', { timeout: 5000 });
      const cards = await page.locator('#year-story .ys-bars span').count();
      const first = await page.$eval('#year-story .ys-stage', s => s.className);
      await page.click('#year-story .ys-stage', { position: { x: 300, y: 200 } });
      const second = await page.$eval('#year-story .ys-stage', s => s.className);
      await page.click('#year-story [data-ys="back"]');
      const back = await page.$eval('#year-story .ys-count', c => c.textContent);
      await page.keyboard.press('Escape');
      const closed = await page.evaluate(() => !document.querySelector('#year-story').open);
      return cards >= 5 && /ys-kind-open/.test(first) && /ys-kind-first/.test(second) && back === 'Card 1 of ' + cards && closed;
    })());
  });

  part('Conservation', { wide: true }, async () => {
    check('How your birds are doing: your lifers by Red List category beside the world\'s, your threatened birds most at risk first, your families most at risk', await (async () => {
      await goTo(page, 'status-plate');
      return page.evaluate(() => /of your [\d,]+ lifers (is|are) threatened/.test(document.querySelector('.status-lead').textContent) &&
        document.querySelectorAll('.rl-key li').length >= 6 && document.querySelectorAll('#status-body > .status-birds li').length >= 1 &&
        document.querySelector('#status-body > .status-birds li .rl-badge').textContent !== '' && document.querySelectorAll('.status-fams li').length >= 1 &&
        !!document.querySelector('[data-status-near]') && (() => {
          // The switch: your Near Threatened birds instead of the threatened ones, and back
          const badges = () => [...document.querySelectorAll('#status-body > .status-birds li .rl-badge')].map(b => b.textContent.trim());
          document.querySelector('[data-status-show="near"]').click();
          const near = badges();
          document.querySelector('[data-status-show="threatened"]').click();
          return near.length >= 1 && near.every(b => b === 'NT') && badges().every(b => b !== 'NT');
        })());
    })());
  });

  part('Quiz', { wide: true }, async () => {
    let byEar = 0;
    let earWrong = 0, earCompared = 0;                     // wrong answers by ear, and those shown as two birds each with a recording
    check('Today\'s quiz: ten birds, five by picture and five by ear, then a streak; a wrong answer by ear puts each bird\'s recording under its picture', await (async () => {
      await goTo(page, 'quiz-plate');
      await page.click('#quiz-daily-start');
      await page.waitForSelector('#quiz-game .quiz-option', { timeout: 10000 });
      let fallback = 0;
      for (let k = 0; k < 10; k++) {
        const ear = (await page.locator('#quiz-game .quiz-sound').count()) > 0;
        if (ear) {
          byEar++;
          // (outside services are blocked here, so no recording plays: each offers another, or a skip that doesn't count)
          if (await page.locator('#quiz-game .sound-fallback button').count()) fallback++;
        }
        await page.click('#quiz-game .quiz-option[data-n="0"]');
        if (ear && await page.locator('#quiz-game .quiz-compare').count()) {
          earWrong++;
          if (await page.evaluate(() => document.querySelector('#quiz-game .quiz-sound').hidden &&
            [...document.querySelectorAll('#quiz-game .quiz-compare-bird')].every(f => f.querySelector('.quiz-compare-sound audio') || f.querySelector('.quiz-compare-none')))) earCompared++;
        }
        await page.click('#quiz-game .quiz-next');
      }
      const result = await page.textContent('#quiz-game .quiz-result');
      await page.click('#quiz-game .quiz-change');
      const state = await page.textContent('#quiz-daily');
      // The ones got wrong (choosing the first name each time gets some wrong) wait in Practise your mistakes
      practice = await page.evaluate(() => (document.querySelector('#quiz-practice').textContent.match(/(\d+) birds? you've got wrong/) || [])[1] || '0');
      if (Number(practice)) {
        await page.click('#quiz-practice-start');
        await page.waitForSelector('#quiz-game .quiz-option', { timeout: 5000 });
        practised = await page.textContent('#quiz-game .quiz-scope');
        await page.click('#quiz-game .quiz-change').catch(() => {});
        await page.click('#quiz-reset');
      }
      await goTo(page, 'count-plate');
      return fallback === byEar && byEar === 5 && earCompared === earWrong && /out of 10/.test(result) && /1 day in a row/.test(result) && /Done today/.test(state) && /1 day in a row/.test(state);
    })(), earCompared + ' of ' + earWrong + ' wrong by ear shown with both recordings');
  });

  part('Flyway', { wide: true }, async () => {
    check('Flyway: today\'s board can be played to the end (the first word dragged, the rest tapped), with a streak and a result to send', await (async () => {
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-flyway');
      // Hidden until it's revealed (the clock starts then); a look away from the tab doesn't count
      await page.waitForSelector('#flyway-game [data-fly="reveal"]', { timeout: 15000 });
      const covered = (await page.locator('#flyway-game .fly-cell').count()) === 0 && (await page.locator('#flyway-game .fly-clue').count()) === 0;
      await page.click('#flyway-game [data-fly="reveal"]');
      await page.waitForSelector('#flyway-game .fly-cell', { timeout: 15000 });
      const revealedAt = Date.now();
      await page.click('#games-tab-quiz');
      await page.waitForTimeout(6000);                                                    // away: the clock is paused
      await page.click('#games-tab-flyway');
      await page.waitForSelector('#flyway-game .fly-cell', { timeout: 15000 });
      const ok = await page.evaluate(() => document.querySelectorAll('#flyway-game .fly-cell').length === 48);
      // Every path through a set of squares, each step to a neighbour (a hint outlines a word's squares, not their order)
      const paths = (cells, start) => {
        const out = [], near = (a, b) => Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1 && (a[0] !== b[0] || a[1] !== b[1]);
        // (at most 400 routes: some days' boards would otherwise have millions, and the check never ends)
        const go = (path, left) => { if (out.length >= 400) return; if (!left.length) { out.push(path); return; } left.forEach((c, k) => { if (near(path[path.length - 1], c)) go(path.concat([c]), left.filter((_, j) => j !== k)); }); };
        cells.forEach((c, k) => { if (!start || (c[0] === start[0] && c[1] === start[1])) go([c], cells.filter((_, j) => j !== k)); });
        return out;
      };
      const centre = async ([r, c]) => { const b = await page.locator('#flyway-game .fly-cell[data-r="' + r + '"][data-c="' + c + '"]').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      // One tap, as a finger does it: on the letter once it's in view with nothing over it, then wait to see it picked. (The
      // board is drawn again at every tap, so on a busy Mac page.click could wait for a letter that had just been replaced.
      // It's never tapped twice: a tap that gets lost still fails.)
      const tapLetter = async (r, c, picked) => {
        const spot = await page.waitForFunction(at => {
          const el = document.querySelector('#flyway-game .fly-cell' + at), b = el && el.getBoundingClientRect();
          if (!b) return false;
          const x = b.x + b.width / 2, y = b.y + b.height / 2;
          if (el.contains(document.elementFromPoint(x, y))) return { x, y };
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          return false;
        }, '[data-r="' + r + '"][data-c="' + c + '"]', { timeout: 60000 }).then(h => h.jsonValue(), () => null);
        if (!spot) throw new Error('Flyway: nothing to tap at row ' + r + ', column ' + c + ' (hidden, or covered) for a minute');
        await page.mouse.click(spot.x, spot.y);
        await page.waitForFunction(n => document.querySelectorAll('#flyway-game .fly-cell.picked').length === n, picked, { timeout: 60000 })
          .catch(() => { throw new Error('Flyway: the letter at row ' + r + ', column ' + c + ' was tapped, but not picked within a minute'); });
      };
      let first = true, backwards = false, locked = false;
      for (let n = 0; n < 12 && !(await page.locator('#flyway-game .fly-done').count()); n++) {
        // A first hint rings a word's first letter; a second, the whole word. (Letters already ringed, of a word hinted
        // before, are left out: only the letters each hint newly rings are this word's.)
        const ringedNow = () => page.$$eval('#flyway-game .fly-cell.hinted', l => l.map(e => e.dataset.r + ',' + e.dataset.c));
        const before = new Set(await ringedNow());
        await page.click('#flyway-game [data-fly="hint"]');
        const ringed = (await ringedNow()).filter(x => !before.has(x)).map(x => x.split(',').map(Number));
        if (ringed.length === 1) await page.click('#flyway-game [data-fly="hint"]');
        const cells = (await ringedNow()).filter(x => !before.has(x) || (ringed.length !== 1 && before.size)).map(x => x.split(',').map(Number));
        // Only routes from the ringed first letter (a long word has thousands of routes; trying them all takes hours).
        // The first word is tried once the wrong way round first, which must be turned away.
        const start = ringed.length === 1 ? ringed[0] : null;
        let tries = paths(cells, start);
        // The wrong way round is tried on the first short word (a long one has hundreds of routes to reverse): one of
        // these is the word itself, backwards, which must be turned away
        const testBack = !backwards && cells.length <= 7;
        if (testBack) tries = tries.map(t => t.slice().reverse()).concat(tries);
        for (const path of tries.slice(0, 200)) {
          if (testBack && backwards && tries.indexOf(path) < tries.length / 2) continue;   // seen it turned away: on to the right way round
          if (first) {                                       // drag through it (a raw drag doesn't scroll, so bring the board into view)
            await page.evaluate(() => document.querySelector('#flyway-game .fly-cell[data-r="4"]').scrollIntoView({ block: 'center' }));
            const [x0, y0] = await centre(path[0]);
            await page.mouse.move(x0, y0); await page.mouse.down();
            for (const cell of path.slice(1)) { const [x, y] = await centre(cell); await page.mouse.move(x, y, { steps: 4 }); }
            await page.mouse.up();
          } else {                                           // tap each letter, then Check
            for (const [k, [r, c]] of path.entries()) await tapLetter(r, c, k + 1);
            await page.click('#flyway-game [data-fly="check"]');
          }
          const said = await page.evaluate(() => (document.querySelector('#flyway-game .fly-say') || {}).textContent || '') +
            ((await page.locator('#flyway-game .fly-done').count()) ? ' ✓' : '');
          if (/wrong way round/.test(said)) backwards = true;
          if (/✓|crosses the board/.test(said)) {            // found (the board says "WORD ✓", or the flyway crosses it)
            // While playing, a found bird gives nothing away: no full name, no fact file, no name on its sticker
            if (first) locked = await page.evaluate(() => !document.querySelector('#flyway-game .fly-found .bird-link') && !document.querySelector('#flyway-game .fly-sticker.bird-link') &&
              !document.querySelector('#flyway-game .fly-sticker[title]') && !/:/.test((document.querySelector('#flyway-game .fly-say') || {}).textContent || ''));
            first = false; break;
          }
          if (await page.locator('#flyway-game [data-fly="clear"]:not([disabled])').count()) await page.click('#flyway-game [data-fly="clear"]');
        }
      }
      const done = await page.textContent('#flyway-game').catch(() => '');
      // The time taken leaves out the six seconds away
      const took = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('lifelist.flywayDays') || '{}'), t = Object.keys(d).sort().pop(); return d[t] && d[t].seconds; });
      const paused = took >= 1 && took <= (Date.now() - revealedAt) / 1000 - 4;
      // The names and fact files open up only now it's done (while playing, a found bird was just its word and sticker)
      flyBoard = (await page.textContent('#flyway-game .fly-found li.span strong').catch(() => '')).trim();
      await a11y(page, 'Flyway, finished');
      await page.click('#games-tab-quiz');
      // The eggs hatched, the result as squares
      const hatched = await page.locator('#flyway-game .fly-home .chicks').count(), pattern = await page.textContent('#flyway-game .fly-pattern').catch(() => '');
      // No two stickers beside the board overlap
      const apart = await page.evaluate(() => {
        const r = [...document.querySelectorAll('#flyway-game .fly-sticker')].map(s => s.getBoundingClientRect());
        return r.every((a, i) => r.every((b, j) => j <= i || a.right <= b.left || b.right <= a.left || a.bottom <= b.top + 2 || b.bottom <= a.top + 2));
      });
      // (every word's squares were tried both ways round: backwards is turned away, never counted)
      const unlocked = await page.locator('#flyway-game .fly-found .bird-link').count() >= 3;
      flyWhy = Object.entries({ covered, paused, ok, backwards, locked, unlocked, complete: /Flyway complete/.test(done), streak: /1 day in a row/.test(done), hatched: hatched === 1, pattern: /^[🟩🟨⭐🟡]+$/u.test(pattern.trim()), apart }).filter(([, v]) => !v).map(([k]) => k).join(', ');
      return covered && paused && ok && backwards && locked && unlocked && /Flyway complete/.test(done) && /1 day in a row/.test(done) && /Copy your result/.test(done) && hatched === 1 && /^[🟩🟨⭐🟡]+$/u.test(pattern.trim()) && apart;
    })(), flyWhy && 'not: ' + flyWhy);
  });

  part('Field notes: earlier birds', { wide: true }, async () => {
    check('Field notes\' earlier birds: a past day\'s bird plays apart from today\'s, is named once finished, and never counts for the streak or friends', await (async () => {
      const real = await page.evaluate(() => Date.now());
      await page.clock.setFixedTime(new Date(new Date(await page.evaluate(() => NOTES_FIRST) + 'T12:00:00').getTime() + 3 * 86400000));
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-quiz'); await page.click('#games-tab-notes');
      await page.waitForFunction(() => document.querySelectorAll('#notes-game [data-notes-day]').length === 3, null, { timeout: 10000 });
      const streak = await page.evaluate(() => localStorage.getItem('lifelist.notesStreak'));
      await page.click('#notes-game .fly-archive summary');
      await page.locator('#notes-game [data-notes-day]').nth(1).click();
      await page.waitForSelector('#notes-game .fly-past', { timeout: 5000 });
      const hidden = await page.evaluate(() => !document.querySelectorAll('#notes-game [data-notes-day]')[1].parentElement.querySelector('.ai-note'));
      await page.click('#notes-game [data-notes="hint"]');
      await page.click('#notes-game [data-notes="giveup"]'); await page.click('#notes-game [data-notes="giveup-yes"]');
      await page.waitForSelector('#notes-game .notes-answer', { timeout: 5000 });
      const named = await page.evaluate(() => document.querySelectorAll('#notes-game [data-notes-day]')[1].parentElement.querySelector('.ai-note').textContent.trim() === document.querySelector('#notes-game .notes-was .bird-link').textContent);
      const same = streak === await page.evaluate(() => localStorage.getItem('lifelist.notesStreak'));
      await page.click('#quiz-reset');
      await page.waitForSelector('#notes-game .fly-past', { timeout: 5000 });
      await page.waitForSelector('#notes-game .notes-form', { timeout: 5000 });
      await page.click('#notes-game [data-notes="today"]');
      const back = await page.waitForFunction(() => !document.querySelector('#notes-game .fly-past'), null, { timeout: 5000 }).then(() => true, () => false);
      await page.clock.setFixedTime(new Date(real));
      return hidden && named && same && back;
    })());
  });

  part('Flyway: earlier boards', { wide: true }, async () => {
    check('Flyway\'s archive: an earlier board plays, apart from today\'s; Undo takes back a letter; I give up shows the answers; Reset starts it again', await (async () => {
      // Three days after launch, so there are earlier boards (today's own board, finished above, is then one of them)
      await page.clock.setFixedTime(new Date(new Date(await page.evaluate(() => FLYWAY_FIRST) + 'T12:00:00').getTime() + 3 * 86400000));
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-flyway');
      await page.waitForSelector('#flyway-game .fly-archive', { timeout: 10000 });
      // Open "Earlier boards" (it stays open if the board is drawn again meanwhile) and pick the first earlier day
      await page.click('#flyway-game .fly-archive summary');
      // (the oldest: the newest may be the board just finished above, which can't be played again)
      await page.locator('#flyway-game [data-fly-day]').last().waitFor({ state: 'visible', timeout: 10000 });
      await page.locator('#flyway-game [data-fly-day]').last().click();
      await page.waitForSelector('#flyway-game .fly-past', { timeout: 10000 });
      await page.click('#flyway-game [data-fly="reveal"]');                             // an earlier board is revealed too
      await page.waitForSelector('#flyway-game .fly-cell', { timeout: 10000 });
      const past = await page.evaluate(() => !document.querySelector('#flyway-game .fly-done') && document.querySelectorAll('#flyway-game .fly-cell.flock, #flyway-game .fly-cell.span').length === 0);
      await page.click('#flyway-game .fly-cell[data-r="0"][data-c="0"]');
      const n0 = (await page.textContent('#flyway-game .fly-picking')).trim().length;
      await page.click('#flyway-game [data-fly="undo"]');
      const n1 = (await page.textContent('#flyway-game .fly-picking')).trim().length;
      // Stuck: I give up (asked twice) fills in every answer
      await page.click('#flyway-game [data-fly="giveup"]');
      await page.click('#flyway-game [data-fly="giveup-yes"]');
      await page.waitForSelector('#flyway-game .fly-done .fly-pattern', { timeout: 5000 });
      const gaveUp = await page.evaluate(() => /The answers/.test(document.querySelector('#flyway-game .fly-done').textContent) &&
        document.querySelectorAll('#flyway-game .fly-cell.flock, #flyway-game .fly-cell.span').length === 48 && /⬜/.test(document.querySelector('#flyway-game .fly-pattern').textContent));
      // Reset starts the board again
      await page.click('#quiz-reset');
      // (started again from the start: the cover, and the clock waits for Reveal)
      await page.waitForSelector('#flyway-game [data-fly="reveal"]', { timeout: 5000 });
      const reset = await page.evaluate(() => !document.querySelector('#flyway-game .fly-done') && document.querySelectorAll('#flyway-game .fly-cell').length === 0);
      await page.click('#flyway-game [data-fly="today"]');
      const back = await page.waitForFunction(() => !document.querySelector('#flyway-game .fly-past'), null, { timeout: 5000 }).then(() => 1, () => 0);
      await page.clock.setFixedTime(new Date());                 // back to the real day, for the checks after this one
      await page.click('#games-tab-quiz');
      return past && n0 === 1 && n1 === 0 && gaveUp && reset && back === 1;
    })());
  });

  part('Field notes', { wide: true }, async () => {
    let notesBird = '', notesSecs = 0;                      // today's Field notes bird, for the friends check further on (and its time)
    check('Field notes: a wrong guess lands on the tree and fewer birds fit; a hint costs a try; naming it ends the day with a streak; its time counts only while it was on screen', await (async () => {
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-notes');
      await page.waitForSelector('#notes-game .gtree', { timeout: 15000 });
      const noHints = (await page.locator('#notes-game .notes-clues li').count()) === 0;
      const fitText = t => Number((t.match(/([\d,]+) birds still fit/) || [, '0'])[1].replace(/,/g, ''));
      const fit = async () => fitText(await page.textContent('#notes-game .gtree-mystery'));
      const fit1 = await fit();
      // Find out today's bird (I give up shows it), then start the day again: nothing was sent, so Reset clears it
      await page.click('#notes-game [data-notes="giveup"]');
      await page.click('#notes-game [data-notes="giveup-yes"]');
      notesBird = (await page.textContent('#notes-game .notes-was .bird-link')).trim();
      await page.click('#quiz-reset');
      await page.waitForSelector('#notes-game #notes-input', { timeout: 5000 });
      const wrong = notesBird === 'Common Ostrich' ? 'Emu' : 'Common Ostrich';
      await page.fill('#notes-input', 'Not a bird at all');
      await page.click('#notes-game form button[type="submit"]');
      const free = /isn't a bird name I know/.test(await page.textContent('#notes-game .notes-say')) && /^0 tries/.test(await page.textContent('#notes-game .notes-tries'));
      await page.fill('#notes-input', wrong);
      await page.click('#notes-game form button[type="submit"]');
      const onTree = (await page.textContent('#notes-game .gtree')).includes(wrong) && /^1 try/.test(await page.textContent('#notes-game .notes-tries'));
      const fit2 = await fit();
      // The wrong guess hangs off the tree in red (or orange if it's close); typing offers every bird by that name, those that still fit first
      const red = await page.evaluate(() => !!document.querySelector('#notes-game .gtree-leaf.far, #notes-game .gtree-leaf.near'));
      await page.fill('#notes-input', 'gull');
      await page.waitForSelector('#notes-suggest:not([hidden])', { timeout: 5000 });
      const tags = await page.$$eval('#notes-suggest .notes-fit-tag', l => l.map(x => x.textContent));
      const order = tags.length >= 4 && tags.join(',') === tags.slice().sort((a, b) => (a === 'fits' ? 0 : 1) - (b === 'fits' ? 0 : 1)).join(',');
      await page.fill('#notes-input', '');
      await page.click('#notes-game [data-notes="hint"]');
      const hint = (await page.locator('#notes-game .notes-clues li').count()) === 1 && /^2 tries/.test(await page.textContent('#notes-game .notes-tries'));
      // The clock counts only time on screen: 20 s playing, three hours away on Home, 10 s more (it once said "750 min")
      const six = new Date(); six.setHours(6, 0, 0, 0);       // (early in the same day, so the day and its streak don't change)
      const at = sec => page.clock.setFixedTime(new Date(six.getTime() + sec * 1000));
      await at(0); await page.waitForTimeout(2500);           // (the clock notices within a couple of seconds)
      await at(20); await goTo(page, 'home-plate'); await page.waitForTimeout(2500);
      await at(3 * 3600); await goTo(page, 'quiz-plate'); await page.waitForTimeout(2500);
      await at(3 * 3600 + 10);
      await page.fill('#notes-input', notesBird.toLowerCase());
      await page.click('#notes-game form button[type="submit"]');
      await page.waitForSelector('#notes-game .notes-answer', { timeout: 5000 });
      const done = await page.textContent('#notes-game');
      await a11y(page, 'Field notes, named');
      await page.click('#games-tab-quiz');
      const green = await page.evaluate(() => !!document.querySelector('#notes-game .gtree.complete'));
      const secs = await page.evaluate(() => { const days = JSON.parse(localStorage.getItem('lifelist.notesDays')) || {}; const d = Object.values(days).find(x => x.done); return d ? d.seconds : 0; });
      await page.clock.setFixedTime(new Date());                 // back to now, for the checks after this one
      notesSecs = secs;
      return secs >= 25 && secs <= 40 && noHints && fit1 > fit2 && fit2 > 0 && free && onTree && red && order && hint && green && /Got it in 3 tries/.test(done) && /⬜🟨🟩/.test(done) && /1 day in a row/.test(done);
    })(), notesBird + ', ' + notesSecs + ' s');
    check('Field notes from your list: one of your own birds, any time, with nothing sent; its colours, blurred, once its family is known (popping up big in the middle first); another one after; today\'s bird kept as it was', await (async () => {
      await page.click('#games-tab-notes');
      await page.check('#notes-game input[name="notes-mode"][value="mine"]');
      await page.waitForFunction(() => /one of your birds/.test(document.querySelector('#notes-game .notes-head').textContent), null, { timeout: 5000 });
      const fresh = (await page.locator('#notes-game .gtree').count()) === 1 && (await page.locator('#notes-game .notes-clues li').count()) === 0 && await page.locator('#notes-friends').isHidden();
      // Nothing at first; once its family is known (here, from the third hint), its picture, blurred (its colours to go by)
      const noShape = (await page.locator('#notes-game .gtree-shadow').count()) === 0;
      for (let k = 0; k < 3; k++) await page.click('#notes-game [data-notes="hint"]');
      const shape = noShape && await page.locator('#notes-game .gtree-shadow.family img').count() === 1 &&
        await page.evaluate(() => { const f = getComputedStyle(document.querySelector('#notes-game .gtree-shadow img')).filter; return /blur/.test(f) && !/brightness\(0\)/.test(f); });
      // …and it pops up big in the middle of the screen as the family is found, until a tap; not again on coming back
      const popped = await page.evaluate(() => { const p = document.querySelector('.notes-reveal'); if (!p) return false;
        const r = p.querySelector('.notes-reveal-card').getBoundingClientRect(); return /found its family/.test(p.textContent) && Math.abs(r.left + r.width / 2 - innerWidth / 2) < 4 && !!p.querySelector('img, .icon'); });
      await page.click('.notes-reveal');
      await page.waitForTimeout(700);
      await page.click('#games-tab-quiz'); await page.click('#games-tab-notes');
      await page.waitForTimeout(400);
      const once = popped && !(await page.locator('.notes-reveal').count());
      await page.click('#notes-game [data-notes="giveup"]');
      await page.click('#notes-game [data-notes="giveup-yes"]');
      const mineBird = (await page.textContent('#notes-game .notes-was .bird-link')).trim();
      const mine = await page.locator('#notes-game [data-notes="another"]').count() === 1 && !(await page.locator('#notes-game [data-notes="copy"]').count());
      await page.click('#notes-game [data-notes="another"]');
      const again = (await page.locator('#notes-game .gtree').count()) === 1 && !(await page.locator('#notes-game .notes-answer').count());
      // Back to today's bird: still named, as it was left
      await page.check('#notes-game input[name="notes-mode"][value="daily"]');
      await page.waitForSelector('#notes-game .notes-answer', { timeout: 5000 });
      const daily = (await page.textContent('#notes-game .notes-was .bird-link')).trim() === notesBird;
      await page.click('#games-tab-quiz');
      return fresh && shape && once && mine && again && daily && mineBird.length > 0;
    })());
  });

  part('Pecking Order', { wide: true }, async () => {
    await goTo(page, 'quiz-plate');
    check('Pecking Order: two birds, their sizes shown once you pick, a streak until a wrong answer, and your best kept', await (async () => {
      await page.click('#games-tab-sizes');
      await page.waitForSelector('#sizes-game .sizes-card', { timeout: 15000 });
      let hidden = true, shown = true, right = 0;
      for (let n = 0; n < 80; n++) {
        hidden = hidden && (await page.locator('#sizes-game .sizes-value').count()) === 0;
        await page.click('#sizes-game [data-sizes-pick="0"]');
        shown = shown && (await page.locator('#sizes-game .sizes-value').count()) === 2;
        if (await page.locator('#sizes-game [data-sizes="next"]').count()) { right++; await page.click('#sizes-game [data-sizes="next"]'); }
        else break;
      }
      const verdict = await page.textContent('#sizes-game .sizes-verdict');
      await a11y(page, 'Pecking Order, answered');
      const best = await page.evaluate(() => JSON.parse(localStorage.getItem('lifelist.sizes') || '{}').best || 0);
      await page.click('#sizes-game [data-sizes="again"]');
      const fresh = /Streak: 0/.test(await page.textContent('#sizes-game .quiz-top'));
      await page.click('#games-tab-quiz');
      return hidden && shown && /streak ends at/.test(verdict) && best === right && fresh;
    })());
  });

  part('GISS', { wide: true }, async () => {
    await goTo(page, 'quiz-plate');
    check('GISS: a black shape, then blurry, then clear; today\'s ten, points for each, a score and a streak; practice alongside, today\'s result kept', await (async () => {
      await page.click('#games-tab-shapes');
      await page.waitForSelector('#shapes-game .shapes-picture', { timeout: 15000 });
      const black = await page.evaluate(() => /brightness\(0\)/.test(getComputedStyle(document.querySelector('#shapes-game .shapes-picture img')).filter));
      await page.click('#shapes-game [data-shapes="clearer"]');
      const blurry = await page.evaluate(() => /blur/.test(getComputedStyle(document.querySelector('#shapes-game .shapes-picture img')).filter));
      await a11y(page, 'GISS, blurry');
      for (let n = 0; n < 10; n++) {
        await page.click('#shapes-game [data-shapes-pick]');
        await page.click('#shapes-game [data-shapes="next"]');
      }
      const end = await page.textContent('#shapes-game');
      // Today's ten: once a day (the result stays), with a streak; practice, any time
      const daily = /1 day in a row/.test(end) && /⬛|🟩|🟨|🟧/.test(end);
      await page.check('#shapes-game input[name="giss-mode"][value="practice"]');
      await page.waitForSelector('#shapes-game .shapes-picture', { timeout: 5000 });
      const practice = !/Today's ten ·/.test(await page.textContent('#shapes-game .quiz-top')) && await page.locator('#shapes-game input[name="shapes-from"]').count() === 2;
      await page.check('#shapes-game input[name="giss-mode"][value="daily"]');
      const kept = /points out of 30/.test(await page.textContent('#shapes-game'));
      await page.click('#games-tab-quiz');
      return black && blurry && /points out of 30/.test(end) && daily && practice && kept;
    })());
  });

  part('Today\'s games, once played', { wide: true, needs: ['Quiz', 'Flyway', 'GISS'] }, async () => {
    check('Home\'s game buttons once played: the quiz and GISS scores and Flyway\'s time, each with a tick and shaded; a game not played yet shows nothing', await (async () => {
      await goTo(page, 'home-plate');
      await page.waitForTimeout(400);
      const g = await page.$$eval('#today-card .today-game', l => Object.fromEntries(l.map(b => [b.dataset.today, { state: (b.querySelector('.today-state') || { textContent: '' }).textContent, played: b.classList.contains('played') }])));
      await goTo(page, 'quiz-plate');
      const plain = Object.values(g).every(x => x.state ? x.played || x.state === 'gave up' : !x.played);
      return /^\d+\/10 ✓$/.test(g.quiz.state) && g.quiz.played && /^\d+\/30 ✓$/.test(g.shapes.state) && g.shapes.played && /^\d+:\d\d ✓$/.test(g.flyway.state) && g.flyway.played && plain;
    })());
  });

  part('Quiz: practise your mistakes', { wide: true, needs: ['Quiz'] }, async () => {
    check('the birds got wrong wait in Practise your mistakes, and it quizzes just them', Number(practice) >= 1 && /Practising the birds you've got wrong/.test(practised), practice + ' to practise');
  });

  part('Every section opens', { wide: true }, async () => {
    const sections = await page.evaluate(() => [...document.querySelectorAll('#section-nav a')].filter(a => !a.hidden).map(a => a.getAttribute('href').slice(1)));
    for (const id of sections) {
      await goTo(page, id);
      await page.waitForTimeout(700);
      const shown = await page.evaluate(() => [...document.querySelectorAll('main > .plate, main > .top-pair')].filter(e => e.offsetParent).map(e => e.id || 'count-plate'));
      check('the ' + id.replace('-plate', '') + ' section opens on its own', shown.length === 1 && shown[0] === id && (await page.evaluate(() => location.hash)) === '#' + id, shown.join(', '));
      await page.screenshot({ path: path.join(SHOTS, '1440-' + id + '.png') });
      await a11y(page, id);
    }
    await page.goBack();
    await page.waitForTimeout(600);
    check('Back goes to the section before', (await page.evaluate(() => location.hash)) === '#' + sections[sections.length - 2]);
  });

  part('Load another file, and Find a bird', { wide: true }, async () => {
    // ---- Load another file: the title area opens again, then folds once a file is loaded ----
    await page.click('#change-file');
    await page.waitForTimeout(400);
    check('Load another file brings back the upload buttons', await page.evaluate(() => !!document.querySelector('#controls').offsetParent));
    // A file a Thai spreadsheet has saved (29/11/2569: day first, Buddhist years), with eBird's short "S/P" column name:
    // read the same as eBird's own, and the page says what it did
    let since = '', photos = 0;
    check('a spreadsheet-saved file from Thailand reads the same, and says so', await (async () => {
      const lines = fs.readFileSync(path.join(ROOT, 'data/sample-ebird.csv'), 'utf8').trim().split(/\r?\n/);
      const di = lines[0].split(',').indexOf('Date');
      // (and a Macaulay Library number on the Emu's sightings, as if photographed)
      const thai = [lines[0].replace('State/Province', 'S/P') + ',ML Catalog Numbers'].concat(lines.slice(1).map(l => l.replace(/(^|,)(\d{4})-(\d{2})-(\d{2})(?=,)/, (m, c, y, mo, d) => c + (+d) + '/' + (+mo) + '/' + (+y + 543)) +
        (/,Emu,/.test(l) ? ',ML123456789' : ','))).join('\n');
      // Last time this list was loaded here it had just the Emu: everything else is new since
      await page.evaluate(() => localStorage.setItem('lifelist.lastList', JSON.stringify({ at: Date.now() - 30 * 86400000, keys: ['Dromaius novaehollandiae'] })));
      await page.setInputFiles('#file', { name: 'MyEBirdData.csv', mimeType: 'text/csv', buffer: Buffer.from(thai) });
      await page.waitForFunction(() => !document.querySelector('#dashboard').hidden && !document.querySelector('#file-note').hidden, null, { timeout: 30000 });
      if (await page.evaluate(() => document.querySelector('#names-dialog').open)) await page.click('#names-later');
      const countries = await page.evaluate(() => [...document.querySelectorAll('#stats .stat')].find(s => /Countries/.test(s.textContent)).querySelector('.n').textContent);
      const note = await page.textContent('#file-note');
      since = await page.evaluate(() => !document.querySelector('#since-note').hidden && document.querySelector('#since-note').textContent);
      await page.fill('#bird-find-input', 'emu');
      await page.press('#bird-find-input', 'Enter');
      await page.waitForSelector('#factfile[open] .ff-media-list li', { timeout: 20000 });
      photos = await page.locator('#factfile .ff-media-list li').count();
      await page.click('#factfile .ff-close');
      await page.fill('#bird-find-input', '');
      await page.click('#change-file');
      return di > 0 && countries === '9' && /day\/month\/year/.test(note) && /Thai/.test(note);
    })());
    check('your own photos and sounds show in a fact file, from the file\'s Macaulay Library numbers', photos === 1, photos + ' shown');
    check('new lifers since the list was last loaded here are shown', /648 new lifers since you last loaded/.test(since || ''), String(since).slice(0, 60));
    await loadSample(page);
    check('eBird\'s own file needs no note', await page.evaluate(() => document.querySelector('#file-note').hidden));
    check('Find a bird: your records and its fact file, from the box under the title', await (async () => {
      await page.fill('#bird-find-input', 'emu');
      const first = await page.textContent('#bird-find-results li:first-child');
      await page.press('#bird-find-input', 'Enter');
      await page.waitForSelector('#factfile[open] #factfile-title', { timeout: 20000 });
      const title = await page.textContent('#factfile-title');
      await page.click('#factfile .ff-close');
      await page.fill('#bird-find-input', '');
      return /^Emu/.test(first.trim()) && /On your list: first seen/.test(first) && title === 'Emu';
    })());
    check('and loading one folds it again', await page.evaluate(() => !document.querySelector('#controls').offsetParent));
  });

  part('Explore\'s map', { wide: true }, async () => {
    // ---- Explore's map: a map or satellite background under the outlines (the pictures themselves are blocked here) ----
    await goTo(page, 'explore-plate');
    await page.waitForTimeout(1500);
    check('Explore\'s map has a background (map or satellite)', (await page.locator('#explore-map .leaflet-tile-pane .leaflet-layer').count()) === 1);
    await page.click('[data-xbase="satellite"]');
    check('the Satellite switch changes it', await page.evaluate(() => document.querySelector('#explore-map').classList.contains('satellite') &&
      document.querySelector('[data-xbase="satellite"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#explore-map .leaflet-tile-pane .leaflet-layer').length === 1));
    check('the countries can still be clicked', (await page.locator('#explore-map path.leaflet-interactive').count()) > 100);
    await page.click('[data-xbase="map"]');
    // With a list beside it the map also sticks 76px from the top, which once left a strip of the page showing above it
    check('full screen fills a computer\'s window, with nothing showing above or over it, and Escape brings the stickers back', await (async () => {
      await page.evaluate(() => { const r = document.querySelector('#explore-result'); if (!r.textContent) r.innerHTML = '<div class="test-list" style="height:2000px">A list</div>'; });
      await page.evaluate(() => document.querySelector('#explore-map').scrollIntoView({ block: 'center' }));
      await page.click('#explore-map .map-full-button');
      await page.waitForTimeout(500);
      const clear = await page.evaluate(() => { const full = document.querySelector('.map-full');
        for (let x = 3; x < innerWidth; x += 20) for (let y = 3; y < innerHeight; y += 20) if (!full.contains(document.elementFromPoint(x, y))) return false;
        return true; });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      return clear && await page.evaluate(() => !document.querySelector('.map-full') && getComputedStyle(document.querySelector('#lifer-scatter')).display !== 'none');
    })());
    check('the browser\'s Back button leaves full screen too', await (async () => {
      await page.click('#explore-map .map-full-button');
      await page.goBack();
      await page.waitForTimeout(500);
      const left = await page.evaluate(() => !document.querySelector('.map-full') && !document.body.classList.contains('map-full-on') && location.hash !== '#explore-plate');
      await goTo(page, 'explore-plate');
      await page.evaluate(() => { const t = document.querySelector('.test-list'); if (t) t.remove(); });
      return left;
    })());

    check('zoomed in, a place\'s outlines are swapped for finer ones, then fade out', await (async () => {
      const fetched = [];
      const note = r => { if (/regions-fine/.test(r.url())) fetched.push(r.url()); };
      page.on('request', note);
      await page.selectOption('#explore-country', 'GL');
      await page.waitForTimeout(1500);
      const corners = () => page.evaluate(() => [...document.querySelectorAll('#explore-map .leaflet-overlay-pane path')].reduce((n, p) => n + p.getAttribute('d').split('L').length, 0));
      const before = fetched.length, few = await corners();
      const zoomIn = async times => { for (let k = 0; k < times; k++) { await page.click('#explore-map .leaflet-control-zoom-in'); await page.waitForTimeout(450); } };
      await zoomIn(3);
      await page.waitForTimeout(1000);
      const fine = fetched.length;
      await zoomIn(7);
      const shown = await page.evaluate(() => getComputedStyle(document.querySelector('#explore-map .leaflet-overlay-pane svg')).opacity);
      page.off('request', note);
      await page.click('#explore-reset').catch(() => {});
      return before === 0 && few > 0 && fine === 1 && shown === '0';
    })());
  });

  part('Trip generator and share card', { wide: true }, async () => {
    // ---- The trip generator and its share card ----
    await goTo(page, 'day-plate');
    await page.waitForTimeout(500);
    check('the trip generator opens on your latest trip', await page.evaluate(() => !!document.querySelector('#day-report .day-title') && document.querySelector('#day-pick').value !== ''));
    await page.click('#day-reset');
    check('Reset empties it', (await page.evaluate(() => document.querySelector('#day-report').innerHTML.trim())) === '');
    await page.selectOption('#day-pick', { index: 2 });
    await page.waitForSelector('#day-report .day-title');
    await page.waitForTimeout(1500);
    check('a trip shows its stops on the map', (await page.locator('#day-map .leaflet-marker-icon').count()) > 0);
    check('a trip has a share button at the end', (await page.locator('.day-share-end [data-day-act="image"]').count()) === 1);
    await page.click('.day-share-end [data-day-act="image"]');
    await page.waitForFunction(() => { const i = document.querySelector('#share-img'); return document.querySelector('#share-preview').open && i.naturalWidth > 0; }, null, { timeout: 20000 });
    check('the share card is drawn', true);
    await page.click('#share-tab-birds');
    const orders = await page.evaluate(async () => {
      const pick = document.querySelector('#share-order'), names = () => [...document.querySelectorAll('#share-birds-list [data-i], #share-birds-list .share-bird')].slice(0, 5).map(b => b.textContent.trim()).join(', ');
      const family = names();
      pick.value = 'seen'; pick.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise(r => setTimeout(r, 600));
      return { family, seen: names() };
    });
    check('the birds can be put in the order seen', orders.seen && orders.seen !== orders.family, orders.seen);
    check('the share editor\'s tabs switch', await page.evaluate(() => !document.querySelector('#share-panel-birds').hidden && document.querySelector('#share-panel-layout').hidden));
    await page.screenshot({ path: path.join(SHOTS, '1440-share-card.png') });
    await page.click('#share-close');
  });

  part('Fact file', { wide: true }, async () => {
    // ---- A fact file ----
    await goTo(page, 'lifers-plate');
    await page.waitForTimeout(500);
    await page.click('#lifers .bird-link');
    await page.waitForSelector('#factfile[open] .ff-about .ff-habits', { timeout: 20000 });
    check('a fact file opens, with its habits paragraph', true);
    const gapsWide = await closeGaps(page);
    check('the fact file\'s × sits inside its border, and its contents scroll under it', gapsWide.slice(0, 4).every(g => g >= 8) && gapsWide[4] > 0, gapsWide.join(', ') + ' px');
    await a11y(page, 'fact file');
    await page.screenshot({ path: path.join(SHOTS, '1440-fact-file.png') });
    await page.click('#factfile .ff-close');
  });

  part('A long page', { wide: true }, async () => {
    await goTo(page, 'lifers-plate');
    // ---- A long page: the route stays the same round the title, and the page shrinks back afterwards ----
    const shortTop = await routeTop(page);
    await page.locator('#lifers-more button').last().click();
    await page.waitForTimeout(2500);
    const longTop = await routeTop(page);
    check('the route round the title is the same on a long page', shortTop.every((v, k) => Math.abs(v - longTop[k]) <= 3), shortTop + ' vs ' + longTop);
    await goTo(page, 'world-plate');
    await page.waitForTimeout(1500);
    const fit = await page.evaluate(() => [document.documentElement.scrollHeight, Math.round(document.querySelector('.colophon').getBoundingClientRect().bottom + scrollY)]);
    check('the page shrinks back after a long list', fit[0] - fit[1] < 60, 'page ' + fit[0] + ' px, footer ends at ' + fit[1]);
  });

  part('Friends: add one, and compare', { wide: true }, async () => {
    // ---- Friends: a friend added by code, compared, on the leaderboard, with their latest trip (Lyrebird is stood in for, so nothing is sent) ----
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
      const ask = JSON.parse(route.request().postData() || '{}');
      if (ask.op === 'many') manyCount++;
      // eBird near a pretend location: their bee-eater 3 km away, their hoopoe 9 km away
      const near = { ok: true, species: [{ code: 'hoopoe', loc: 'A park', date: '2026-11-20', lat: 51.58, lng: 0 }, { code: 'eubeat1', loc: 'A marsh', date: '2026-11-21', lat: 51.527, lng: 0 }] };
      // A quiz of theirs to try: their four birds, two names offered for each
      const fq = { code: FRIEND.code, id: 'ABCDEFGH', at: Date.now() - 3600000, quiz: { by: 'picture', mode: 'choice', level: 'easy', about: 'Spain', score: 3,
        birds: ['Upupa epops', 'Merops apiaster', 'Erithacus rubecula', 'Otis tarda'],
        options: [['Upupa epops', 'Otis tarda'], ['Merops apiaster', 'Upupa epops'], ['Erithacus rubecula', 'Otis tarda'], ['Otis tarda', 'Upupa epops']] } };
      // One bird near a point (a fact file's "Find it near me"): two places, the nearer one second
      if (ask.action === 'recent' && ask.species) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, days: 30,
        places: [{ loc: 'A park', date: '2026-11-20', lat: 51.58, lng: 0 }, { loc: 'A marsh', date: '2026-11-21', lat: 51.527, lng: 0 }] }) });
      // Ask your list: a checked query (and what was sent, to see a follow-up carries the question before)
      if (ask.action === 'query') { asked.push(ask); return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'query', reason: 'Species I have seen.',
        query: { table: 'species', region: '', filters: [{ field: 'seen', op: 'eq', value: 'true' }], sortField: '', sortDir: 'desc', limit: 5, columns: [] } }) }); }
      // Plan my trip: the AI's plan (or, when planFails, one that names a made-up place)
      if (ask.action === 'plan') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(planFails
        ? { ok: true, status: 'plan', stops: [{ id: 'P7', minutes: 60, why: 'Nowhere.' }], summary: '' }
        : { ok: true, status: 'plan', stops: [{ id: 'P1', minutes: 60, why: 'European Bee-eater over the marsh.' }], summary: 'A short morning at the marsh.' }) });
      // The birds of a place: some the test friend has (hoopoe, bee-eater, robin), and a couple from the sample
      if (ask.action === 'species') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, region: ask.region,
        species: ['hoopoe', 'eubeat1', 'eurrob1', 'emu1', 'laukoo1', 'notacode'] }) });
      // Today's Flyway with friends: theirs (no hints, slower) and yours, as sent
      if (ask.op === 'flyway') { flySent = ask; return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true }) }); }
      // Field notes and Pecking Order with friends: theirs, and yours as sent
      if (ask.op === 'score') { gameSent[ask.game] = ask; return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true }) }); }
      // All time: the friend's totals (and, in the quiz, someone who has played too little to be placed: you)
      if (ask.op === 'totals') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, game: ask.game, results: ask.game === 'quiz'
        ? [{ code: 'ROBIN-TEST-0001', games: 1, right: 10, asked: 10 }, { code: FRIEND.code, games: 5, right: 40, asked: 50 }]
        : [{ code: FRIEND.code, games: 12, total: 48, seconds: 3900, low: 1, high: 30, wins: 4 }]
          .concat(ask.game === 'sizes' && gameSent.sizes ? [{ code: gameSent.sizes.code, games: 1, total: gameSent.sizes.today || 0, seconds: 0, low: 0, high: gameSent.sizes.best, wins: 0 }] : []) }) });
      // The Hide with friends: only numbers come back (the friend's watch today and their notebook)
      if (ask.op === 'scores' && ask.game === 'hide') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, game: 'hide', day: ask.day,
        results: [{ code: FRIEND.code, today: { named: 14, scarce: 2, rare: 1, vagrant: 1 }, book: { species: 41, scarce: 5, rare: 2, vagrants: 3, watches: 12 } }] }) });
      if (ask.op === 'scores' && ask.game === 'giss') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, game: 'giss', day: ask.day,
        results: [{ code: FRIEND.code, points: 30, seconds: 200 }].concat(gameSent.giss ? [{ code: gameSent.giss.code, points: gameSent.giss.points, seconds: gameSent.giss.seconds }] : []) }) });
      if (ask.op === 'scores') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, game: ask.game, results: ask.game === 'notes'
        ? [{ code: FRIEND.code, clues: 1, seconds: 600, bird: (gameSent.notes || {}).bird || '' }].concat(gameSent.notes ? [{ code: gameSent.notes.code, clues: gameSent.notes.clues, seconds: gameSent.notes.seconds, bird: gameSent.notes.bird }] : [])
        : ask.day ? [{ code: FRIEND.code, best: 2 }].concat(gameSent.sizes && gameSent.sizes.day === ask.day ? [{ code: gameSent.sizes.code, best: gameSent.sizes.today }] : [])
        : [{ code: FRIEND.code, best: 30 }].concat(gameSent.sizes ? [{ code: gameSent.sizes.code, best: gameSent.sizes.best }] : []) }) });
      if (ask.op === 'flyways') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, day: ask.day,
        results: [{ code: FRIEND.code, seconds: 900, hints: 0, board: flyBoard }].concat(flySent ? [{ code: flySent.code, seconds: flySent.seconds, hints: flySent.hints, board: flySent.board }] : []) }) });
      if (ask.op === 'mine') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(Object.assign({ ok: true, code: ask.code },
        otherGames ? { mine: { friends: [], settings: { name: 'Me' }, changed: 1, games: otherGames, fixes: { at: Date.now() + 3600000, list: [['corvus cornix', 'IGNORE']] } } } : {})) });
      if (ask.op === 'keep') { keptSent = ask; return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, updated: Date.now() }) }); }
      if (ask.op === 'quizzes') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, quizzes: [fq] }) });
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(ask.action === 'recent' ? near : ask.op === 'many' ? { ok: true, lists: ask.codes.map(c => (c === FRIEND.code ? FRIEND : { code: c, error: 'not-found' })) } : Object.assign({ ok: true }, FRIEND)) });
    });
    // Birding together: the friend's fingerprints: three of the sample's outings, scrambled as the page scrambles them
    FRIEND.summary.together = await page.evaluate(async () => {
      const rows = parseCsvText_(await (await fetch('data/sample-ebird.csv')).text());
      const spots = outingSpots_(rows, { bySci: new Map(), byCommon: new Map(), fixes: new Map() }).slice(0, 3);
      const hash = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lifelist-together|' + k))).slice(0, 5)]
        .map(x => x.toString(16).padStart(2, '0')).join('');
      return Promise.all(spots.map(s => hash(s.key)));
    });
    await goTo(page, 'friends-plate');
    check('sample data can\'t be shared', await page.evaluate(() => !document.querySelector('#share-form')));
    await page.fill('#friend-code', 'swift-k7q4-m2xd');
    await page.click('#friend-form button[type="submit"]');
    await page.waitForSelector('#friend-compare .friend-stats', { timeout: 10000 });
    check('a friend is added by their code, and compared', await page.evaluate(() => document.querySelectorAll('#friend-list li').length === 1 &&
      document.querySelectorAll('#friend-compare .friend-birds li').length >= 1));
    check('each family that differs has an example only you have seen and one only they have, saying whose', await page.evaluate(() => {
      const egs = [...document.querySelectorAll('#friend-compare .friend-families .fd-eg')];
      // An example only you have seen and one only they have, where there's one of each
      return egs.length >= 1 && egs.every(e => /\(only (you|A test friend)\)/.test(e.textContent)) && egs.some(e => /\(only you\)/.test(e.textContent) && /\(only A test friend\)/.test(e.textContent));
    }));
    check('where two lists differ, region by region; a region picks just its birds for the walls', await (async () => {
      const rows = await page.locator('#friend-compare .region-row').count();
      if (!rows) return false;
      const name = await page.textContent('#friend-compare .region-row .region-name');
      await page.click('#friend-compare .region-row');
      const chosen = await page.evaluate(() => document.querySelector('#friend-compare [data-fw="region"]').value);
      const heads = await page.textContent('#friend-compare [data-fw-list="theirs"] h4');
      await page.click('#friend-compare .region-row');                                    // and back to all of them
      return chosen === name && / of \d+/.test(heads) && await page.evaluate(() => document.querySelector('#friend-compare [data-fw="region"]').value === '');
    })());
    check('compare by place: every friend for one place\'s birds, with their birds and yours a click away', await (async () => {
      await page.click('#cmp-tab-place');
      await page.waitForFunction(() => document.querySelector('#place-country').options.length > 100, null, { timeout: 10000 });
      const start = await page.evaluate(() => document.querySelector('#place-country').selectedOptions[0].textContent);       // the country birded in most
      await page.selectOption('#place-country', 'AU');
      await page.click('#place-form button[type="submit"]');
      await page.waitForSelector('#place-result .place-rows li', { timeout: 10000 });
      const row = await page.textContent('#place-result .place-row');
      await page.waitForSelector('#place-result .place-walls h4', { timeout: 5000 });        // open already: both lists, theirs and yours
      const heads = await page.$$eval('#place-result .place-walls h4', h => h.map(x => x.textContent));
      await page.click('#place-result .place-row');
      const closed = (await page.locator('#place-result .place-walls h4').count()) === 0;
      await page.click('#place-result .place-row');
      const walls = await page.locator('#place-result .place-walls .friend-wall li').count();
      // Seen there (the default): none of their birds were seen here; seen anywhere: two of this place's birds (the robin you both have)
      const there = await page.evaluate(() => document.querySelector('#place-result .place-row .fd-bar.theirs').closest('.fd-row').querySelector('.fd-fig').textContent);
      await page.click('#place-result [data-place-there]');
      const anywhere = await page.evaluate(() => document.querySelector('#place-result .place-row .fd-bar.theirs').closest('.fd-row').querySelector('.fd-fig').textContent);
      await page.click('#place-result [data-place-there]');
      await page.click('#cmp-tab-one');
      const menu = await page.$$eval('#place-country optgroup', g => g.map(x => x.label + ':' + x.children.length));
      const first = await page.evaluate(() => document.querySelector('#place-country').options[0].textContent);
      return heads.length === 2 && /^Seen by A test friend, not by you/.test(heads[0]) && /^Seen by you, not by A test friend/.test(heads[1]) && closed &&
        /^Your countries:[1-6]$/.test(menu[0]) && first === 'United Kingdom' && start === first && /A test friend/.test(row) && walls >= 2 && /\b0$/.test(there.trim()) && /\b2$/.test(anywhere.trim());
    })());
  });

  part('Friends: the games\' boards', { wide: true, needs: ['Quiz', 'Field notes', 'Pecking Order', 'GISS', 'Friends: add one, and compare'] }, async () => {
    let hideSeen = null;
    check('Field notes and Pecking Order with friends: your results are sent; fewest clues and longest streaks come first; the Leaderboard shows each game\'s board on its own tab', await (async () => {
      await page.evaluate(() => localStorage.setItem('lifelist.share', JSON.stringify({ code: 'ROBIN-TEST-0001', editKey: '0'.repeat(32), name: 'Me', species: 1, updated: Date.now() })));
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-quiz'); await page.click('#games-tab-notes');
      await page.waitForSelector('#notes-friends .fly-board-list li', { timeout: 10000 });
      const notesRows = await page.$$eval('#notes-friends .fly-board-list li', l => l.map(x => x.textContent));
      await page.click('#games-tab-sizes');
      await page.waitForSelector('#sizes-friends .fly-board-list li', { timeout: 10000 });
      const sizesRows = await page.$$eval('#sizes-friends .fly-board-list li', l => l.map(x => x.textContent));
      // Two boards: today's longest streaks, and the longest ever (the test friend's 30 in a row beats the checks')
      const sizesBoards = await page.$$eval('#sizes-friends .sizes-boards > div', d => d.map(x => [x.querySelector('h3').textContent, [...x.querySelectorAll('li')].map(l => l.textContent)]));
      await page.click('#games-tab-quiz');
      // The same boards on the Leaderboard, one tab each (and the quiz on its own tab)
      await page.click('#games-tab-board');
      const board = async (tab, box) => { await page.click('#board-tab-' + tab); await page.waitForSelector(box + ' .fly-board-list li', { timeout: 10000 });
        return { one: await page.locator('#games-board [role="tabpanel"]:not([hidden])').count() === 1, rows: await page.locator(box + ' .fly-board-list li').count() }; };
      const chNotes = await board('notes', '#friend-notes'), chSizes = await board('sizes', '#friend-sizes'), chFly = await board('flyway', '#friend-flyway'), chGiss = await board('giss', '#friend-giss');
      const gissRows = await page.$$eval('#friend-giss .fly-board-list li', l => l.map(x => x.textContent));
      const allNotes = await page.textContent('#friend-notes .all-time li'), allSizes = await page.textContent('#friend-sizes .all-time li');
      // The Hide: your numbers as the Hide kept them (not sent yet, so sent from here), today's board and the notebooks
      await page.evaluate(() => localStorage.setItem('lifelist.hide.score', JSON.stringify({ day: isoDay_(new Date()), today: { named: 9, scarce: 1, rare: 0, vagrant: 0 }, book: { species: 27, scarce: 3, rare: 1, vagrants: 1, watches: 4 } })));
      await board('hide', '#friend-hide');
      await page.locator('#friend-hide').screenshot({ path: path.join(SHOTS, 'hide-leaderboard.png') });
      hideSeen = { sent: gameSent.hide, today: await page.$$eval('#friend-hide > .fly-board-list li', l => l.map(x => x.textContent)), books: await page.$$eval('#friend-hide .all-time li', l => l.map(x => x.textContent)),
        marks: await page.locator('#friend-hide .all-time li .hide-mark').count(), sentStored: await page.evaluate(() => localStorage.getItem('lifelist.hide.sent') === localStorage.getItem('lifelist.hide.score')) };
      await page.click('#board-tab-quizzes');
      await page.waitForSelector('#friend-quiz-board .fly-legacy', { timeout: 5000 }); await page.waitForTimeout(500);
      const quizRows = await page.$$eval('#friend-quiz-board .fly-board-list li', l => l.map(x => x.textContent));
      await page.click('#games-tab-quiz');
      const chOk = [chNotes, chSizes, chFly, chGiss].every(x => x.one && x.rows >= 1) && /^1.*A test friend.*30 \/ 30/.test(gissRows[0]) && gissRows.some(r => /You/.test(r)) && !!gameSent.giss && chNotes.rows === notesRows.length + 1 &&
        /^1.*A test friend80%40 of 50 birds right · 5 quizzes$/.test(quizRows[0]) && /^–.*You100%10 of 10 birds right · 1 quiz · 20 birds to go$/.test(quizRows[1]) &&
        /^1.*A test friend4 wins12 birds · 4 tries each · 1 h 5 min in all$/.test(allNotes) && /30 in a row12 days · 4 on average · 4 wins/.test(allSizes);
      await goTo(page, 'quiz-plate');
      await page.evaluate(() => localStorage.removeItem('lifelist.share'));
      await goTo(page, 'friends-plate');
      // The friend named it on the first try; the checks took three (a wrong guess, a hint, then the bird). Their best streak is 1; the checks' is at least that
      const s = gameSent.sizes || {};
      return chOk && gameSent.notes && gameSent.notes.clues === 3 && notesRows.length === 2 && /^1.*A test friend.*1 try/.test(notesRows[0]) && /^2.*You.*3 tries/.test(notesRows[1]) &&
        sizesBoards.length === 2 && /Today/.test(sizesBoards[0][0]) && /ever/.test(sizesBoards[1][0]) && /^1.*A test friend.*30 in a row/.test(sizesBoards[1][1][0]) &&
        (!s.best || (s.today >= 1 && s.day && sizesBoards[0][1].some(r => /You/.test(r)) && sizesBoards[1][1].some(r => /You/.test(r)) && sizesRows.length === 4));
    })(), JSON.stringify(gameSent));
    check('The Hide on the Leaderboard: your numbers sent from here if the Hide couldn\'t; today\'s watches and the notebooks, most birds first, with scarce, rare and vagrants (never which birds)', !!hideSeen &&
      !!hideSeen.sent && hideSeen.sent.book.species === 27 && !('birds' in hideSeen.sent) && hideSeen.sentStored &&
      /^1.*A test friend.*13 \/ 15/.test(hideSeen.today[0] || '') && /^2.*You.*9 \/ 15/.test(hideSeen.today[1] || '') &&
      /^1.*A test friend.*41 birds.*12 watches/.test(hideSeen.books[0] || '') && /^2.*You.*27 birds.*4 watches/.test(hideSeen.books[1] || '') && hideSeen.marks === 6, JSON.stringify(hideSeen));
  });

  part('Friends: Flyway\'s board', { wide: true, needs: ['Flyway', 'Friends: add one, and compare'] }, async () => {
    check('today\'s Flyway with friends: your finish is sent, and fewer hints rank above a quicker time with more', await (async () => {
      await page.evaluate(() => localStorage.setItem('lifelist.share', JSON.stringify({ code: 'ROBIN-TEST-0001', editKey: '0'.repeat(32), name: 'Me', species: 1, updated: Date.now() })));
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-quiz'); await page.click('#games-tab-flyway');                 // opening it sends the finished board
      await page.waitForSelector('#flyway-friends .fly-board-list li', { timeout: 10000 });
      await page.waitForFunction(() => document.querySelectorAll('#flyway-friends .fly-board-list li').length >= 2, null, { timeout: 5000 }).catch(() => {});
      const rows = await page.$$eval('#flyway-friends .fly-board-list li', l => l.map(x => x.textContent));
      flyWhy = JSON.stringify({ sent: flySent, rows });
      await page.click('#games-tab-quiz');
      await page.evaluate(() => localStorage.removeItem('lifelist.share'));
      await goTo(page, 'friends-plate');
      // The test friend took 15 minutes with no hints; the checks' own finish used hints, so the friend comes first
      return flySent && flySent.board === flyBoard && flySent.hints >= 1 && rows.length === 2 && /^1.*A test friend.*no hints.*15:00/.test(rows[0]) && /^2.*You/.test(rows[1]);
    })(), flyBoard + ' ' + flyWhy);
  });

  part('Friends: leaderboard, trips, near you, Ask your list, Plan a trip', { wide: true, needs: ['Friends: add one, and compare'] }, async () => {
    await goTo(page, 'friends-plate');
    check('the birds only one of you has seen show as sticker walls', await page.evaluate(() =>
      document.querySelectorAll('#friend-compare .friend-walls [data-fw-list="theirs"] .friend-wall li').length >= 1 &&
      document.querySelectorAll('#friend-compare .friend-walls [data-fw-list="mine"] .friend-wall li').length >= 1));
    check('Friends is three boxes, with Compare open after adding a friend', await page.evaluate(() =>
      document.querySelectorAll('#friend-boxes [role="tab"]').length === 3 && !document.querySelector('#fbox-compare').hidden && document.querySelector('#fbox-count').hidden));
    await page.click('#fbox-tab-count');
    check('the leaderboard lists you and them', (await page.locator('#friend-board .friend-rank').count()) === 2);
    check('friends\' lists are fetched again when the app comes back after a while away, not sooner', await (async () => {
      const before = manyCount;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));          // back after a moment: kept
      await page.waitForTimeout(500);
      const soon = manyCount;
      await page.evaluate(() => { const real = window.__realNow = Date.now; Date.now = () => real.call(Date) + 16 * 60000; document.dispatchEvent(new Event('visibilitychange')); });
      await page.waitForFunction(() => document.querySelectorAll('#friend-board .friend-rank').length === 2, null, { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(500);
      const later = manyCount;
      await page.evaluate(() => { Date.now = window.__realNow; });                                // time back as it was
      return soon === before && later === before + 1 && (await page.locator('#friend-board .friend-rank').count()) === 2;
    })(), manyCount);
    let fixesArrived = false, syncLine = '', gamesWhy = '';
    check('games finished on your other device show as done here (Home and Test yourself), The Hide\'s notebook and seat too, and this device\'s are sent back', await (async () => {
      const games = ['lifelist.dailyQuiz', 'lifelist.gissDays', 'lifelist.gissStreak', 'lifelist.notesDays', 'lifelist.share', 'lifelist.fixes', 'lifelist.fixesAt', 'lifelist.hide.notebook', 'lifelist.hide.seat'];
      const had = await page.evaluate(keys => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), games);
      const today = await page.evaluate(() => isoDay_(new Date()));
      // This device: no games today, but yesterday's Field notes finished here (to send back)
      await page.evaluate(([keys, day]) => {
        keys.forEach(k => localStorage.removeItem(k));
        localStorage.setItem('lifelist.share', JSON.stringify({ code: 'ROBIN-TEST-0001', editKey: '0'.repeat(32), name: 'Me', species: 1, updated: Date.now() }));
        const y = new Date(day + 'T12:00:00'); y.setDate(y.getDate() - 1);
        const notes = JSON.parse(localStorage.getItem('lifelist.notesDays') || '{}'); notes[isoDay_(y)] = { v: 3, i: 1, done: true, guesses: [], hints: 0, seconds: 60 };
        localStorage.setItem('lifelist.notesDays', JSON.stringify(notes));
        // The Hide, watched here on Christmas Day, with this device's own seat
        localStorage.setItem('lifelist.hide.notebook', JSON.stringify({ edition: 1, days: { '2026-12-25': { place: 'jungle', birds: ['potoo'], tries: { potoo: 1 } } } }));
        localStorage.setItem('lifelist.hide.seat', 'phone123');
      }, [games, today]);
      // The other device: today's quiz (7 of 10) and today's GISS (21 of 30)
      otherGames = { quiz: { last: today, streak: 1, best: 1, scores: { [today]: 7 } },
        giss: { days: { [today]: { k: 10, stage: 0, score: 21, got: [], done: true, seconds: 80 } }, streak: { last: today, streak: 1, best: 1, scores: { [today]: 1 } } },
        hide: { days: { '2026-12-24': { place: 'forest', birds: ['robin', 'wren'], tries: { robin: 1, wren: 2 } } }, seat: 'laptop99' } };
      keptSent = null;
      await page.evaluate(() => { const real = window.__realNow = Date.now; Date.now = () => real.call(Date) + 20 * 60000; });  // a while since the last look (the check before looked 16 minutes on)
      await goTo(page, 'home-plate');
      const home = await page.waitForFunction(() => /7\/10/.test(document.querySelector('#today-card').textContent) && /21\/30/.test(document.querySelector('#today-card').textContent),
        null, { timeout: 8000 }).then(() => true).catch(() => false);
      await goTo(page, 'quiz-plate');
      const quizText = await page.textContent('#quiz-daily');
      for (let n = 0; n < 20 && !keptSent; n++) await page.waitForTimeout(200);
      const sentBack = !!(keptSent && keptSent.mine.games && keptSent.mine.games.notes && Object.keys(keptSent.mine.games.notes.days).length === 1);
      fixesArrived = await page.evaluate(() => /corvus cornix/.test(localStorage.getItem('lifelist.fixes') || ''));
      const hide = await page.evaluate(() => { const b = JSON.parse(localStorage.getItem('lifelist.hide.notebook')); return { days: Object.keys(b.days).sort().join(), edition: b.edition, seat: localStorage.getItem('lifelist.hide.seat') }; });
      const hideOk = hide.days === '2026-12-24,2026-12-25' && hide.edition === 1 && hide.seat === 'laptop99' && !!(keptSent && keptSent.mine.games.hide && keptSent.mine.games.hide.days['2026-12-25']);
      await goTo(page, 'friends-plate');
      syncLine = await page.textContent('#sync-state').catch(() => '');
      await page.evaluate(had => { Date.now = window.__realNow; Object.entries(had).forEach(([k, v]) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)); }, had);
      otherGames = null;
      await goTo(page, 'friends-plate');
      gamesWhy = JSON.stringify({ home, quiz: /Done today: 7 out of 10/.test(quizText), sentBack, kept: !!keptSent, today, hide });
      return home && /Done today: 7 out of 10/.test(quizText) && sentBack && hideOk;
    })(), gamesWhy);
    check('name fixes made on your other device arrive here, and Friends says this device is in step', fixesArrived && /In step with your other devices/.test(syncLine), syncLine);
    check('what\'s new at their latest update is shown', /New on A test friend/.test(await page.textContent('#friend-compare')));
    const tripBadge = await page.textContent('#fbox-tab-explore .fbox-badge');
    await page.click('#fbox-tab-explore');
    check('the Explore together tile says "1 new trip", and the trip is first, marked new', tripBadge === '1 new trip' && await page.evaluate(() =>
      document.querySelector('#fbox-explore').firstElementChild.id === 'friend-trips' && /New trip/.test(document.querySelector('#friend-trips .friend-trip.is-new').textContent) &&
      document.querySelector('#fbox-tab-explore .fbox-badge').hidden), tripBadge);
    check('their latest trip shows the birds new for you', await page.evaluate(() => !document.querySelector('#friend-trips').hidden &&
      document.querySelectorAll('#friend-trips .friend-birds li').length >= 1));
    check('a code that isn\'t one is turned away', await (async () => {
      await page.fill('#friend-code', 'not a code'); await page.click('#friend-form button[type="submit"]');
      return /doesn't look like a code/.test(await page.textContent('#friend-note'));
    })());
    check('the leaderboard ranks by other things too (best day)', await (async () => {
      await page.click('#fbox-tab-count');
      await page.click('#friend-board [data-metric="day"]');
      return /species in a day/.test(await page.textContent('#friend-board'));
    })());
    check('and by lifers this year, and the rarest this year', await (async () => {
      await page.click('#friend-board [data-metric="year"]');
      const year = await page.textContent('#friend-board');
      await page.click('#friend-board [data-metric="rare-year"]');
      return /lifers in \d{4}/.test(year) && /world region|None yet/.test(await page.textContent('#friend-board'));
    })());
    check('a friend\'s quiz is there to try, by the quiz and on the Leaderboard', await page.evaluate(() =>
      !!document.querySelector('#friend-quizzes [data-quiz-try]') && !!document.querySelector('#quiz-friends [data-quiz-try]')));
    let compared = [];
    check('trying it plays their quiz exactly: their birds and the names they were offered', await (async () => {
      await goTo(page, 'quiz-plate');
      await page.click('#games-tab-board'); await page.click('#board-tab-quizzes');
      await a11y(page, 'the Leaderboard');
      await page.screenshot({ path: path.join(SHOTS, '1440-leaderboard.png'), fullPage: false });
      await page.click('#friend-quizzes [data-quiz-try]');
      await page.waitForSelector('#quiz-game .quiz-option', { timeout: 10000 });
      const names = await page.$$eval('#quiz-game .quiz-option', b => b.map(x => x.textContent));
      const label = await page.textContent('#quiz-game .quiz-scope');
      // A wrong answer: the bird picked beside the right one
      await page.click('#quiz-game .quiz-option[data-n="1"]');
      await page.waitForSelector('#quiz-game .quiz-compare', { timeout: 5000 });
      compared = await page.$$eval('#quiz-game .quiz-compare-bird .bird-link', b => b.map(x => x.textContent));
      await a11y(page, 'a quiz, after a wrong answer');
      await goTo(page, 'friends-plate');
      return names.join('|') === 'Common Hoopoe|Great Bustard' && /A test friend/.test(label);
    })());
    check('a wrong answer shows the bird you picked beside the right one', compared.join('|') === 'Great Bustard|Common Hoopoe', compared.join('|'));
    await page.click('#fbox-tab-count');
    check('friends\' milestones are listed', (await page.locator('#friend-milestones .milestone').count()) >= 1);
    await page.click('#fbox-tab-explore');
    check('a friend\'s whole trip can be seen, new birds marked', await (async () => {
      await page.evaluate(() => { document.querySelector('#friend-trips details').open = true; });
      await page.click('#friend-trips [data-trip-all]');
      return page.evaluate(() => document.querySelectorAll('#friend-trips [data-trip-part="all"] li').length === 3 &&
        document.querySelectorAll('#friend-trips [data-trip-part="all"] li.new-for-you').length >= 1);
    })());
    check('their birds near you are found, nearest first', await (async () => {
      await page.context().grantPermissions(['geolocation']);
      await page.context().setGeolocation({ latitude: 51.5, longitude: 0 });
      await page.click('#friend-near [data-near-go]');
      await page.waitForSelector('#friend-near .near-list li', { timeout: 10000 });
      const names = await page.$$eval('#friend-near .near-list li .bird-link', b => b.map(x => x.textContent));
      return names[0] === 'European Bee-eater' && names.length === 2;
    })());
    check('Around me: a dot where you are, and the birds nearest first, each with how far', await (async () => {
      await goTo(page, 'explore-plate');
      await page.click('#explore-near');
      await page.waitForSelector('#explore-result .explore-nearest li', { timeout: 15000 });
      const first = await page.textContent('#explore-result .explore-nearest li:first-child');
      const dot = await page.locator('#explore-map .you-here').count();
      await goTo(page, 'friends-plate');
      return dot === 1 && /European Bee-eater/.test(first) && /3\.0 km away/.test(first);
    })());
    check('a fact file finds the bird near you, nearest first', await (async () => {
      await goTo(page, 'lifers-plate');
      await page.click('#lifers .bird-link');
      await page.waitForSelector('#factfile[open] [data-ff-near]', { timeout: 20000 });
      await page.click('#factfile [data-ff-near]');
      await page.waitForSelector('#factfile .ff-near-list li', { timeout: 10000 });
      const items = await page.$$eval('#factfile .ff-near-list li', l => l.map(x => x.textContent));
      await page.click('#factfile .ff-close');
      await goTo(page, 'friends-plate');
      return items.length === 2 && /^3\.0 km · A marsh/.test(items[0].trim());
    })());
    check('Ask your list: a follow-up, in its own box under the answer, carries the question before; the main box starts afresh', await (async () => {
      await goTo(page, 'ask-plate');
      await page.fill('#ask-input', 'Which birds have I seen?');
      await page.click('#ask-button');
      await page.waitForSelector('#ask-result .understood', { timeout: 10000 });
      const offered = await page.locator('#ask-result [data-ask-followup] input').count() === 1;
      await page.fill('#ask-followup-input', 'and which of those were in Spain?');
      await page.press('#ask-followup-input', 'Enter');
      await page.waitForFunction(() => /Following on from/.test(document.querySelector('#ask-result').textContent), null, { timeout: 10000 });
      const second = asked[asked.length - 1];
      // The main box always starts afresh
      await page.click('#ask-button');
      await page.waitForFunction(() => !/Following on from/.test(document.querySelector('#ask-result').textContent), null, { timeout: 10000 });
      const third = asked[asked.length - 1];
      await goTo(page, 'friends-plate');
      return offered && second.previous && second.previous.question === 'Which birds have I seen?' && second.previous.query.table === 'species' && !third.previous;
    })());
    check('Plan a trip: the AI\'s plan, checked, on its own map; and a plan by the page when the AI\'s fails', await (async () => {
      await goTo(page, 'plan-plate');
      await page.click('#plan-form button[type="submit"]');
      await page.waitForSelector('#plan-result .plan-stops li', { timeout: 15000 });
      const byAi = await page.textContent('#plan-result');
      const pins = await page.locator('#plan-map .leaflet-marker-icon').count();
      planFails = true;
      await page.click('#plan-form button[type="submit"]');
      await page.waitForSelector('#plan-result .plan-badge.by-code', { timeout: 15000 });
      const byCode = await page.textContent('#plan-result .plan-badge');
      planFails = false;
      await goTo(page, 'friends-plate');
      return /Suggested by the AI, checked by this page/.test(byAi) && /European Bee-eater over the marsh/.test(byAi) && pins >= 2 && /Planned by this page alone/.test(byCode);
    })());
    check('Explore together has Most wanted and Plan a trip together', await page.evaluate(() =>
      !document.querySelector('#friend-wants').hidden && !!document.querySelector('#friend-plan [data-plan-with]')));
    let savedOk = false;
    check('planning with a friend marks Explore\'s birds new for you both', await (async () => {
      await page.click('#friend-plan [data-plan-with]');
      await page.selectOption('#explore-country', 'GB');
      await page.waitForSelector('#explore-result .explore-joint', { timeout: 15000 });
      const ok = /new for you both/.test(await page.textContent('#explore-result .explore-joint'));
      await a11y(page, 'Explore with a friend');
      await page.selectOption('#explore-with', '');
      // Saved places: save it, then open it again from its button
      await page.waitForSelector('#explore-result [data-save-place]', { timeout: 15000 });
      await page.click('#explore-result [data-save-place]');
      savedOk = (await page.locator('#explore-saved [data-saved-go]').count()) === 1;
      await page.click('#explore-saved [data-saved-go]');
      await page.waitForSelector('#explore-result .explore-since', { timeout: 15000 });
      savedOk = savedOk && /since you last looked/.test(await page.textContent('#explore-result .explore-since'));
      await page.click('#explore-saved [data-saved-drop]');
      await goTo(page, 'friends-plate');
      return ok;
    })());
    check('birding together: matching outings show the days you birded together', await (async () => {
      await page.evaluate(() => localStorage.setItem('lifelist.share', JSON.stringify({ code: 'ROBIN-TEST-0001', editKey: '0'.repeat(32), name: 'Me', species: 1, together: true, updated: Date.now() })));
      await page.click('#fbox-tab-count');
      await page.click('#fbox-tab-compare'); await page.click('#friend-list [data-friend]');
      await page.waitForSelector('#friend-together .friend-together', { timeout: 10000 });
      const text = await page.textContent('#friend-together');
      await a11y(page, 'comparing with a friend');
      for (const box of ['count', 'explore']) { await page.click('#fbox-tab-' + box); await a11y(page, 'Friends: ' + box); }
      await page.evaluate(() => localStorage.removeItem('lifelist.share'));
      return /Birding together/.test(text) && /\d+ days?/.test(text) && /first day out together/.test(text);
    })());
    check('a place can be saved, and opened again with what\'s new since', savedOk);
    check('nothing in Friends makes the page scroll sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: path.join(SHOTS, '1440-friends.png'), fullPage: false });
    await page.evaluate(() => { localStorage.removeItem('lifelist.friends'); });
  });

  part('Privacy and accessibility', { wide: true }, async () => {
    check('the footer\'s Privacy and Accessibility open from their buttons, one at a time', await (async () => {
      await page.click('footer [data-fold="privacy"]');
      const privacy = await page.evaluate(() => document.querySelector('#privacy').open && !document.querySelector('#about').open);
      await a11y(page, 'Privacy');
      await page.click('#accessibility summary');
      await a11y(page, 'Accessibility');
      return privacy && await page.evaluate(() => document.querySelector('#accessibility').open && !document.querySelector('#privacy').open);
    })());
  });

  part('Wide screen: no errors', { wide: true, last: true }, async () => {
    a11yCheck('on the wide screen');
    check('no errors on the wide screen', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Controls: one size of each', {}, async () => {
    // ---- One of each control (REDESIGN.md, Controls): every section's switches, buttons and chips are each one height ----
    // (In a page of its own: visiting every section draws them all, which the checks above mustn't see)
    page = await openPage(browser, base, 1440, 900);
    await loadSample(page);
    const controlSizes = await page.evaluate(async () => {
      const seen = { switch: new Set(), button: new Set(), chip: new Set() }, here = location.hash;
      for (const p of document.querySelectorAll('main .plate[id]')) {
        location.hash = p.id; await new Promise(r => setTimeout(r, 400));
        for (const el of p.querySelectorAll('.switch, .button, .chip')) {
          const h = Math.round(el.getBoundingClientRect().height); if (!h || !el.offsetParent) continue;
          seen[el.classList.contains('switch') ? 'switch' : el.classList.contains('chip') ? 'chip' : 'button'].add(h);
        }
      }
      location.hash = here; await new Promise(r => setTimeout(r, 400));
      return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v]]));
    });
    check('one switch size (36 px), one button size (44 px) and one chip size (32 px), in every section',
      controlSizes.switch.join() === '36' && controlSizes.button.join() === '44' && controlSizes.chip.join() === '32', JSON.stringify(controlSizes));
  });

  part('The bar: its sizes, and sliding away', {}, async () => {
    // ---- Navigation (REDESIGN.md): three levels, each smaller than the one above; where you are, outlined in its colour;
    // the bar out of the way while you scroll (either way), back when you stop; Home's doors in link rows of one size ----
    // (A fresh page: the check above visits every section, which leaves the bar where this one can't start from)
    await page.context().close();
    page = await openPage(browser, base, 1440, 900);
    await loadSample(page);
    await page.click('#home-doors [data-door-group="count-plate"]');      // as a person would: Home's Your birds door
    await page.waitForFunction(() => location.hash === '#count-plate' && getComputedStyle(document.querySelector('#section-nav')).display !== 'none', null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(600);
    const navLook = await page.evaluate(async () => {
      scrollTo(0, 0); await new Promise(r => setTimeout(r, 400));
      const h = el => Math.round(el.getBoundingClientRect().height);
      const group = document.querySelector('#section-nav .nav-group-tab.here'), sec = document.querySelector('#section-nav a.here');
      const outlined = el => { const c = getComputedStyle(el); return c.borderTopWidth === '1px' && /inset/.test(c.boxShadow) && c.borderTopColor !== getComputedStyle(document.querySelector('#section-nav a:not(.here)')).borderTopColor; };
      const sizes = { at: location.hash, group: group && h(group), section: sec && h(sec), outlined: !!(group && sec && outlined(group) && outlined(sec)) };   // measured here, before Home (where the bar isn't shown)
      const nav = document.querySelector('#section-nav'), wait = ms => new Promise(r => setTimeout(r, ms)), isAway = () => nav.classList.contains('away');
      // Scrolls in small steps, as a hand does: was it away all the while, and back once the page had stopped?
      const scrolled = async dy => { const seen = []; for (let k = 0; k < 10; k++) { scrollBy({ top: dy, behavior: 'instant' }); await wait(40); if (k > 1) seen.push(isAway()); } const moving = seen.every(Boolean); await wait(700); return { moving, back: !isAway() && nav.getBoundingClientRect().top === 8 }; };
      scrollTo({ top: 500, behavior: 'instant' }); await wait(700);           // past the full buttons, with room to scroll below (the page is about 1,900 px)
      const down = await scrolled(30), up = await scrolled(-20);
      scrollBy({ top: -3, behavior: 'instant' }); await wait(60); const steady = !isAway();                   // a wobble of the thumb doesn't move it
      const away = down.moving && up.moving, back = down.back && up.back && steady;
      location.hash = 'home-plate'; await new Promise(r => setTimeout(r, 900));
      const rows = [...new Set([...document.querySelectorAll('#home-doors .link-row')].filter(r => r.offsetParent).map(h))];
      return { ...sizes, away, back, rows };
    });
    check('the bar: groups 44 px, sections 40 (views are the 36 px switch); the open group and section outlined in its colour; it slides away while you scroll and back when you stop, and a 3 px wobble doesn\'t move it; Home\'s link rows all 44 px',
      navLook.group === 44 && navLook.section === 40 && navLook.outlined && navLook.away && navLook.back && navLook.rows.join() === '44', JSON.stringify(navLook));
    await page.context().close();
  });

  part('Laptop: a bird\'s link, the bar and the stickers', {}, async () => {
    // ---- Laptop: the bar at the top shrinks to pictures without moving the page ----
    page = await openPage(browser, base, 1100, 800);
    // A link to a bird's fact file: it says what it is, and opens once a list is loaded (after Names to check)
    await page.goto(base + '/?bird=Emu');
    await page.waitForFunction(() => !document.querySelector('#controls').hidden, null, { timeout: 30000 });
    const invited = await page.evaluate(() => !document.querySelector('#friend-invite').hidden && document.querySelector('#friend-invite').textContent);
    await loadSample(page);
    await page.waitForSelector('#factfile[open] #factfile-title', { timeout: 20000 });
    check('a link to a bird opens its fact file once a list is loaded', /fact file for Emu/.test(invited || '') && (await page.textContent('#factfile-title')) === 'Emu' &&
      !(await page.evaluate(() => location.search)));
    await page.click('#factfile .ff-close');
    await goTo(page, 'lifers-plate');
    await page.waitForTimeout(500);
    await page.locator('#lifers-more button').last().click();
    await page.waitForTimeout(2000);
    const steady = await page.evaluate(async () => {
      const nav = document.querySelector('#section-nav'), sec = document.querySelector('main .current');
      scrollTo(0, 0); await new Promise(r => setTimeout(r, 300));
      const navTop = nav.getBoundingClientRect().top + scrollY, at = () => Math.round(sec.getBoundingClientRect().top + scrollY), first = at();
      const moved = new Set(), states = new Set();
      for (let y = navTop - 150; y <= navTop + 250; y += 10) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); states.add(nav.classList.contains('stuck')); moved.add(at() - first); }
      for (let y = navTop + 250; y >= navTop - 150; y -= 10) { scrollTo(0, y); await new Promise(r => setTimeout(r, 40)); moved.add(at() - first); }
      return { moved: [...moved], states: [...states] };
    });
    check('the top bar shrinks to pictures as you scroll', steady.states.includes(true) && steady.states.includes(false));
    check('the page doesn\'t move when it does', steady.moved.length === 1 && steady.moved[0] === 0, 'moved by ' + steady.moved.join(', '));
    check('the stickers round the page stay put as you move about and play: none redrawn, only the footer\'s two moving with it', await page.evaluate(async () => {
      const wait = ms => new Promise(f => setTimeout(f, ms)), all = () => [...document.querySelectorAll('#lifer-scatter .scatter-sticker')];
      const at = () => new Map(all().filter(s => !s.hidden).map(s => [s, parseFloat(s.style.top)])), first = all();
      let was = at(), ok = first.length >= 4;
      for (const step of [() => { location.hash = 'quiz-plate'; }, '#games-tab-flyway', '#games-tab-notes', '#games-tab-sizes', '#games-tab-quiz', () => { location.hash = 'home-plate'; }, () => { location.hash = 'lifers-plate'; }]) {
        if (typeof step === 'string') document.querySelector(step).click(); else step();
        await wait(900);
        const now = at();
        ok = ok && first.every(s => s.isConnected) && [...now].filter(([s, p]) => was.has(s) && Math.abs(was.get(s) - p) > 12).length <= 2;
        was = now;
      }
      return ok;
    }));
    check('stickers show at laptop width too', (await page.locator('#lifer-scatter .scatter-sticker:not([hidden])').count()) >= 4);
    check('no errors at laptop width', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Phone: sections, the bar and a fact file', {}, async () => {
    // ---- Phone ----
    page = await openPage(browser, base, 375, 812);
    await loadSample(page);
    for (const id of ['home-plate', 'count-plate', 'explore-plate', 'day-plate']) {
      await page.evaluate(sid => { location.hash = sid; }, id);
      await page.waitForTimeout(700);
      check('the ' + id.replace('-plate', '') + ' section fits a phone', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(SHOTS, '375-' + id + '.png'), fullPage: false });
      await a11y(page, id);
    }
    check('on a phone every section of a group is in view at once, each name inside its tile, nothing to scroll sideways', await (async () => {
      const seen = [];
      for (const id of ['count-plate', 'explore-plate', 'quiz-plate']) {
        await goTo(page, id);
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));                 // at the top: the full buttons, not the slim row
        await page.waitForTimeout(400);
        seen.push(await page.evaluate(() => {
          const nav = document.querySelector('#section-nav'), links = [...nav.querySelectorAll('a')].filter(a => a.offsetParent);
          return nav.scrollWidth <= nav.clientWidth && links.every(a => { const r = a.getBoundingClientRect(), l = a.querySelector('.nav-label'); return r.left >= 0 && r.right <= innerWidth && l.scrollWidth <= a.clientWidth - 8; }) ? links.length : 0;   // each name inside its own tile, with room either side (not just whole)
        }));
      }
      return seen.join() === '7,2,2';
    })());
    check('on a phone with curved corners (an iPhone), the tab bar\'s buttons sit above the curve, and the page ends above the bar', await (async () => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 0, right: 0 } });
      await page.waitForTimeout(300);
      const ok = await page.evaluate(() => {
        const bar = document.querySelector('.tab-bar').getBoundingClientRect(), low = Math.max(...[...document.querySelectorAll('.tab-bar .tab')].map(t => t.getBoundingClientRect().bottom));
        return Math.abs(bar.bottom - innerHeight) < 2 && low <= innerHeight - 34 && parseFloat(getComputedStyle(document.body).paddingBottom) >= bar.height - 5;
      });
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
      return ok;
    })());
    check('the dotted route ends at its X in the space above the footer, clear of the words and the section', await page.evaluate(async () => {
      scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 600));
      const path = document.querySelector('#trail path.route'), end = path.getPointAtLength(path.getTotalLength());
      const at = path.ownerSVGElement.getBoundingClientRect().top + end.y;
      return at < document.querySelector('.colophon').firstElementChild.getBoundingClientRect().top && at > document.querySelector('main .current').getBoundingClientRect().bottom;
    }));
    await page.evaluate(() => { location.hash = 'lifers-plate'; });             // a long section, to scroll past the buttons
    await page.waitForTimeout(700);
    await page.evaluate(() => scrollTo(0, document.querySelector('#section-nav').getBoundingClientRect().bottom + scrollY + 300));
    await page.waitForTimeout(600);
    check('on a phone the section buttons come with you down the page, as one slim row, without moving it', await page.evaluate(async () => {
      const nav = document.querySelector('#section-nav'), sec = document.querySelector('main .current'), at = () => Math.round(sec.getBoundingClientRect().top + scrollY);
      const links = [...nav.querySelectorAll('a')].filter(a => a.offsetParent).map(a => a.getBoundingClientRect()), r = nav.getBoundingClientRect(), stuckAt = at();
      const ok = nav.classList.contains('stuck') && r.top >= 0 && r.top < 12 && r.height < 60 && links.length === 7 && links.every(b => b.top === links[0].top && b.right <= innerWidth && b.width >= 24 && b.height >= 24);
      const back = scrollY;
      scrollTo({ top: 0, behavior: 'instant' }); await new Promise(f => setTimeout(f, 400));
      const free = !nav.classList.contains('stuck') && Math.abs(at() - stuckAt) <= 1;
      scrollTo({ top: back, behavior: 'instant' }); await new Promise(f => setTimeout(f, 400));
      return ok && free;
    }));
    check('on a phone, moving between sections shows each heading clear of the section buttons, and the page doesn\'t shift after', await page.evaluate(async () => {
      const nav = document.querySelector('#section-nav'), wait = ms => new Promise(f => setTimeout(f, ms)), at = () => Math.round(document.querySelector('main .current').getBoundingClientRect().top + scrollY), out = [];
      for (const id of ['count-plate', 'lifers-plate', 'quiz-plate', 'status-plate']) {
        location.hash = id; await wait(1300);
        const clear = document.querySelector('#' + id + ' h2').getBoundingClientRect().top >= nav.getBoundingClientRect().bottom, y = scrollY, before = at();
        scrollTo({ top: 0, behavior: 'instant' }); await wait(400);
        out.push(clear && Math.abs(at() - before) <= 1);
        scrollTo({ top: y, behavior: 'instant' }); await wait(400);
      }
      location.hash = 'lifers-plate'; await wait(1300);
      return out.every(Boolean);
    }));
    // The tab bar at the bottom: Home and the three groups; a group opens where you were last in it
    check('on a phone, the title has room above it, where the list came from is one tidy line (a chip), and the search box\'s hint fits', await page.evaluate(() => {
      const h1 = document.querySelector('.masthead h1').getBoundingClientRect(), chip = document.querySelector('#source-label').getBoundingClientRect();
      const input = document.querySelector('#bird-find-input'), c = document.createElement('canvas').getContext('2d');
      c.font = getComputedStyle(input).font;
      const room = input.clientWidth - parseFloat(getComputedStyle(input).paddingLeft) - parseFloat(getComputedStyle(input).paddingRight);
      return h1.top + scrollY >= 20 && chip.height < 40 && chip.left >= 0 && chip.right <= innerWidth && chip.top > h1.bottom - 2 && c.measureText(input.placeholder).width <= room;
    }));
    check('a phone has a tab bar of Home and the three groups at the bottom, centred, and a group carries on where you were in it', await (async () => {
      const tabs = await page.$$eval('.tab-bar .tab-label', l => l.map(x => x.textContent));
      const shown = await page.evaluate(() => { const r = document.querySelector('.tab-bar').getBoundingClientRect(); return r.height > 30 && Math.abs(r.bottom - innerHeight) < 2; });
      const strip = await page.evaluate(() => getComputedStyle(document.querySelector('.mini-nav')).display === 'none');
      // Centred, however many tabs: the same margin either side, and every tab the same width
      const centred = await page.evaluate(() => {
        const r = [...document.querySelectorAll('.tab-bar .tab')].map(t => t.getBoundingClientRect());
        return Math.abs(r[0].left - (innerWidth - r[r.length - 1].right)) < 2 && r.every(x => Math.abs(x.width - r[0].width) < 2);
      });
      await goTo(page, 'friends-plate');
      await page.click('.tab-bar [data-tab-group="1"]');                                     // Go birding
      await page.waitForTimeout(500);
      const straight = await page.evaluate(() => location.hash === '#explore-plate');
      await page.click('.tab-bar [data-tab-group="2"]');                                     // Play & share: back to Friends, where you were
      await page.waitForTimeout(500);
      const remembered = await page.evaluate(() => location.hash === '#friends-plate' && document.querySelector('.tab-bar [data-tab-group="2"]').classList.contains('here'));
      await page.click('.tab-bar [data-tab-home]');
      await page.waitForTimeout(500);
      const home = await page.evaluate(() => location.hash === '#home-plate' && document.querySelector('.tab-bar [data-tab-home]').classList.contains('here'));
      await goTo(page, 'lifers-plate');
      await page.waitForTimeout(300);
      return tabs.join() === 'Home,Your birds,Go birding,Play & share' && shown && strip && centred && straight && remembered && home;
    })());
    await page.click('#lifers .bird-link');
    await page.waitForSelector('#factfile[open] .ff-about', { timeout: 20000 });
    const gapsPhone = await closeGaps(page);
    check('on a phone too, the fact file\'s × sits inside its border, and its contents scroll', gapsPhone.slice(0, 4).every(g => g >= 8) && gapsPhone[4] > 0, gapsPhone.join(', ') + ' px');
    await a11y(page, 'fact file');
    await page.click('#factfile .ff-close');
    a11yCheck('on a phone');
    check('no errors on a phone', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Explore\'s map on a phone', {}, async () => {
    // ---- Explore's map on a phone: fingers, a small screen, many places ----
    // (Tested before the change: a pop-up ran off the top of a 260 px map and covered its zoom buttons, a tap on the land
    // changed the country, and a country's 26 pins made 193 overlapping pairs)
    page = await openPage(browser, base, 390, 844, { context: { isMobile: true, hasTouch: true } });
    {
      const avi = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'avilist.json'), 'utf8')), codes = avi.species.filter(x => x[5]).map(x => x[5]);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const spots = Array.from({ length: 30 }, (_, k) => ({ loc: ['Marsh', 'Reservoir', 'Wood', 'Estuary', 'Heath', 'Country Park'][k % 6] + ' ' + (k + 1), lat: 50.8 + rnd() * 3.2, lng: -2.6 + rnd() * 4, hotspot: 'L' + (1000 + k) }));
      const sightings = Array.from({ length: 80 }, (_, k) => { const p = spots[Math.floor(rnd() * rnd() * 30)];
        return { code: codes[(k * 131) % codes.length], loc: p.loc, lat: p.lat, lng: p.lng, hotspot: p.hotspot, date: '2026-12-0' + (1 + k % 9) }; });
      await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
        const ask = JSON.parse(route.request().postData() || '{}');
        route.fulfill({ contentType: 'application/json', body: JSON.stringify(ask.action === 'recent' ? { ok: true, days: 30, species: sightings } : { ok: true }) });
      });
    }
    await loadSample(page);
    await goTo(page, 'explore-plate');
    await page.selectOption('#explore-country', 'GB');
    await page.waitForSelector('#explore-result [data-pin]', { timeout: 20000 });
    await page.waitForTimeout(1500);
    check('on a phone, choosing a place brings the map up, most of the screen, the place menus folded to one line, zoomed to the pins with none overlapping', await page.evaluate(() => {
      const m = document.querySelector('#explore-map').getBoundingClientRect(), marks = [...document.querySelectorAll('#explore-map .leaflet-marker-icon')].map(x => x.getBoundingClientRect());
      let overlaps = 0;
      for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) { const a = marks[i], b = marks[j]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) overlaps++; }
      return m.top < 120 && m.height >= innerHeight * 0.55 && !document.querySelector('#explore-places').open && marks.length >= 6 && overlaps === 0;
    }));
    check('the map\'s buttons are big enough for a finger (44 px): zoom, fit the pins, full screen; its credit an ⓘ', await page.evaluate(() =>
      [...document.querySelectorAll('#explore-map .leaflet-bar a')].length >= 4 && [...document.querySelectorAll('#explore-map .leaflet-bar a')].every(a => a.getBoundingClientRect().width >= 44 && a.getBoundingClientRect().height >= 44) &&
      document.querySelector('#explore-map .leaflet-control-attribution').getBoundingClientRect().height < 32));
    check('tapping a pin opens its place in a sheet along the foot, above the tab bar, not a pop-up on the map; the pin stays in view above it', await (async () => {
      await page.evaluate(() => scrollTo(0, document.querySelector('#explore-map').getBoundingClientRect().top + scrollY - 64));
      await page.waitForTimeout(600);
      const at = await page.evaluate(() => { const m = document.querySelector('#explore-map').getBoundingClientRect();
        const p = [...document.querySelectorAll('#explore-map .map-pin')].find(x => { const r = x.getBoundingClientRect(); return r.top > m.top + 60 && r.bottom < m.bottom - 30 && r.left > m.left + 60; });
        if (!p) return null; const r = p.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      if (!at) return false;
      await page.touchscreen.tap(at.x, at.y);
      await page.waitForTimeout(900);
      return page.evaluate(() => { const s = document.querySelector('#map-sheet'), t = document.querySelector('.tab-bar').getBoundingClientRect(), r = s.getBoundingClientRect();
        const pin = document.querySelector('#explore-map .map-pin.picked');
        return !s.hidden && r.bottom <= t.top + 1 && r.height <= innerHeight * 0.4 && !document.querySelector('#explore-map .leaflet-popup') &&
          !!pin && pin.getBoundingClientRect().bottom <= r.top && /new birds? last reported here/.test(s.textContent); });
    })());
    await page.screenshot({ path: path.join(SHOTS, '390-explore-sheet.png') });
    check('its handle shows all of it; its × closes it', await (async () => {
      const short = await page.evaluate(() => document.querySelector('#map-sheet').getBoundingClientRect().height);
      await page.click('#map-sheet .map-sheet-grip'); await page.waitForTimeout(400);
      const tall = await page.evaluate(() => document.querySelector('#map-sheet').getBoundingClientRect().height);
      await page.click('#map-sheet .map-sheet-close');
      return tall > short && await page.evaluate(() => document.querySelector('#map-sheet').hidden);
    })());
    check('a tap on the land offers that place ("…: show its birds") rather than going there', await (async () => {
      const trail = () => page.evaluate(() => document.querySelector('#explore-trail').textContent.replace(/\s+/g, ' ').trim());
      const before = await trail();
      const spot = await page.evaluate(() => { const m = document.querySelector('#explore-map').getBoundingClientRect();
        const marks = [...document.querySelectorAll('#explore-map .leaflet-marker-icon')].map(x => x.getBoundingClientRect());
        for (let y = m.top + 120; y < m.bottom - 40; y += 12) for (let x = m.left + 70; x < m.right - 20; x += 12) {
          const el = document.elementFromPoint(x, y);
          if (el && el.matches('path.leaflet-interactive') && marks.every(r => Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y) > 50)) return { x, y };
        } return null; });
      if (!spot) return false;
      await page.touchscreen.tap(spot.x, spot.y);
      await page.waitForTimeout(1200);
      const offered = await page.$eval('.place-offer-go', b => b.textContent).catch(() => '');
      return (await trail()) === before && /show its birds/.test(offered);
    })());
    check('a bird\'s 📍 in the list goes up to its pin, and "Back to the list" comes back down to that bird', await (async () => {
      await page.keyboard.press('Escape');
      const btn = page.locator('#explore-result [data-pin]').nth(11);
      await btn.scrollIntoViewIfNeeded();
      const sci = await btn.evaluate(b => b.closest('li').dataset.sci), b = await btn.boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForTimeout(1500);
      const up = await page.evaluate(() => !document.querySelector('#map-sheet').hidden && !document.querySelector('#map-back').hidden &&
        document.querySelector('#explore-map').getBoundingClientRect().top < innerHeight / 3);
      await page.click('#map-back');
      await page.waitForTimeout(1200);
      return up && await page.evaluate(sci => { const li = [...document.querySelectorAll('#explore-result li[data-sci]')].find(x => x.dataset.sci === sci); const r = li.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && document.querySelector('#map-sheet').hidden && document.querySelector('#map-back').hidden; }, sci);
    })());
    check('full screen fills the phone with the map, and Escape leaves it', await (async () => {
      await page.evaluate(() => document.querySelector('#explore-map').scrollIntoView());
      await page.click('#explore-map .map-full-button');
      await page.waitForTimeout(500);
      const full = await page.evaluate(() => { const r = document.querySelector('#explore-map').getBoundingClientRect(); return r.width >= innerWidth - 2 && r.height >= innerHeight * 0.85; });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      return full && await page.evaluate(() => !document.querySelector('.map-full') && !document.body.classList.contains('map-full-on'));
    })());
    await a11y(page, 'Explore on a phone, with the sheet');
    check('no errors in Explore on a phone', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Installing the app: an iPhone', {}, async () => {
    // ---- Installing the app ----
    page = await openPage(browser, base, 390, 844, { context: { userAgent: IPHONE, isMobile: true, hasTouch: true } });
    check('an iPhone gets an Install the app button', await page.isVisible('#install-button'));
    await page.click('#install-button');
    check('on an iPhone it shows the Add to Home Screen steps', await page.isVisible('#install-ios'));
    await page.screenshot({ path: path.join(SHOTS, '390-install-iphone.png') });
    await page.context().close();
  });

  part('Friend and device links', {}, async () => {
    // A friend's link opened in Safari on an iPhone: the code can be copied into the app (links never open home-screen apps there)
    page = await openPage(browser, base, 390, 844, { context: { userAgent: IPHONE, isMobile: true, hasTouch: true } });
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => route.fulfill({ contentType: 'application/json',
      body: JSON.stringify({ ok: true, code: 'SWIFT-K7Q4-M2XD', updated: Date.now(), summary: { v: 1, name: 'A test friend', birds: [['Erithacus rubecula', '', 'GB']] } }) }));
    await page.goto(base + '/?friend=SWIFT-K7Q4-M2XD');
    await page.waitForSelector('#friend-invite:not([hidden])', { timeout: 10000 });
    check('on an iPhone, a friend\'s link offers their code to copy into the app', (await page.getAttribute('#friend-invite [data-copy-code]', 'data-copy-code')) === 'SWIFT-K7Q4-M2XD');
    await page.context().close();
    // Your code on another device: a device link brings your code, key, friends and settings, and leaves the address
    page = await openPage(browser, base, 1100, 800);
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
      const ask = JSON.parse(route.request().postData() || '{}');
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(ask.op === 'mine'
        ? { ok: true, code: 'OWL-0000-0000', mine: { friends: [{ code: 'SWIFT-K7Q4-M2XD', name: 'A test friend', seen: 0 }], settings: { name: 'Me', colour: 'plum' }, changed: 5 }, updated: 5 }
        : { ok: true, code: 'OWL-0000-0000', updated: Date.now(), summary: { v: 1, name: 'Me', totals: { species: 1 }, birds: [['Erithacus rubecula', '', 'GB']] } }) });
    });
    await page.goto(base + '/?d=1#device=OWL-0000-0000.' + '0123456789abcdef'.repeat(2));
    await page.waitForFunction(() => /now uses your code/.test(document.querySelector('#friend-invite').textContent), null, { timeout: 10000 });
    check('a device link brings your code, friends and colour to this device, and leaves the address', await page.evaluate(() => {
      const mine = JSON.parse(localStorage.getItem('lifelist.share')), friends = JSON.parse(localStorage.getItem('lifelist.friends'));
      return mine.code === 'OWL-0000-0000' && mine.editKey.length === 32 && mine.colour === 'plum' && friends.length === 1 && !location.href.includes('device');
    }));
    await page.context().close();
  });

  part('A list kept on this device', {}, async () => {
    check('a list kept on this device opens by itself next time, with your latest lifer\'s sticker on Home and countries named in Milestones', await (async () => {
      page = await openPage(browser, base, 1100, 800);
      await page.check('#keep-list');
      await page.setInputFiles('#file', { name: 'MyEBirdData.csv', mimeType: 'text/csv', buffer: fs.readFileSync(path.join(ROOT, 'data', 'sample-ebird.csv')) });
      await page.waitForFunction(() => document.body.classList.contains('loaded'), null, { timeout: 15000 });
      const isKept = () => page.evaluate(() => new Promise(r => { const o = indexedDB.open('lifelist', 1);
        o.onsuccess = () => { try { const g = o.result.transaction('lists').objectStore('lists').get('mine'); g.onsuccess = () => r(!!g.result); g.onerror = () => r(false); } catch (e) { r(false); } }; o.onerror = () => r(false); }));
      for (let n = 0; n < 20 && !(await isKept()); n++) await page.waitForTimeout(250);     // (kept in the browser's storage)
      // The country names arrive late, as on a slow connection: the list must wait for them (they once showed as "BG")
      await page.route('**/data/countries.json', async r => { await new Promise(x => setTimeout(x, 2000)); r.continue(); });
      await page.reload();
      let opened = false;
      for (let n = 0; n < 60 && !opened; n++) {
        await page.waitForTimeout(500);
        opened = await page.evaluate(() => document.body.classList.contains('loaded') && /kept on this device/i.test(document.body.textContent)).catch(() => false);
      }
      // ...with your latest lifer's sticker on Home, not its silhouette (the stickers' list once arrived after it was drawn)
      const sticker = await page.evaluate(() => !!document.querySelector('#home-doors .home-lifer .icon img')).catch(() => false);
      const places = await page.evaluate(() => [...document.querySelectorAll('#milestones .milestone.kind-place .milestone-detail')].map(x => x.textContent.trim())).catch(() => []);
      await page.context().close();
      return opened && sticker && places.length > 0 && places.every(p => p.length > 2);
    })());
  });

  part('On all my devices', {}, async () => {
    let syncWhy = '';
    // Your list on all your devices: one device sends its file, locked; another with your code fetches it, unlocks it and opens it
    check('On all my devices: a file loaded on one device is sent locked, and another device with your code opens it by itself', await (async () => {
      const SHARE = JSON.stringify({ code: 'OWL-0000-0000', editKey: '0123456789abcdef'.repeat(2), name: 'Me', species: 1, updated: Date.now() });
      let kept = null;
      const lyrebird = route => {
        const ask = JSON.parse(route.request().postData() || '{}');
        const body = ask.op === 'file' && ask.data ? (kept = { data: ask.data, mark: ask.mark }, { ok: true, kept: true, mark: ask.mark })
          : ask.op === 'file' ? (kept ? { ok: true, data: kept.data, mark: kept.mark } : { ok: false, error: 'not-found' })
          : ask.op === 'mine' ? Object.assign({ ok: true, code: ask.code }, kept ? { fileMark: kept.mark } : {})
          : { ok: true, code: 'OWL-0000-0000', lists: [], quizzes: [], codes: [], results: [], updated: Date.now() };
        route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      };
      // The first device: the box is at the top, ticked, and loading a file sends it
      page = await openPage(browser, base, 390, 844, { init: s => { localStorage.setItem('lifelist.share', s); localStorage.setItem('lifelist.syncList', 'on'); }, initArg: SHARE });
      await page.route('https://lyrebird.lifelist.workers.dev/**', lyrebird);
      await page.waitForSelector('#keep-box:not([hidden])', { timeout: 5000 }).catch(() => {});
      const boxShown = await page.isVisible('#keep-box') && await page.isChecked('#sync-list') && /Linked with your code/.test(await page.textContent('#sync-note'));
      await page.screenshot({ path: path.join(SHOTS, '390-list-on-devices.png') });
      const csv = fs.readFileSync(path.join(ROOT, 'data', 'sample-ebird.csv'));
      await page.setInputFiles('#file', { name: 'MyEBirdData.csv', mimeType: 'text/csv', buffer: csv });
      for (let n = 0; n < 50 && !kept; n++) await page.waitForTimeout(200);
      const sent = !!kept && !kept.data.includes('Dromaius') && kept.data.length < csv.length / 3 && /^\d{4}-\d{2}-\d{2}\|\d{8}$/.test(kept.mark);
      await page.context().close();
      // The second device: your code, no list yet; it's fetched and opened as the app opens
      page = await openPage(browser, base, 390, 844, { init: s => localStorage.setItem('lifelist.share', s), initArg: SHARE });
      await page.route('https://lyrebird.lifelist.workers.dev/**', lyrebird);
      await page.reload();
      let opened = false;
      for (let n = 0; n < 60 && !opened; n++) {
        await page.waitForTimeout(500);
        opened = await page.evaluate(() => document.body.classList.contains('loaded') && /from your other device/.test(document.body.textContent)).catch(() => false);
      }
      const seen = await page.evaluate(() => [document.body.classList.contains('loaded'), document.querySelector('#status').textContent].join(' / '));
      const followed = await page.evaluate(() => localStorage.getItem('lifelist.syncList') === 'on');
      await page.context().close();
      syncWhy = 'box shown, sent locked, opened, followed: ' + [boxShown, sent, opened, followed].join(', ') + (opened ? '' : ' (' + seen + ')');
      return boxShown && sent && opened && followed;
    })(), syncWhy);
  });

  part('Installing the app: once installed, and other devices', {}, async () => {
    // Once installed (opened from the home screen), there's nothing to offer
    page = await openPage(browser, base, 390, 844, { context: { userAgent: IPHONE, isMobile: true, hasTouch: true },
      init: () => Object.defineProperty(navigator, 'standalone', { get: () => true }) });
    check('once installed, the button is gone', !(await page.isVisible('#install-button')));
    await page.context().close();
    // Android and computers: the browser's own prompt, kept for the button (a stand-in here: headless Chrome never offers one)
    page = await openPage(browser, base, 412, 900);
    check('without an install offer from the browser, no button', !(await page.isVisible('#install-button')));
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = () => { window.__prompted = true; };
      e.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(e);
    });
    check('when the browser offers to install, the button appears', await page.isVisible('#install-button'));
    await page.click('#install-button');
    await page.waitForTimeout(300);
    check('the button opens the browser\'s install prompt, then goes', await page.evaluate(() => window.__prompted === true) && !(await page.isVisible('#install-button')));
    check('no errors while installing', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Phone: the title, doors and headings', {}, async () => {
    // ---- Block 1 of the redesign: the fixes ----
    // No first-visit tour (it was taken out), and its old setting is tidied away
    page = await openPage(browser, base, 375, 812, { init: () => { localStorage.setItem('lifelist.toured', '1'); } });
    await loadSample(page);
    await page.waitForTimeout(1200);
    check('no first-visit tour on Home, and its old setting is tidied out of the browser', await page.evaluate(() =>
      !document.querySelector('.tour-tip, .tour-on') && localStorage.getItem('lifelist.toured') === null));
    // The title goes Home, from any section
    check('the "Life List" title opens Home from any section', await (async () => {
      for (const id of ['world-plate', 'explore-plate', 'quiz-plate']) {
        await goTo(page, id);
        await page.evaluate(() => scrollTo(0, 0));
        await page.click('.masthead .title-link');
        await page.waitForTimeout(400);
        if (!(await page.evaluate(() => location.hash === '#home-plate' && document.querySelector('#home-plate').classList.contains('current')))) return false;
      }
      return true;
    })());
    // Your birds' door on Home lists its sections, each going straight there
    check('the Your birds door lists its sections as links, and one opens its section', await (async () => {
      const names = await page.$$eval('#home-doors [data-door="count-plate"] .home-sections [data-door-go]', bs => bs.map(b => b.dataset.doorGo));
      if (!(names.length >= 6 && names.includes('years-plate') && names.includes('day-plate'))) return false;
      await page.click('#home-doors [data-door="count-plate"] .home-sections [data-door-go="years-plate"]');
      await page.waitForTimeout(500);
      return page.evaluate(() => location.hash === '#years-plate');
    })());
    { const bad = await headingsClear(page); check('on a phone, opening a section leaves its heading in view below the buttons', !bad.length, bad.join(', ')); }
    // Nothing makes the page wider than a phone, so it never slides sideways under your thumb: on Home (with a long
    // "what's new" flag on Play & share, which once ran off the screen) and in every section
    check('on a phone, the page never slides sideways: Home (with a long news flag, which wraps inside its door) and every section', await (async () => {
      const wide = [];
      for (const id of ['home-plate', 'count-plate', 'world-plate', 'years-plate', 'lifers-plate', 'day-plate', 'explore-plate', 'plan-plate', 'friends-plate', 'quiz-plate']) {
        await page.evaluate(id => { location.hash = id; }, id); await page.waitForTimeout(600);
        const r = await page.evaluate(id => {
          let flag = true;
          if (id === 'home-plate') {
            const door = document.querySelector('[data-door="quiz-plate"]');
            const s = document.createElement('span'); s.className = 'home-news'; s.textContent = '3 friends with new birds · 2 new trips · 1 quiz waiting for you';
            door.querySelector('.home-door-go').after(s);
            const b = s.getBoundingClientRect(), d = door.getBoundingClientRect();
            flag = b.right <= d.right + 1 && b.height > 20;       // inside its door, on two lines
            s.remove();
          }
          scrollTo(200, scrollY);                                   // try to slide it sideways
          const slid = scrollX;
          return { ok: flag && document.documentElement.scrollWidth <= innerWidth && slid === 0, id: id + ' ' + document.documentElement.scrollWidth + '/' + innerWidth + (flag ? '' : ' (flag)') };
        }, id);
        if (!r.ok) wide.push(r.id);
      }
      return wide.length ? (console.log('  wide:', wide.join(', ')), false) : true;
    })());
    check('no errors in block 1\'s fixes on a phone', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Find birds: headings, a bird looked for, the map\'s key', {}, async () => {
    // Find birds on a computer: headings clear of the buttons; a bird searched for follows the place trail (after
    // London then World, a flamingo is looked for across the world, not in London); one bird in a card; the map's key
    {
      // A Greater Flamingo range already remembered in this browser (as the fact file keeps them), in Spain, Kenya and India
      const gh = (lat, lng, len) => { const B = '0123456789bcdefghjkmnpqrstuvwxyz', la = [-90, 90], lo = [-180, 180]; let h = '', even = true, bit = 0, ch = 0;
        while (h.length < len) { const r = even ? lo : la, v = even ? lng : lat, mid = (r[0] + r[1]) / 2; if (v >= mid) { ch = ch * 2 + 1; r[0] = mid; } else { ch *= 2; r[1] = mid; }
          even = !even; if (++bit === 5) { h += B[ch]; bit = 0; ch = 0; } } return h; };
      const cells = [[37.6, -4.0], [38.9, -3.5], [-0.4, 36.1], [-1.0, 37.0], [23.0, 75.0], [22.0, 79.0]].map(([la, lo]) => [gh(la, lo, 3), 'both', 20]);
      page = await openPage(browser, base, 1440, 900, { init: c => { localStorage.setItem('lifelist.rangeMaps.v1', JSON.stringify({ 'Phoenicopterus roseus': { t: Date.now(), key: 2480519, ebird: true, as: '', cells: c } })); }, initArg: cells });
    }
    const recentAsks = [];
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
      const ask = JSON.parse(route.request().postData() || '{}');
      if (ask.action === 'recent') recentAsks.push(ask);
      if (ask.action === 'recent' && ask.species) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, days: 30, places: [{ loc: 'Laguna de Fuente de Piedra', date: '2026-12-10', lat: 37.11, lng: -4.75 }] }) });
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(ask.action === 'recent' ? { ok: true, days: 30, species: [] } : { ok: true }) });
    });
    await loadSample(page);
    { const bad = await headingsClear(page); check('on a computer, opening a section leaves its heading in view below the buttons', !bad.length, bad.join(', ')); }
    await goTo(page, 'explore-plate');
    await page.waitForTimeout(800);
    const searchBird = async () => {
      await page.fill('#explore-search', 'Greater Flamingo');
      await page.waitForSelector('#explore-suggest [data-n]', { timeout: 5000 });
      const n = await page.$$eval('#explore-suggest [data-n]', lis => { const li = lis.find(l => /Phoenicopterus roseus/.test(l.textContent)); return li ? li.dataset.n : null; });
      await page.dispatchEvent('#explore-suggest [data-n="' + n + '"]', 'mousedown');
    };
    check('after a place, then World, a bird searched for is looked for across the world: where it lives, the countries it\'s recorded in, its range on the map', await (async () => {
      await page.selectOption('#explore-country', 'GB');
      await page.waitForFunction(() => /United Kingdom/.test(document.querySelector('#explore-trail').textContent), null, { timeout: 10000 });
      await page.waitForTimeout(1200);
      await page.click('#explore-trail [data-xgo="world"]');
      await page.waitForTimeout(500);
      recentAsks.length = 0;
      await searchBird();
      await page.waitForSelector('#explore-result .explore-countries', { timeout: 15000 });
      await page.waitForTimeout(500);
      return page.evaluate(asked => {
        const chips = [...document.querySelectorAll('#explore-result .explore-countries [data-bird-in]')].map(b => b.dataset.birdIn);
        return !asked.length && /across the world/.test(document.querySelector('#explore-result').textContent) && /^World/.test(document.querySelector('#explore-trail').textContent.trim()) &&
          ['ES', 'KE', 'IN'].every(cc => chips.includes(cc)) && document.querySelectorAll('#explore-map path.x-range').length === 1 && document.querySelectorAll('#explore-map path.x-range-edge').length === 1;
      }, recentAsks.slice());
    })());
    check('a country there shows its recent sightings, the bird drawn in the same card as a family of birds (bordered, rounded, filled)', await (async () => {
      await page.click('#explore-result .explore-countries [data-bird-in="ES"]');
      await page.waitForSelector('#explore-result .explore-one ol li', { timeout: 10000 });
      return page.evaluate(asked => {
        const one = document.querySelector('#explore-result .explore-one'), s = getComputedStyle(one);
        return asked.some(a => a.region === 'ES' && a.species) && one.classList.contains('explore-family') && parseFloat(s.borderTopWidth) >= 1 && parseFloat(s.borderTopLeftRadius) >= 6 &&
          s.backgroundColor !== 'rgba(0, 0, 0, 0)' && /Spain/.test(document.querySelector('#explore-trail').textContent);
      }, recentAsks.slice());
    })());
    check('the Find birds map has a key: pins are places with sightings, a numbered circle is several places close together', await page.evaluate(() => {
      const k = document.querySelector('.map-key'), r = k && k.getBoundingClientRect(), m = document.querySelector('#explore-map').getBoundingClientRect();
      return !!k && r.height > 0 && r.top >= m.bottom - 1 && /sightings/.test(k.textContent) && /zoom in/.test(k.textContent);
    }));
    await page.screenshot({ path: path.join(SHOTS, '1440-explore-bird.png') });
    check('no errors in Find birds\' fixes', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Find birds: by family or place, and London', {}, async () => {
    // ---- Block 3: Find birds, wider, its search in view, by family or by place, and London's boroughs ----
    page = await openPage(browser, base, 1440, 900);
    // London's new birds: two at Camden Town (in the middle of Camden), one at Rainham Marshes (in Havering)
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
      const ask = JSON.parse(route.request().postData() || '{}');
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(ask.action === 'recent' && !ask.species ? { ok: true, days: 30, species: [
        { code: 'hoopoe', loc: 'Camden Town', date: '2026-12-10', lat: 51.5390, lng: -0.1426, hotspot: 'L1' },
        { code: 'eubeat1', loc: 'Camden Town', date: '2026-12-11', lat: 51.5390, lng: -0.1426, hotspot: 'L1' },
        { code: 'ostric2', loc: 'Rainham Marshes', date: '2026-12-12', lat: 51.5100, lng: 0.2050, hotspot: 'L2' }] } : { ok: true, days: 30, species: [] }) });
    });
    await loadSample(page);
    await goTo(page, 'explore-plate');
    await page.waitForTimeout(800);
    await page.selectOption('#explore-country', 'GB'); await page.waitForTimeout(1200);
    await page.selectOption('#explore-state', 'GB-ENG'); await page.waitForTimeout(1200);
    await page.selectOption('#explore-county', 'GB-ENG-LND');
    await page.waitForSelector('#explore-result .explore-nearsort', { timeout: 15000 });
    await page.waitForTimeout(1500);
    const listed = () => page.evaluate(() => [...document.querySelectorAll('#explore-result .explore-byfamily li[data-sci]')].filter(li => li.offsetParent).length);
    check('on a computer Find birds is up to 1280 px wide, the map over 700 px beside the list', await page.evaluate(() =>
      Math.round(document.querySelector('main').getBoundingClientRect().width) === 1280 && document.querySelector('#explore-map').getBoundingClientRect().width >= 700 &&
      document.querySelector('#explore-result').getBoundingClientRect().left > document.querySelector('#explore-map').getBoundingClientRect().right));
    check('the search and New for you / Rarities stay in view as the page scrolls (the page scrolls, not a box in it)', await page.evaluate(async () => {
      const bar = document.querySelector('.explore-bar'), top = bar.getBoundingClientRect().top + scrollY;
      scrollTo({ top: top + 400, behavior: 'instant' }); await new Promise(r => setTimeout(r, 500));
      const r = bar.getBoundingClientRect(), list = document.querySelector('#explore-result');
      const ok = r.top >= 0 && r.top < 200 && bar.classList.contains('stuck') && getComputedStyle(list).overflowY !== 'auto' && getComputedStyle(list).overflowY !== 'scroll';
      scrollTo({ top: 0, behavior: 'instant' }); return ok;
    }));
    check('the list by place: each place with its birds, busiest first', await (async () => {
      await page.click('#explore-result [data-nearsort="place"]');
      const heads = await page.$$eval('#explore-result .explore-byplace h3', hs => hs.filter(h => h.offsetParent).map(h => h.textContent));
      await page.click('#explore-result [data-nearsort="family"]');
      return heads.length === 2 && /Camden Town\s*2 birds/.test(heads[0]) && /Rainham Marshes\s*1 bird/.test(heads[1]) && (await listed()) === 3;
    })());
    let subLook = {};
    check('London\'s boroughs: each named as you hover (the list doesn\'t change); a click shows only its birds, with a chip; Escape shows them all', await (async () => {
      const paths = await page.locator('#explore-map .leaflet-xsubs-pane path').count();
      // Camden Town's pin in the middle of the screen first (the sticky-bar check above scrolled the page, and the map
      // is taller than this window)
      await page.evaluate(() => { const m = [...document.querySelectorAll('#explore-map .leaflet-marker-icon')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0];
        if (m) m.scrollIntoView({ block: 'center', behavior: 'instant' }); });
      await page.waitForTimeout(600);
      const camden = await page.evaluate(() => {
        // The borough under Camden Town's pin (the one with two birds: the western of the two)
        const pin = [...document.querySelectorAll('#explore-map .leaflet-marker-icon')].map(m => m.getBoundingClientRect()).sort((a, b) => a.left - b.left)[0];
        document.querySelector('#explore-map .leaflet-xpins-pane').style.visibility = 'hidden';   // the pins out of the way: this is about the boroughs under them
        return pin ? { x: pin.left + pin.width / 2, y: pin.bottom - 1 } : null;                  // where the pin's tip was
      });
      if (!camden) return false;
      await page.mouse.move(camden.x, camden.y);
      await page.waitForTimeout(400);
      const tip = await page.evaluate(({ x, y }) => (document.querySelector('#explore-map .leaflet-tooltip') || {}).textContent ||
        ('nothing at ' + Math.round(x) + ',' + Math.round(y) + ' of ' + innerWidth + 'x' + innerHeight + '; under it: ' + ((document.elementFromPoint(x, y) || {}).className || '').toString().slice(0, 60)), camden);
      const before = await listed();
      await page.mouse.click(camden.x, camden.y);
      await page.waitForTimeout(400);
      const chip = await page.evaluate(() => !document.querySelector('#explore-sub').hidden && document.querySelector('#explore-sub').textContent);
      const after = await listed();
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      const cleared = await page.evaluate(() => document.querySelector('#explore-sub').hidden);
      await page.evaluate(() => { document.querySelector('#explore-map .leaflet-xpins-pane').style.visibility = ''; });
      const end = await listed();
      subLook = { paths, tip, before, chip, after, cleared, end };
      return paths === 33 && /Camden/.test(tip) && before === 3 && /Showing: Camden · 2 birds/.test(chip || '') && after === 2 && cleared && end === 3;
    })(), JSON.stringify(subLook));
    await page.screenshot({ path: path.join(SHOTS, '1440-explore-london.png') });
    await a11y(page, 'Find birds in London');
    check('no errors in Find birds\' block 3', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Year story', {}, async () => {
    // ---- Block 4: the year story plays by itself, slides between cards, and shares in the way that suits the device ----
    // Opens the story from Through the years, with each card lasting a second (not 6) so the checks don't wait long
    const openYearStory = async pg => {
      await goTo(pg, 'years-plate');
      await pg.click('#years-tab-year');
      await pg.evaluate(() => document.querySelector('#year-story').style.setProperty('--ys-time', '1s'));
      await pg.click('#year-in-birds [data-yib-story]');
      await pg.waitForSelector('#year-story[open] .ys-stage', { timeout: 5000 });
    };
    const ys = pg => pg.evaluate(() => {
      const box = document.querySelector('#year-story'), bar = box.querySelector('.ys-bars span.now i'), st = getComputedStyle(box.querySelector('.ys-stage'));
      return { card: box.querySelector('.ys-count').textContent, bar: bar ? Math.round(bar.getBoundingClientRect().width * 10) / 10 : -1,
        paused: box.classList.contains('ys-paused'), pressed: box.querySelector('.ys-pause').getAttribute('aria-pressed'),
        slide: st.animationName, slideTime: st.animationDuration, hint: (box.querySelector('.ys-hint') || {}).textContent || '',
        buttons: [...box.querySelectorAll('.ys-actions-bar > button')].filter(b => b.offsetWidth > 0).map(b => b.textContent.trim()) };   // (not the Share menu's)
    });
    page = await openPage(browser, base, 1440, 900);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    await loadSample(page);
    await openYearStory(page);
    let ysLook = {};
    check('the year story plays by itself: each card\'s bar fills, then the next card comes in from the right (in 200 ms); going back, from the left', await (async () => {
      const a = await ys(page);
      await page.waitForTimeout(400);
      const b = await ys(page);
      await page.waitForFunction(() => /^Card 2 /.test(document.querySelector('#year-story .ys-count').textContent), null, { timeout: 3000 }).catch(() => {});
      const c = await ys(page);
      await page.click('#year-story [data-ys="back"]');
      const d = await ys(page);
      ysLook = { a, b, c, d };
      return /^Card 1 /.test(a.card) && b.bar > a.bar && !a.paused && /^Card 2 /.test(c.card) && c.slide === 'ys-from-right' && c.slideTime === '0.2s' &&
        /^Card 1 /.test(d.card) && d.slide === 'ys-from-left' && /hold to pause/.test(a.hint);
    })(), JSON.stringify(ysLook));
    check('holding a card pauses it (letting go isn\'t a tap), and so does the pause button, which says which it will do', await (async () => {
      const box = await page.locator('#year-story .ys-stage').boundingBox();
      await page.mouse.move(box.x + box.width * 0.8, box.y + 120);
      await page.mouse.down();
      await page.waitForTimeout(400);
      const h1 = await ys(page);
      await page.waitForTimeout(800);
      const h2 = await ys(page);
      await page.mouse.up();
      await page.waitForTimeout(100);
      const up = await ys(page);
      await page.click('#year-story .ys-pause');
      const p1 = await ys(page);
      await page.waitForTimeout(1500);
      const p2 = await ys(page);
      const label = await page.getAttribute('#year-story .ys-pause', 'aria-label');
      await page.click('#year-story .ys-pause');
      const p3 = await ys(page);
      ysLook = { h1, h2, up, p1, p2, label, p3 };
      return h1.paused && h1.bar === h2.bar && h1.card === h2.card && up.card === h1.card && !up.paused &&
        p1.pressed === 'true' && p1.paused && p2.card === p1.card && label === 'Play the story' && !p3.paused && p3.pressed === 'false';
    })(), JSON.stringify(ysLook));
    check('on a computer: Share opens a menu with WhatsApp, Facebook, X and Bluesky (a few words and a link), and Save image and Copy image', await (async () => {
      await page.click('#year-story .ys-pause');                  // (paused, so the card stays the same meanwhile)
      const look = await ys(page);
      await page.click('#year-story [data-ys="share"]');
      const menu = await page.evaluate(() => { const m = document.querySelector('#year-story .ys-share-menu');
        return { shown: !m.hidden, expanded: document.querySelector('#year-story [data-ys="share"]').getAttribute('aria-expanded'),
          posts: [...m.querySelectorAll('a.ys-post')].map(a => a.textContent + ' ' + new URL(a.href).host + ' ' + a.target),
          text: new URL(m.querySelector('a.ys-post').href).searchParams.get('text') }; });
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('#year-story [data-ys="save"]')]);
      const saved = dl.suggestedFilename();
      if (await page.evaluate(() => document.querySelector('#year-story .ys-share-menu').hidden)) await page.click('#year-story [data-ys="share"]');
      await page.click('#year-story [data-ys="copy"]');
      const copied = await page.waitForFunction(() => /Copied/.test(document.querySelector('#year-story [data-ys="copy"]').textContent), null, { timeout: 10000 }).then(() => 1, () => 0);
      const types = await page.evaluate(async () => { try { return (await navigator.clipboard.read()).flatMap(i => i.types); } catch (e) { return ['error: ' + e.message]; } });
      // Escape closes the menu, not the story
      await page.keyboard.press('Escape');
      const after = await page.evaluate(() => ({ menu: !document.querySelector('#year-story .ys-share-menu').hidden, open: document.querySelector('#year-story').open }));
      ysLook = { buttons: look.buttons, menu, saved, copied, types, after };
      return look.buttons.join('|') === 'Share' && menu.shown && menu.expanded === 'true' &&
        menu.posts.join('|') === 'WhatsApp wa.me _blank|Facebook www.facebook.com _blank|X x.com _blank|Bluesky bsky.app _blank' &&
        /^My \d{4} in birds: [\d,]+ species/.test(menu.text) && /github\.io\/World-Bird-List\/$/.test(menu.text) &&
        /^life-list-\d{4}-open\.png$/.test(saved) && copied && types.includes('image/png') && !after.menu && after.open;
    })(), JSON.stringify(ysLook));
    await a11y(page, 'the year story');
    check('no errors in the year story on a computer', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
    // A phone that can share files: Share, which opens the phone's own menu (here a stand-in records what it was given)
    page = await openPage(browser, base, 390, 844, { context: { isMobile: true, hasTouch: true },
      init: () => { navigator.canShare = () => true; navigator.share = async d => { window.__shared = d.files.map(f => f.name + ' ' + f.type + ' ' + f.size); }; } });
    await loadSample(page);
    await openYearStory(page);
    check('on a phone: Share, which hands the card\'s picture to the phone\'s own share menu (Instagram, WhatsApp…)', await (async () => {
      await page.click('#year-story .ys-pause');
      const look = await ys(page);
      await page.click('#year-story [data-ys="share"]');
      const shared = await page.waitForFunction(() => window.__shared, null, { timeout: 10000 }).then(h => h.jsonValue(), () => null);
      ysLook = { buttons: look.buttons, shared };
      return look.buttons.join('|') === 'Share' && !!shared && /^life-list-\d{4}-open\.png image\/png [1-9]\d+$/.test(shared[0]);
    })(), JSON.stringify(ysLook));
    await page.context().close();
    // Asked for less motion: it waits for you (paused from the start, with a Play button), and cards fade rather than slide
    page = await openPage(browser, base, 390, 844, { context: { reducedMotion: 'reduce' } });
    await loadSample(page);
    await openYearStory(page);
    check('with less motion asked for, the story doesn\'t play by itself (it can be played), and cards fade in rather than slide', await (async () => {
      const a = await ys(page);
      await page.waitForTimeout(1600);
      const b = await ys(page);
      await page.click('#year-story [data-ys="next"]');
      const c = await ys(page);
      ysLook = { a, b, c };
      return a.pressed === 'true' && a.paused && /^Card 1 /.test(b.card) && !/hold/.test(a.hint) && /^Card 2 /.test(c.card) && c.slide === 'ys-fade';
    })(), JSON.stringify(ysLook));
    check('no errors in the year story with less motion', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Plan a trip', {}, async () => {
    // ---- Block 5: Plan a trip from anywhere (a typed place, a postcode, coordinates, a spot on a map), and by public transport ----
    page = await openPage(browser, base, 390, 844, { context: { isMobile: true, hasTouch: true } });
    const planAsked = [], lookups = [];
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
      const ask = JSON.parse(route.request().postData() || '{}');
      planAsked.push(ask);
      if (ask.action === 'recent' && ask.near) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, days: 30, species: [
        { code: 'hoopoe', loc: 'A marsh', date: '2026-12-10', lat: 51.527, lng: 0.21 }, { code: 'eubeat1', loc: 'A park', date: '2026-12-11', lat: 51.56, lng: 0.25 }] }) });
      if (ask.action === 'plan') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'plan',
        stops: [{ id: 'P1', minutes: 60, why: 'Common Hoopoe on the marsh.' }], summary: 'A morning at the marsh.' }) });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, species: [] }) });
    });
    // The place searches, as Photon (OpenStreetMap) and postcodes.io answer
    await page.route('https://photon.komoot.io/**', route => { lookups.push(route.request().url()); route.fulfill({ contentType: 'application/json', body: JSON.stringify({ features: [
      { geometry: { coordinates: [0.2106, 51.5094] }, properties: { name: 'Rainham Marshes', city: 'Purfleet-on-Thames', state: 'England', country: 'United Kingdom' } },
      { geometry: { coordinates: [0.19, 51.52] }, properties: { name: 'Rainham', county: 'Havering', state: 'England', country: 'United Kingdom' } }] }) }); });
    await page.route('https://api.postcodes.io/**', route => { lookups.push(route.request().url()); route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 200,
      result: { postcode: 'RM13 9AA', admin_district: 'Havering', latitude: 51.5146, longitude: 0.1884 } }) }); });
    await loadSample(page);
    await goTo(page, 'plan-plate');
    const typeWhere = async text => { await page.fill('#plan-where', text); await page.waitForTimeout(700); return page.$$eval('#plan-where-list li', ls => ls.map(l => l.textContent)); };
    const startNote = () => page.textContent('#plan-start-note');
    let planLook = {};
    check('Plan a trip starts from a typed place: matches from Photon as you type, the first taken with Enter', await (async () => {
      const list = await typeWhere('Rainham');
      await page.press('#plan-where', 'Enter');
      const note = await startNote();
      planLook = { list, note, sent: lookups.slice(-1)[0] };
      return list[0] === 'Rainham Marshes, Purfleet-on-Thames, United Kingdom' && list.length === 2 && /Starting from Rainham Marshes/.test(note) && /q=Rainham/.test(lookups.slice(-1)[0] || '');
    })(), JSON.stringify(planLook));
    check('a UK postcode is found by postcodes.io; coordinates are read here, with nothing sent', await (async () => {
      const pc = await typeWhere('rm13 9aa');
      const before = lookups.length;
      const xy = await typeWhere('51.539, -0.1426');
      planLook = { pc, xy, sentForCoords: lookups.length - before };
      return pc[0] === 'RM13 9AA, Havering' && /postcodes\/RM13%209AA/.test(lookups[before - 1]) && xy[0] === '51.54, -0.14' && lookups.length === before;
    })(), JSON.stringify(planLook));
    check('or a spot tapped on a map, which opens on the country of your latest day out', await (async () => {
      await page.fill('#plan-where', '');
      await page.click('#plan-pick');
      await page.waitForSelector('#plan-start-map .leaflet-tile-loaded', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1000);
      const box = await page.locator('#plan-start-map').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(400);
      const note = await startNote(), pins = await page.locator('#plan-start-map .you-here').count();
      planLook = { note, pins, expanded: await page.getAttribute('#plan-pick', 'aria-expanded') };
      return /Starting from the spot you picked \(5\d\.\d+, -?\d/.test(note) && pins === 1 && planLook.expanded === 'true';
    })(), JSON.stringify(planLook));
    check('by public transport: within 15 km of the start (to about a kilometre), the AI told so, and directions by bus or train', await (async () => {
      await page.fill('#plan-where', 'Rainham');
      await page.waitForTimeout(700);
      await page.press('#plan-where', 'Enter');
      await page.check('input[name="plan-travel"][value="transit"]');
      await page.click('#plan-form button[type="submit"]');
      await page.waitForSelector('#plan-result .plan-stops li', { timeout: 15000 });
      const near = planAsked.filter(a => a.action === 'recent' && a.near).slice(-1)[0], plan = planAsked.filter(a => a.action === 'plan').slice(-1)[0];
      const text = await page.textContent('#plan-result'), dir = await page.getAttribute('#plan-result .plan-stops a', 'href');
      planLook = { near: near && near.near, travel: plan && plan.trip.travel, dir, text: text.slice(0, 160) };
      return near && near.near.lat === 51.51 && near.near.lng === 0.21 && near.near.km === 15 && plan.trip.travel === 'transit' &&
        /travelmode=transit/.test(dir) && /by bus or train/.test(text) && !JSON.stringify(plan).includes('51.51');
    })(), JSON.stringify(planLook));
    await page.screenshot({ path: path.join(SHOTS, '390-plan-transit.png'), fullPage: false });
    await a11y(page, 'Plan a trip');
    check('no errors in Plan a trip\'s block 5', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Home\'s figures', {}, async () => {
    // ---- Home's figures: on a computer, four between the count and the sticker; none on a phone ----
    page = await openPage(browser, base, 1440, 900);
    await loadSample(page);
    await goTo(page, 'home-plate');
    const figs = await page.evaluate(() => [...document.querySelectorAll('.home-stat')].map(b => ({ text: b.innerText.replace(/\n/g, ' | '), go: b.dataset.doorGo, shown: b.offsetWidth > 0 })));
    check('on a computer, Your birds shows four figures, each a way to its section', figs.length === 4 && figs.every(f => f.shown) &&
      /^5\.9% \| of the world's birds/.test(figs[0].text) && /^44% \| of bird families \| 109 of 249/.test(figs[1].text) && /^15 \| threatened/.test(figs[2].text) &&
      figs.map(f => f.go).join() === 'count-plate,count-plate,status-plate,lifers-plate', JSON.stringify(figs));
    await page.click('.home-stat[data-door-go="status-plate"]');
    check('tapping "threatened" opens Conservation', await page.waitForFunction(() => location.hash === '#status-plate', null, { timeout: 5000 }).then(() => true, () => false));
    await goTo(page, 'home-plate');
    await page.screenshot({ path: path.join(SHOTS, '1440-home-figures.png') });
    await a11y(page, 'Home with its figures');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    check('on a phone, Home has no figures (it stays short)', await page.evaluate(() => [...document.querySelectorAll('.home-stat')].every(b => b.offsetWidth === 0)));
    check('no errors on Home with its figures', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Fact file: how to recognise a bird', {}, async () => {
    // ---- Block 7: a fact file's "How to recognise it", from the Description part of the bird's Wikipedia article ----
    page = await openPage(browser, base, 390, 844, { context: { isMobile: true, hasTouch: true } });
    const wikiAsked = [];
    // A pretend Wikipedia: the eider's article has a Description part; the emu's (for this check) has none
    await page.route('https://en.wikipedia.org/**', route => {
      const url = route.request().url();
      wikiAsked.push(url);
      const eider = /Somateria|Common_eider|Common%20eider|Common eider/i.test(decodeURIComponent(url));
      if (/rest_v1\/page\/summary/.test(url)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ type: 'standard',
        title: eider ? 'Common eider' : 'Emu', extract: eider ? 'The common eider is a large sea-duck.' : 'The emu is a large flightless bird.',
        content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/' + (eider ? 'Common_eider' : 'Emu') } } }) });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ query: { pages: [{ title: eider ? 'Common eider' : 'Emu', extract: eider
        ? 'The common eider is a large sea-duck.\n== Description ==\nThe common eider measures 50 to 71 cm (19+1⁄2 to 28 in) and weighs 0.81 to 3.04 kg.\nIt is distinguished by its bulky shape and large, wedge-shaped bill. The male is distinct, with its black and white plumage and green nape.\n== Ecology ==\nIt eats mussels.'
        : 'The emu is a large flightless bird.\n== Behaviour ==\nIt walks a long way every day across the plains and the scrub, looking for food.' }] } }) });
    });
    await loadSample(page);
    const openFact = async name => {
      await goTo(page, 'home-plate');
      await page.fill('#bird-find-input', name);
      await page.press('#bird-find-input', 'Enter');                  // (the first match: as the search at the top opens it)
      await page.waitForSelector('#factfile[open] .ff-about', { timeout: 20000 });
      await page.fill('#bird-find-input', '');
      await page.waitForTimeout(1500);
    };
    let ffLook = {};
    check('a fact file shows How to recognise it: Wikipedia\'s Description part, shortened (no sizes: the fact file has them), credited and linked to that part', await (async () => {
      await openFact('Common Eider');
      await page.waitForSelector('#factfile .ff-recognise', { timeout: 10000 }).catch(() => {});
      ffLook = await page.evaluate(() => { const s = document.querySelector('#factfile .ff-recognise');
        return s ? { text: s.querySelector('p').textContent, link: s.querySelector('.ff-credit a').href, credit: s.querySelector('.ff-credit').textContent,
          after: (s.previousElementSibling || {}).className } : null; });
      await page.click('#factfile .ff-close');
      return !!ffLook && /^It is distinguished by its bulky shape/.test(ffLook.text) && !/71 cm/.test(ffLook.text) &&
        ffLook.link === 'https://en.wikipedia.org/wiki/Common_eider#Description' && /CC BY-SA 4\.0/.test(ffLook.credit) && /ff-about/.test(ffLook.after) &&
        wikiAsked.some(u => /action=query/.test(u) && /titles=Common%20eider/.test(u));
    })(), JSON.stringify(ffLook));
    check('a bird whose article has no Description or Identification part has no such section', await (async () => {
      await openFact('Emu');
      await page.waitForTimeout(1500);
      const none = await page.evaluate(() => !document.querySelector('#factfile .ff-recognise') && !!document.querySelector('#factfile .ff-about'));
      await page.screenshot({ path: path.join(SHOTS, '390-factfile-emu.png') });
      await page.click('#factfile .ff-close');
      return none;
    })());
    await openFact('Common Eider');
    await page.waitForSelector('#factfile .ff-recognise', { timeout: 10000 }).catch(() => {});
    await page.evaluate(() => document.querySelector('#factfile .ff-recognise').scrollIntoView({ block: 'start' }));
    await page.screenshot({ path: path.join(SHOTS, '390-factfile-recognise.png') });
    await a11y(page, 'a fact file with How to recognise it');
    check('no errors in block 7\'s fact files', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('Friends, once set up', {}, async () => {
    // Friends once set up (a shared list and a friend): your code and Add a friend fold to one line, so the four boxes come first
    page = await openPage(browser, base, 375, 812, { init: () => {
      localStorage.setItem('lifelist.share', JSON.stringify({ code: 'ROBIN-TEST-0001', editKey: '0'.repeat(32), name: 'Me', species: 1, updated: Date.now() }));
      localStorage.setItem('lifelist.friends', JSON.stringify([{ code: 'SWIFT-K7Q4-M2XD', name: 'A test friend', seen: 0 }]));
    } });
    await loadSample(page);
    await goTo(page, 'friends-plate');
    await page.waitForTimeout(600);
    check('on a phone, once you\'ve shared and have a friend, your code and Add a friend fold to one line above the three boxes', await (async () => {
      const folded = await page.evaluate(() => {
        const setup = document.querySelector('#friends-setup'), sum = setup.querySelector('summary').getBoundingClientRect(), boxes = document.querySelector('#friend-boxes').getBoundingClientRect();
        return !setup.open && /ROBIN-TEST-0001/.test(setup.querySelector('summary').textContent) && /1 friend/.test(setup.querySelector('summary').textContent) &&
          sum.height < 90 && boxes.top - sum.bottom < 60 && boxes.top < innerHeight;
      });
      await page.click('#friends-setup summary');
      const opens = await page.evaluate(() => document.querySelector('#friends-setup').open && !!document.querySelector('#friend-code').offsetParent);
      await page.screenshot({ path: path.join(SHOTS, '375-friends-set-up.png') });
      return folded && opens;
    })());
    await page.context().close();
  });

  part('The Hide, opened from the app', {}, async () => {
    page = await openPage(browser, base, 375, 812, {});
    await loadSample(page);
    await goTo(page, 'quiz-plate');
    const steps = await page.evaluate(() => history.length), at = () => page.evaluate(() => ({ open: document.querySelector('#hide-dialog').open, frame: !!document.querySelector('#hide-dialog iframe'), hash: location.hash, y: Math.round(scrollY) }));
    await page.locator('#hide-link').scrollIntoViewIfNeeded();
    const play = async () => { await page.click('#hide-link'); await page.frameLocator('#hide-dialog iframe').locator('#open').waitFor({ timeout: 20000 }); };
    await play();
    // A first visit: How to play comes up before anything else, and Got it puts it away
    const howTo = page.frameLocator('#hide-dialog iframe').locator('#card[open] [data-ok]');
    await howTo.waitFor({ timeout: 5000 });
    const rules = await page.frameLocator('#hide-dialog iframe').locator('#card').textContent();
    await howTo.click();
    // (on a busy computer the page can still be settling its scroll: wait until it has stopped)
    const still = () => page.waitForFunction(() => new Promise(k => { const y = scrollY; setTimeout(() => k(scrollY === y), 250); }), null, { timeout: 5000 });
    await still();
    const before = await at();                                 // (once open: clicking may scroll the link into view first)
    const fills = await page.evaluate(() => { const r = document.querySelector('#hide-dialog iframe').getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight; });
    await a11y(page, 'The Hide, over the app');
    await page.screenshot({ path: path.join(SHOTS, '375-hide-in-app.png') });
    await page.frameLocator('#hide-dialog iframe').locator('.hide-home').click();
    await page.waitForFunction(() => !document.querySelector('#hide-dialog').open, null, { timeout: 5000 });
    await still();
    const crossed = await at();
    await play();
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector('#hide-dialog').open, null, { timeout: 5000 });
    await still();
    const backed = await at(), same = a => !a.frame && a.hash === before.hash && Math.abs(a.y - before.y) < 12;
    check('The Hide: a first visit starts with How to play, with fifteen birds and what each medal frame means, and no points', /binoculars/.test(rules) && /Fifteen birds/.test(rules) && /Gold: first try/.test(rules) && /Wood: any more/.test(rules) && !/points/i.test(rules), rules.slice(0, 120));
    check('The Hide opens over the app, filling the screen; its cross and the Back button both return to the same place', fills && same(crossed) && same(backed) && await page.evaluate(() => history.length) <= steps + 1, JSON.stringify({ fills, before, crossed, backed, steps, now: await page.evaluate(() => history.length) }));
    a11yCheck('in The Hide, over the app');
    check('The Hide over the app: no errors', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide, at dawn and by day', {}, async () => {
    // A dawn watch starts in moonlight (the hide dim, stars in the dial) and is told it ends at sunrise; by day nothing is dimmed
    const watch = async (time, at) => {
      page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=forest&time=' + time + '&at=' + at, ready: () => !!document.querySelector('#open') });
      const said = await page.textContent('#say');
      await page.click('#open');
      await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
      return { said, dim: await page.evaluate(() => document.querySelector('#shutter').style.filter || 'none') };
    };
    const dawn = await watch('dawn', 5), noon = await watch('day', 150), sunup = await watch('dawn', 296);
    const bright = w => (w.dim === 'none' ? 1 : +(/brightness\(([\d.]+)\)/.exec(w.dim) || [0, 0])[1]);
    check('The Hide: a dawn watch starts dim, in moonlight, and ends in plain daylight; by day the hide is never dimmed; each says how long there is in its own words', /until the sun is up/.test(dawn.said) && bright(dawn) < 0.9 && bright(sunup) > 0.97 && noon.dim === 'none' && /while the sun is high/.test(noon.said), JSON.stringify({ dawn, noon, sunup }));
  });
  part('The Hide, its wall clock', {}, async () => {
    // On a phone: a clock between the poster and the note, a timer for the watch: its face mostly the colour of the time left with four
    // minutes to go, nearly none of it with half a minute, and its rim red then
    const read = async at => {
      page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=wetland&at=' + at, ready: () => !!document.querySelector('#open') });
      await page.click('#open');
      await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
      const a = await page.evaluate(() => hideNow().wallClock);
      await page.waitForTimeout(1300);
      return [a, await page.evaluate(() => hideNow().wallClock)];
    };
    const [early] = await read(60), [late] = await read(274), red = c => !!c && c.rim[0] > c.rim[1] + 60;
    check('The Hide: a clock hangs on the wall, a timer for the watch: with four minutes left most of its face is the time left and its rim is wood; in the last half minute only a sliver is left and its rim is red', !!early && early.r >= 7 && !red(early) && early.left > 0.7 && early.left < 0.9 && red(late) && late.left < 0.15, JSON.stringify({ early, late }));
  });
  part('The Hide, in the forest', {}, async () => {
    // The second habitat, on a phone: its own words, its birds about, the binoculars up at one, and nothing broken
    page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=forest&at=40', ready: () => !!document.querySelector('#open') });
    const said = await page.textContent('#say');
    await page.click('#open');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
    await page.click('[data-prop=glasses]');
    await page.waitForSelector('#back:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(1500);
    const about = await page.evaluate(() => hideNow().birds.filter(b => b.part > 0.4).length);
    await page.screenshot({ path: path.join(SHOTS, '375-hide-forest.png') });
    // The ? opens How to play at any time, and the sun waits while it's read
    const t0 = await page.evaluate(() => hideNow().clock);
    await page.click('#help');
    await page.waitForSelector('#card[open] [data-ok]', { timeout: 5000 });
    await page.waitForTimeout(1500);
    const t1 = await page.evaluate(() => hideNow().clock);
    await page.click('#card [data-ok]');
    await page.waitForFunction(() => !document.querySelector('#card').open, null, { timeout: 5000 });
    check('The Hide: the ? opens How to play, and the clock waits while it is open', t1 - t0 < 0.3, JSON.stringify({ t0, t1 }));
    // Zoomed in, a tap on an empty bit of sky keeps the binoculars up; two quick taps put them down
    await page.click('#zoom');
    await page.waitForTimeout(400);
    const box = await page.locator('#scene').boundingBox(), sky = [box.x + box.width * 0.8, box.y + 16];
    await page.mouse.click(...sky);
    await page.waitForTimeout(500);
    const once = await page.evaluate(() => hideNow().glasses);
    await page.mouse.click(...sky); await page.waitForTimeout(120); await page.mouse.click(...sky);
    await page.waitForTimeout(400);
    const twice = await page.evaluate(() => ({ glasses: hideNow().glasses, label: document.querySelector('#zoom').textContent.trim() }));
    check('The Hide: zoomed in, one tap keeps the binoculars up and a double tap puts them down', once === true && !twice.glasses && twice.label === 'Zoom in', JSON.stringify({ once, twice }));
    check('The Hide in the forest: it says so, and birds are about as you look out', /this forest/.test(said) && about >= 1, JSON.stringify({ said, about }));
    await a11y(page, 'The Hide, in the forest');
    check('The Hide in the forest: no errors, and nothing scrolls sideways', page.errors.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide, in the jungle', {}, async () => {
    // The third habitat, on a phone: its own words, birds about as you look out, a parrot drawn perched wherever it is, nothing broken
    page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=jungle&at=60', ready: () => !!document.querySelector('#open') });
    const said = await page.textContent('#say');
    await page.click('#open');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
    await page.click('[data-prop=glasses]');
    await page.waitForSelector('#back:not([hidden])', { timeout: 5000 });
    // (some bird shows itself within ten seconds: which moment that is depends on the day)
    const about = await page.waitForFunction(() => hideNow().birds.filter(b => b.part > 0.4).length, null, { timeout: 10000 }).then(h => h.jsonValue(), () => 0);
    await page.screenshot({ path: path.join(SHOTS, '375-hide-jungle.png') });
    check('The Hide in the jungle: it says so, and birds are about as you look out', /this jungle/.test(said) && about >= 1, JSON.stringify({ said, about }));
    await a11y(page, 'The Hide, in the jungle');
    check('The Hide in the jungle: no errors, and nothing scrolls sideways', page.errors.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide, at the coast', {}, async () => {
    // The fourth habitat, on a phone: its own words, birds about as you look out, and nothing broken
    page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=coast&at=60', ready: () => !!document.querySelector('#open') });
    const said = await page.textContent('#say');
    await page.click('#open');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
    await page.click('[data-prop=glasses]');
    await page.waitForSelector('#back:not([hidden])', { timeout: 5000 });
    const about = await page.waitForFunction(() => hideNow().birds.filter(b => b.part > 0.4).length, null, { timeout: 10000 }).then(h => h.jsonValue(), () => 0);
    await page.screenshot({ path: path.join(SHOTS, '375-hide-coast.png') });
    check('The Hide at the coast: it says so, and birds are about as you look out', /this coast/.test(said) && about >= 1, JSON.stringify({ said, about }));
    await a11y(page, 'The Hide, at the coast');
    check('The Hide at the coast: no errors, and nothing scrolls sideways', page.errors.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide, in the grassland', {}, async () => {
    // The fifth habitat, on a phone: its own words, birds about as you look out, and nothing broken
    page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=grassland&at=60', ready: () => !!document.querySelector('#open') });
    const said = await page.textContent('#say');
    await page.click('#open');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
    await page.click('[data-prop=glasses]');
    await page.waitForSelector('#back:not([hidden])', { timeout: 5000 });
    const about = await page.waitForFunction(() => hideNow().birds.filter(b => b.part > 0.4).length, null, { timeout: 10000 }).then(h => h.jsonValue(), () => 0);
    await page.screenshot({ path: path.join(SHOTS, '375-hide-grassland.png') });
    check('The Hide in the grassland: it says so, and birds are about as you look out', /this grassland/.test(said) && about >= 1, JSON.stringify({ said, about }));
    await a11y(page, 'The Hide, in the grassland');
    check('The Hide in the grassland: no errors, and nothing scrolls sideways', page.errors.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide, its friends\' board', {}, async () => {
    // On a phone, with a list shared and four friends (Lyrebird stood in for): the blackboard on the wall has the top two and then
    // you, fourth; tapped, the whole board, everyone in order. Only numbers come from Lyrebird, and the test page sends nothing
    page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=forest&at=40', ready: () => !!document.querySelector('#open') });
    const sent = [];
    await page.route('https://lyrebird.lifelist.workers.dev/**', route => {
      const ask = JSON.parse(route.request().postData() || '{}');
      sent.push(ask.op);
      const book = (code, species) => ({ code, book: { species, scarce: 2, rare: 1, vagrants: 1, watches: 5 } });
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(ask.op === 'scores' ? { ok: true, game: 'hide', day: ask.day,
        results: [book('AAAA-0000-0001', 40), book('AAAA-0000-0002', 30), book('AAAA-0000-0003', 20), book('AAAA-0000-0004', 1)] } : { ok: true }) });
    });
    await page.evaluate(() => {
      localStorage.setItem('lifelist.share', JSON.stringify({ code: 'ROBIN-TEST-0001', editKey: 'k'.repeat(32) }));
      localStorage.setItem('lifelist.friends', JSON.stringify(['Sam Smith', 'Priya', 'Alex', 'Jo'].map((name, k) => ({ code: 'AAAA-0000-000' + (k + 1), name }))));
      localStorage.setItem('lifelist.hide.notebook', JSON.stringify({ edition: HideNotebook.EDITION, days: { '2026-12-20': { place: 'forest', birds: ['robin', 'wren'], tries: {} } } }));
      location.reload();
    });
    await page.waitForSelector('#open');
    await page.waitForFunction(() => hideNow().friends.length === 5, null, { timeout: 10000 }).catch(() => {});
    const now = await page.evaluate(() => ({ friends: hideNow().friends.map(f => f.name + ' ' + f.birds), wall: hideNow().wall }));
    check('The Hide\'s blackboard: you and your friends, most birds first; on the wall the top two and then you; only numbers asked for, nothing sent from the test page',
      now.friends.join() === 'SAM 40,PRIYA 30,ALEX 20,YOU 2,JO 1' && now.wall.join() === 'SAM,PRIYA,… YOU' && sent.every(op => op === 'scores'), JSON.stringify({ now, sent }));
    await page.click('#open');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
    await page.click('[data-prop=friends]');
    await page.waitForSelector('#card.slate[open] .hide-chalk');
    const big = await page.evaluate(() => { const i = document.querySelector('#card .hide-chalk'); return { w: i.width, nat: i.naturalWidth, alt: i.alt, slate: !!document.querySelector('#card').style.backgroundImage }; });
    await page.screenshot({ path: path.join(SHOTS, '375-hide-friends.png') });
    await page.click('#card [data-ok]');
    const shut = await page.waitForFunction(() => !document.querySelector('#card').open && !document.querySelector('#card').classList.contains('slate'), null, { timeout: 3000 }).then(() => true, () => false);
    check('The Hide\'s blackboard, tapped: everyone on a big blackboard in whole pixels, said in words for a screen reader; Back to the hide puts it away',
      big.nat > 0 && big.w % big.nat === 0 && big.w >= big.nat * 2 && /scarce, rare and vagrants/.test(big.alt) && big.slate && shut, JSON.stringify({ big, shut }));
    check('The Hide\'s blackboard: no errors', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide, its notebook', {}, async () => {
    // On a phone: the notebook on the shelf opens on today's habitat; another tab has a bird named first time on an earlier day,
    // pencilled in with a gold frame, and a tap tells how often and when it was first seen; the Vagrants tab has the one seen away
    // from home. The day's first watch is written down as it starts, so coming back the same day is practice, and says so
    page = await openPage(browser, base, 375, 812, { at: '/hide/?day=2026-12-22&place=grassland&at=60', ready: () => !!document.querySelector('#open') });
    await page.evaluate(() => { localStorage.setItem('lifelist.hide.notebook', JSON.stringify({ edition: HideNotebook.EDITION, days: { '2026-12-20': { place: 'wetland', birds: ['heron'], tries: { heron: 1 } }, '2026-12-21': { place: 'coast', birds: ['mallard'], tries: { mallard: 4 } } } })); location.reload(); });
    await page.waitForSelector('#open');
    const first = await page.textContent('#open');
    await page.click('#open');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });
    await page.click('[data-prop=book]');
    await page.waitForSelector('#card .hide-tabs');
    const opened = await page.evaluate(() => document.querySelector('#card [aria-selected="true"]').dataset.tab);
    await page.click('#card [data-tab=wetland]');
    const book = await page.evaluate(HIDE_PAGES => { const every = eval(HIDE_PAGES), framed = every(c => [...c.querySelectorAll('.hide-tile.gold, .hide-tile.wood')].map(t => ({ label: t.getAttribute('aria-label'), names: t.querySelectorAll('.hide-name canvas').length })));
      const g = framed.find(f => /gold/.test(f.label)), w = framed.find(f => /wood/.test(f.label)), heights = every(c => [c.querySelector('.hide-guide').offsetHeight]);
      return { gold: g && g.label, wood: w && w.label, names: g ? g.names : 0, said: document.querySelector('#card .hide-page-left p').textContent, steady: new Set(heights).size === 1, pages: heights.length, cards: document.querySelectorAll('#card .hide-postcard').length, unvisited: document.querySelectorAll('#card .hide-unvisited').length }; }, HIDE_PAGES);
    while (!(await page.locator('#card .hide-tile.gold').count())) await page.click('#card [data-leaf="1"]');
    const popups = [], asked = []; page.context().on('page', q => popups.push(q)); page.context().on('request', q => asked.push(q.url()));   // (the site tidies ?bird= out of the address once it's read it)
    await page.click('#card .hide-tile.gold');
    await page.waitForTimeout(400);
    book.tag = await page.evaluate(() => { const t = document.querySelector('#card .hide-tip'); return !t.hidden && !!t.querySelector('canvas') && !!t.querySelector('[data-facts="Grey Heron"]'); });
    book.oneTap = popups.length;                              // a tap shows the tag, with a Fact file button: it never opens it by itself
    await page.screenshot({ path: path.join(SHOTS, '375-hide-notebook.png') });
    await a11y(page, 'The Hide, its notebook');
    await page.click('#card [data-facts]');
    await page.waitForTimeout(800);
    book.facts = asked.filter(u => /\?bird=/.test(u)).join();
    await Promise.all(popups.map(q => q.close()));
    await page.click('#card [data-tab=vagrants]');
    book.vagrants = await page.evaluate(() => [...document.querySelectorAll('#card .hide-tile')].map(t => t.getAttribute('aria-label').split(',')[0]));
    check('The Hide\'s notebook: it opens on today\'s habitat, a bird named first time is framed in gold and named in pixels, a tap tells how often and when it was first seen, with a Fact file button (the tap alone opens nothing), every page is the same size, and the Vagrants tab has a bird seen away from home',
      opened === 'grassland' && book.gold === 'Grey Heron, gold, named first time, seen once, first on 20 Dec 2026, in the wetland, common, has a fact file' && book.names === 2 && book.oneTap === 0 && /\?bird=Grey-Heron/.test(book.facts) && book.steady && book.pages > 1 && book.cards === 3 && book.unvisited === 2 && book.tag && /^2 of \d+ found/.test(book.said) && /^Mallard, wood/.test(book.wood || '') && book.vagrants.join() === 'Mallard', JSON.stringify(Object.assign({ opened }, book)));
    await page.click('#card [data-shut]');
    await page.reload();
    await page.waitForSelector('#open');
    const again = { open: await page.textContent('#open'), head: await page.textContent('#practice'), said: await page.textContent('#say') };
    check('The Hide: the first watch of the day counts, and coming back that day is practice, and says so',
      !/practice/i.test(first) && /practice/.test(again.open) && again.head === 'Practice' && /^Practice/.test(again.said), JSON.stringify({ first, again }));
    check('The Hide\'s notebook: no errors, and nothing scrolls sideways', page.errors.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.errors.slice(0, 2).join(' | '));
    await page.context().close();
  });

  part('The Hide (the test page)', {}, async () => {
    // Its own page, linked from Test yourself while friends try it. Played with real drags and taps on a phone: from inside the hide, look out, raise the
    // binoculars at a bird, spot it and name it, one of them wrongly first. Then its last seconds, on a computer
    let tags = false, shut = true;
    const lookOut = async () => { await page.click('[data-prop=glasses]'); await page.waitForSelector('#back:not([hidden])', { timeout: 5000 }); };
    const start = async (width, height, query, look) => {
      page = await openPage(browser, base, width, height, { at: '/hide/?day=2026-12-22&place=wetland&time=dusk' + query, ready: () => !!document.querySelector('#open') });   // (at dusk: the checks of the light and the ending are for dusk)
      // The shutter's down until you open it: the slot is wood, not daylight
      shut = shut && await page.evaluate(() => { const c = document.querySelector('.hide-layer'), d = c.getContext('2d').getImageData(c.width >> 1, 0, 1, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 200) n++; return n > c.height * 0.15; });
      await page.click('#open');
      await page.waitForSelector('#shelf:not([hidden])', { timeout: 20000 });                 // you start inside, with things on the shelf
      if (look) await look();
      await lookOut();
    };
    const now = () => page.evaluate(() => hideNow());
    await start(375, 812, '&at=30', async () => {
      const shows = name => page.evaluate(n => getComputedStyle(document.querySelector('[data-prop=' + n + '] canvas')).visibility === 'visible', name);
      await page.mouse.move(180, 700);
      const idle = await shows('sandwich');
      await page.hover('[data-prop=sandwich]');
      tags = !idle && await shows('sandwich') && !await shows('tea');
      await a11y(page, 'The Hide, inside'); await page.screenshot({ path: path.join(SHOTS, '375-hide-inside.png') }); });
    const named = [];
    let wrongSaid = '', looks = 0, book = {}, out = '', filled = false;
    for (let n = 0; n < 60 && named.length < 2; n++) {
      const bird = (await now()).birds.filter(b => !named.includes(b.id) && b.part > 0.6 && !b.flying)[0];
      if (!bird) {                                            // none: look further along, back again after a while
        const at = await page.locator(looks++ % 10 < 5 ? '#right' : '#left').boundingBox();
        await page.mouse.move(at.x + 20, at.y + 20); await page.mouse.down(); await page.waitForTimeout(450); await page.mouse.up();
        continue;
      }
      await page.mouse.click(bird.x, bird.y);
      await page.waitForTimeout(900);
      for (let k = 0; k < 3 && !(await page.$('#card[open]')); k++) {
        const it = (await now()).birds.find(b => b.id === bird.id);
        if (!it) break;
        const box = await page.locator('#scene').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        if (it.inside) await page.mouse.click(it.x, it.y);
        else { await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - (it.x - cx) * 0.8, cy - (it.y - cy) * 0.8, { steps: 5 }); await page.mouse.up(); }
        await page.waitForTimeout(300);
      }
      if (await page.$('#card[open] [data-name="' + bird.name + '"]')) {
        if (!named.length) {
          await a11y(page, 'The Hide, naming a bird');
          filled = await page.evaluate(() => { const c = document.querySelector('.hide-close'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) return false; return true; });
          await page.screenshot({ path: path.join(SHOTS, '375-hide-naming.png') });
          await page.locator('#card [data-name]:not([data-name="' + bird.name + '"])').first().click();
          wrongSaid = await page.textContent('#card .note');
          // The notebook: open on today's habitat, its birds as shapes, this one in colour, and no name given away (and no pins: what's about today is on the poster)
          // It's on the shelf inside: a trip, with the close-up kept
          await page.click('#card [data-lookup]');
          await page.waitForSelector('#shelf:not([hidden])', { timeout: 5000 });
          await page.click('[data-prop=book]');
          const swung = await page.locator('.hide-cover').count() === 1;              // the cover's there, swings open, and is gone
          await page.waitForFunction(() => !document.querySelector('.hide-cover'), null, { timeout: 5000 });
          book = await page.evaluate(HIDE_PAGES => { const g = document.querySelector('.hide-guide'), d = document.querySelector('#card'), every = eval(HIDE_PAGES);
            const first = [...g.querySelectorAll('.hide-page-right li')], all = every(c => [...c.querySelectorAll('.hide-page-right li')].map(li => ({ k: li.className + ' ' + (li.firstElementChild ? li.firstElementChild.className : ''), q: li.textContent, img: !!li.querySelector('img') })));
            return { pool: HideBirds.filter(b => (b.habitats || []).includes('wetland')).length, page: first.length, firstNow: first[0].classList.contains('now'), shapes: all.filter(e => /unknown/.test(e.k)).length, pins: all.filter(e => /pinned/.test(e.k)).length, blank: all.filter(e => /hide-blank/.test(e.k)).length, mystery: all.filter(e => /hide-mystery/.test(e.k) && e.q === '?' && !e.img).length,
              tabs: g.querySelectorAll('.hide-tab').length, open: g.querySelector('[aria-selected="true"]').dataset.tab, now: g.querySelectorAll('.now img').length, reading: d.classList.contains('reading'), shot: !!g.querySelector('.hide-close'), cards: g.querySelectorAll('.hide-postcard').length, text: g.innerHTML.replace(/src="[^"]*"/g, ''), wide: d.scrollWidth <= d.clientWidth }; }, HIDE_PAGES);
          book.ok = swung && book.reading && book.mystery === 0 && book.shot && book.cards === 0 && book.page === 9 && book.firstNow && book.shapes === book.pool - 1 && book.pins === 0 && book.tabs === 6 && book.open === 'wetland' && book.now === 1 && book.wide && !book.text.includes(bird.name);
          await a11y(page, 'The Hide, the notebook');
          await page.screenshot({ path: path.join(SHOTS, '375-hide-book.png') });
          await page.click('#card [data-shut]');
          await page.waitForSelector('#card[open] [data-name]', { timeout: 5000 });
        }
        await page.click('#card [data-name="' + bird.name + '"]');
        named.push(bird.id);
        await page.click('#card [data-on]');
        if ((await now()).inside && named.length < 2) await lookOut();
      }
      if (named.length < 2 && await page.evaluate(() => document.querySelector('#zoom').textContent.trim() === 'Zoom out')) await page.click('#zoom');
    }
    if (await page.evaluate(() => document.querySelector('#zoom').textContent.trim() === 'Zoom out')) { await a11y(page, 'The Hide, through binoculars'); await page.screenshot({ path: path.join(SHOTS, '375-hide-glasses.png') }); await page.click('#zoom'); }
    else { await page.click('#zoom'); await page.waitForTimeout(600); await page.click('#zoom'); }
    await page.waitForTimeout(700);
    out = await page.textContent('#zoom') + (await now()).glasses;
    await page.screenshot({ path: path.join(SHOTS, '375-hide.png') });
    // The day's two birds in the notebook: the one named after a wrong name and a look in the book is silver, the other gold
    const medals = await page.evaluate(() => { const d = Object.values(JSON.parse(localStorage.getItem('lifelist.hide.notebook')).days)[0]; return Object.values(d.tries).map(HideNotebook.medal).sort().join(); });
    const head = await page.textContent('.hide-count');
    // The book opened with nothing to look up, then shut with Escape: it's still a book, not a card
    if (!(await now()).inside) await page.click('#back');
    await page.waitForSelector('#shelf:not([hidden])', { timeout: 5000 });
    await page.click('[data-prop=book]');
    await page.waitForFunction(() => !document.querySelector('.hide-cover'), null, { timeout: 5000 });
    const plain = await page.evaluate(async HIDE_PAGES => { const c = document.querySelector('#card'), every = eval(HIDE_PAGES), pins = every(k => [...k.querySelectorAll('.hide-tile.pinned')]).length, today = (await Promise.all(every(k => [...k.querySelectorAll('.hide-tile.today img:not(.hide-seal)')]).map(i => i.decode().then(() => i.naturalWidth > 0, () => false)))).filter(Boolean).length;   // (each picture, once it's ready)
      const cards = [...c.querySelectorAll('.hide-postcard img')], framed = every(k => [...k.querySelectorAll('.hide-tile.today')]).filter(t => /\b(gold|silver|bronze|wood)\b/.test(t.className)).length;
      return { framed, ok: c.classList.contains('reading') && !c.querySelector('.now') && pins === 0 && !!c.querySelector('.hide-letters canvas') && cards.length === 1 && c.querySelectorAll('.hide-postcard.today').length === 1 && c.querySelectorAll('.hide-unvisited').length === 2, today, pins, cards: cards.map(i => i.naturalWidth) }; }, HIDE_PAGES);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#card').open, null, { timeout: 5000 });
    // The poster: today's fifteen and the vagrant last; the two named in colour, and only they with seals (how hard the rest are to see stays a surprise)
    await page.click('[data-prop=poster]');
    await page.waitForSelector('#card[open] .hide-today', { timeout: 5000 });
    const poster = await page.evaluate(() => { const frames = [...document.querySelectorAll('#card .hide-today > .hide-frame')];
      const unseen = frames.slice(0, -1).filter(f => f.classList.contains('missed'));
      return { n: frames.length, quiet: unseen.every(f => !f.querySelector('img.hide-seal') && !/common|scarce|rare/.test(f.querySelector('img').alt)), seals: document.querySelectorAll('#card .hide-today img.hide-seal').length, found: frames.filter(f => !f.classList.contains('missed')).length, last: frames[frames.length - 1].getAttribute('aria-label') }; });
    await page.click('#card [data-ok]');
    await page.waitForFunction(() => !document.querySelector('#card').open, null, { timeout: 5000 });
    // Back in for a cup of tea: Caffeinated for 20 seconds, once, with no more time; and the sandwich waits till it wears off
    const before = (await now()).left;
    await page.click('[data-prop=tea]');
    const after = await now();
    await page.click('[data-prop=sandwich]');
    const tea = { more: Math.round(after.left - before), on: Math.round(after.powers.tea), gone: await page.getAttribute('[data-prop=tea]', 'aria-disabled') !== null,
      waits: await page.getAttribute('[data-prop=sandwich]', 'aria-disabled') !== null && (await now()).powers.sandwich === 0, said: await page.textContent('#say') };
    // A whole day of every bird in the pool (three or four days deal them all), in each habitat with all of it in view: a bird comes and goes only out of sight (behind reeds or ferns, under water, far off)
    const blinks = await page.evaluate(() => {
      const bad = [];
      for (const [habitat, date] of [HideWetland, HideForest, HideJungle, HideCoast, HideGrassland].flatMap(h => ['2026-12-21', '2026-12-22', '2026-12-23', ...(h === HideWetland ? [] : ['2026-12-24'])].map(d => [h, d]))) {
      const day = HideDay.plan(date, habitat), all = day.birds.concat(day.vagrant), view = createHideView(day.place, all), is = (b, t) => HideDay.whereIs(day, b, t);
      view.resize(760, 226);
      for (const bird of all) for (let t = 0.05, was = !!is(bird, 0); t < 298; t += 0.05) {
        const on = !!is(bird, t), when = on ? t : t - 0.05;
        if (on !== was) {
          view.draw(when, all.map(b => ({ bird: b, at: is(b, when) })).filter(b => b.at));
          const s = view.seen().find(k => k.bird.id === bird.id), part = s ? s.part * (s.at.fade === undefined ? 1 : s.at.fade) * (1 - (s.at.sink || 0)) : 0;
          if (part > 0.12) bad.push(habitat.id + ' ' + date + ' ' + bird.id + (on ? ' appears' : ' vanishes') + ' at ' + when.toFixed(1) + ', ' + Math.round(part * 100) + '% showing');
        }
        was = on;
      }
      }
      return bad;
    });
    // Every spot in every layout: is a small bird there in the clear at a good few of 15 places across it? (Hard to find is fair; impossible isn't)
    const blocked = await page.evaluate(() => {
      const who = { water: 'woodduck', mud: 'puffin', bank: 'hoopoe', shallow: 'egret', edge: 'bittern', post: 'malachite', stem: 'reedling', tree: 'littlebee',
        trunk: 'nuthatch', bush: 'goldcrest', stump: 'wren', floor: 'robin', hole: 'bluetit', cliff: 'blackguillemot' }, bad = [];
      for (const place of [...HideWetland.SCENES, ...HideForest.SCENES, ...HideJungle.SCENES, ...HideCoast.SCENES, ...HideGrassland.SCENES]) {
        const view = createHideView(place, []);
        view.resize(760, 226);
        for (const spot of place.SPOTS.filter(s => who[s.kind])) {
          const bird = Object.assign({}, HideBirds.find(b => b.id === who[spot.kind]));
          let clear = 0;
          for (let k = 0; k < 15; k++) {
            const x = spot.x + (k / 7 - 1) * spot.reach, stay = { from: -9, to: 99, enter: 'cover', leave: 'cover', side: 1, away: 1, spot, steps: [{ t: 0, x, nx: x, took: 0 }] };
            view.draw(5, [{ bird, at: HideDay.whereIs({ visits: { [bird.id]: [stay] } }, bird, 5) }]);
            const seen = view.seen()[0];
            if (seen && seen.part >= 0.4) clear++;
          }
          if (clear < 6) bad.push(place.scene + ' ' + spot.id + ' ' + clear + ' of 15');
        }
      }
      return bad;
    });
    check('The Hide: a bird can be clearly seen at every spot of every layout', blocked.length === 0, blocked.join(', '));
    check('The Hide: no bird appears or vanishes in plain view, over whole days in every habitat', blinks.length === 0, blinks.length + ': ' + blinks.slice(0, 4).join('; '));
    check('The Hide: a bird can be spotted through binoculars and named; a wrong name gives a clue, and the medals go by tries: gold first time, silver after a wrong name or a look in the book', named.length === 2 && /Not that one/.test(wrongSaid) && medals === 'gold,silver' && /^2 of 15\s*$/.test(head), named.join(', ') + '; ' + wrongSaid + '; ' + medals + '; ' + head);
    check('The Hide: the shutter is down until you open it', shut);
    check('The Hide: a thing on the shelf shows its tag only when pointed at', tags);
    check('The Hide: the notebook opens on its own too, with a postcard of only where you\'ve watched (today, pinned in red) and outlines for the other two, and Escape shuts it', plain.ok && plain.cards.every(w => w === 120), JSON.stringify(plain));
    check('The Hide: the poster shows today\'s fifteen, the two named in colour with their seals, the rest with no seal or word of how hard they are to see, and the vagrant last as a question mark', poster.n === 16 && poster.quiet && poster.seals === 2 && poster.found === 2 && /vagrant, not found/.test(poster.last || ''), JSON.stringify(poster));
    check('The Hide: the tea makes you Caffeinated for 20 seconds, once, with no more time, and the sandwich waits till it wears off', tea.more <= 0 && tea.on >= 19 && tea.on <= 20 && tea.gone && tea.waits && /still Caffeinated/.test(tea.said), JSON.stringify(tea));
    check('The Hide: the close-up on the card is scene from edge to edge', filled);
    check('The Hide: Zoom in turns into Zoom out, which puts the binoculars down', /^\s*Zoom in\s*false$/.test(out), out);
    check('The Hide: the notebook, back inside, swings open on today\'s habitat: its birds as shapes, none pinned (that is the poster\'s job), the one spotted in colour without its name and first, nine to a page, and a tab for each place', book.ok, JSON.stringify(Object.assign({}, book, { text: undefined })).slice(0, 300));
    check('The Hide: each bird named shows in the notebook in colour, in the frame its tries earned it, before the watch is over', plain.today === 2 && plain.framed === 2, JSON.stringify(plain));
    check('The Hide: nothing scrolls sideways, and no errors', page.errors.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.errors.slice(0, 2).join(' | '));
    await page.context().close();

    // The vagrant's arrival, then all fifteen named with it here and with it gone (named from inside the page, to be quick)
    const visit = await (async () => { await start(375, 812, '&at=0'); const v = await page.evaluate(() => { const d = HideDay.plan(new URLSearchParams(location.search).get('day'), HideWetland), k = d.visits[d.vagrant.id][0]; return { from: k.from }; }); await page.context().close(); return v; })();
    await start(375, 812, '&at=' + Math.floor(visit.from - 6));
    const alert = () => page.evaluate(() => ({ tag: !document.querySelector('#alert').hidden }));
    const quiet = await alert();
    await page.waitForSelector('#alert:not([hidden])', { timeout: 12000 });
    const rung = Object.assign(await alert(), { said: await page.textContent('#say') }), stray = await page.evaluate(() => HideDay.plan(new URLSearchParams(location.search).get('day'), HideWetland).vagrant);
    await page.screenshot({ path: path.join(SHOTS, '375-hide-alert.png') });
    check('The Hide: a vagrant alert when the vagrant arrives, which doesn\'t say what or where', !quiet.tag && rung.tag && /Vagrant alert/.test(rung.said) && !stray.names.some(n => rung.said.includes(n.split(' ').pop())), JSON.stringify([quiet, rung]));
    await page.context().close();

    await start(1280, 760, '&at=30');
    const dial = () => page.evaluate(() => ({ figures: document.querySelector('#clock').textContent, drawn: !!document.querySelector('#clock canvas'), top: Math.round(document.querySelector('#view').getBoundingClientRect().top), dim: getComputedStyle(document.querySelector('#shutter')).filter }));
    const noon = await dial();
    await page.context().close();
    await start(1280, 760, '&at=290');
    const dusk = await dial();
    check('The Hide: the time is a sun-and-moon dial, with seconds only in the last half minute; dusk dims the hide, and nothing moves', noon.drawn && dusk.drawn && noon.figures === '' && /^\d+$/.test(dusk.figures) && noon.dim === 'none' && /brightness\(0\.[78]/.test(dusk.dim) && noon.top === dusk.top, JSON.stringify([noon, dusk]));
    await page.keyboard.down('ArrowRight'); await page.waitForTimeout(300); await page.keyboard.up('ArrowRight');
    await page.keyboard.press('Enter');                       // not zoomed in: it says so, and nothing else
    const early = await page.textContent('#say');
    await page.keyboard.press('Space');
    await page.waitForTimeout(500);
    const up = await page.evaluate(() => document.querySelector('#zoom').textContent.trim() === 'Zoom out');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#card[open] [data-again]', { timeout: 20000 });
    const end = await page.textContent('#card'), was = await page.evaluate(() => HideDay.plan(new URLSearchParams(location.search).get('day'), HideWetland).vagrant.names[0]);
    check('The Hide: the keyboard zooms in and out, and spots only when zoomed in; the watch ends when the clock runs out, keeping the birds not found a mystery, the vagrant too', up && /Zoom in first/.test(early) && /The light has gone/.test(end) && /got away/.test(end) && !(await page.innerHTML('#card')).includes(was), end.slice(0, 200));
    await a11y(page, 'The Hide, finished');
    await page.screenshot({ path: path.join(SHOTS, '1280-hide-end.png') });
    await page.context().close();
  });

  part('Phone: Find birds\' buttons, with a friend added', {}, async () => {
    // "With" only shows once a friend's list is here. It used to be squeezed onto the same line, crushing "Around me"
    page = await openPage(browser, base, 373, 800);
    await loadSample(page);
    await goTo(page, 'explore-plate');
    await page.evaluate(() => {
      document.querySelector('#explore-with').add(new Option('Alexandrina Featherstonehaugh-Smythe', 'x'));
      document.querySelector('.explore-with').hidden = false;
    });
    const bad = [];
    for (const width of [320, 360, 373, 412, 640]) for (const who of ['', 'x']) {
      await page.setViewportSize({ width, height: 800 });
      await page.selectOption('#explore-with', { value: who });
      await page.waitForTimeout(150);
      bad.push(...await page.evaluate(at => {
        const row = document.querySelector('.explore-bar .explore-tools'), edge = row.parentElement.getBoundingClientRect().right;
        const parts = ['.explore-mode', '#explore-near', '.explore-with'].map(q => [q, row.querySelector(q)]), out = [];
        parts.forEach(([q, el], k) => {
          const r = el.getBoundingClientRect();
          if (el.scrollWidth > el.clientWidth + 1) out.push(at + ' ' + q + ' is narrower than its words');
          if (r.right > edge + 0.5) out.push(at + ' ' + q + ' runs off the edge');
          parts.slice(k + 1).forEach(([q2, el2]) => { const b = el2.getBoundingClientRect(); if (r.left < b.right - 0.5 && b.left < r.right - 0.5 && r.top < b.bottom - 0.5 && b.top < r.bottom - 0.5) out.push(at + ' ' + q + ' overlaps ' + q2); });
        });
        const first = parts.map(([, el]) => el.getBoundingClientRect());
        if (parseInt(at, 10) >= 360 && Math.abs((first[0].top + first[0].bottom) - (first[1].top + first[1].bottom)) > 4) out.push(at + ' Around me is not beside New for you');
        return out;
      }, width + (who ? ' (long name)' : '')));
      if (width === 373 && !who) await page.screenshot({ path: path.join(SHOTS, '373-find-birds-friend.png') });
    }
    check('Find birds on a phone, with a friend added: every button fits its words, none overlap or run off the edge', bad.length === 0, bad.slice(0, 6).join('; '));
    await page.context().close();
  });

  // ---- Run them ----
  const wanted = process.argv.slice(2);
  if (wanted.includes('--list')) { console.log(PARTS.map(p => p.name).join('\n')); return; }
  const chosen = choose(wanted), started = Date.now();
  if (chosen.length < PARTS.length) console.log('Just ' + chosen.length + ' of the ' + PARTS.length + ' parts');
  const server = await serve();
  base = 'http://127.0.0.1:' + server.address().port;
  fs.mkdirSync(SHOTS, { recursive: true });
  // (No proxy: a Mac set to find one by itself can make Chrome wait 12 seconds or more before each page, and the checks time out)
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-proxy-server'] });
  try {
    for (const p of chosen) {
      console.log(p.name);
      if (p.wide && !page) { page = await openPage(browser, base, 1440, 900); if (p.name !== 'First screen') await loadSample(page); }
      await p.run();
      if (!p.wide && axeLooked) a11yCheck('in ' + p.name);
    }
  } catch (err) {
    check('the checks ran to the end', false, err.message.split('\n')[0] + (err.stack ? ' @ ' + (err.stack.split('\n').find(l => /check-screens\.js:\d+/.test(l)) || '').trim() : ''));
    // What stood in the way of a click that timed out (Playwright's log names what "intercepts pointer events", or why it waited)
    const why = err.message.split('\n').filter(l => /intercepts pointer events|not visible|not stable|outside of the viewport|detached/.test(l));
    if (why.length) console.log('    ' + [...new Set(why.map(l => l.trim()))].slice(0, 3).join('\n    '));
  } finally {
    await browser.close();
    server.close();
  }
  const failed = results.filter(r => !r.ok);
  console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' screen checks passed' + (chosen.length < PARTS.length ? ', in ' + chosen.length + ' of ' + PARTS.length + ' parts (run them all before a commit)' : '') +
    ', in ' + Math.round((Date.now() - started) / 1000) + ' s. Screenshots: Tests/screenshots/');
  process.exit(failed.length ? 1 : 0);
})();
