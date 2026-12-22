#!/usr/bin/env node
/**
 * Draws The Hide's postcards: each habitat's three scenes, small, as pictures for its page in the notebook.
 * Drawing a scene takes the best part of a second, too long to make the book wait, so they're drawn once, here, and kept.
 * Run it after changing how a scene looks, or adding one:
 *
 *   node tools/build-postcards.js          (writes docs/hide/postcards/<habitat>-<scene>.png)
 *
 * It serves docs/ itself and draws each scene in the Google Chrome on this computer, with the game's own code.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..', 'docs'), OUT = path.join(ROOT, 'hide', 'postcards');
const W = 120, H = 80, PITCH = 8;                       // a postcard's size in the scene's own pixels, and how far down it looks
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

(async () => {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(k => server.listen(0, '127.0.0.1', k));
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await page.goto('http://127.0.0.1:' + server.address().port + '/hide/?day=2026-01-01');
  await page.waitForFunction(() => window.createHideView && window.HideGrassland);
  const cards = await page.evaluate(([W, H, PITCH]) => [HideWetland, HideForest, HideJungle, HideCoast, HideGrassland].flatMap(h => h.SCENES.map(s => {
    const v = createHideView(s, []);
    v.look.pitch = PITCH;
    v.resize(W, H);
    v.draw(0, []);
    return { name: h.id + '-' + s.scene, data: v.buffer.toDataURL('image/png').split(',')[1] };
  })), [W, H, PITCH]);
  fs.mkdirSync(OUT, { recursive: true });
  for (const c of cards) fs.writeFileSync(path.join(OUT, c.name + '.png'), Buffer.from(c.data, 'base64'));
  console.log('Drew ' + cards.length + ' postcards in docs/hide/postcards/.');
  await browser.close();
  server.close();
})();
