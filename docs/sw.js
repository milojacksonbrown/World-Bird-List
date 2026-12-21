// Life List's offline helper (a service worker): keeps a copy of the site on the device, so the
// life list, fact files and quiz work in the field without signal once the site is installed.
//
// - The page and its core data are saved when it's installed (about 8 MB, much less compressed).
// - Bird pictures, region outlines and Wikipedia's text are saved as they're viewed.
// - With signal, the network is always tried first, so updates arrive as soon as they're published;
//   the saved copy is only used when the network can't be reached.
// - Live things (eBird sightings through Lyrebird, the AI, sounds, range maps from GBIF) need signal.
// Bump VERSION when this list changes, so old copies are cleared.
const VERSION = 'lifelist-2026-12-19h';
const CORE = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/dashboard-data.js', 'js/flyway.js', 'js/birdgames.js', 'js/bird-icons.js', 'js/habitat-icons.js', 'js/nest-icons.js', 'js/config.js',
  'lib/LifeList.js', 'lib/NameFixesAssistant.js', 'lib/AskYourList.js',
  'data/avilist.json', 'data/stickers.json', 'data/countries.json', 'data/traits.json', 'data/known.json', 'data/other-names.json',
  'data/explore-regions.json', 'data/region-totals.json', 'data/ranges.json', 'data/world.json', 'data/sample-ebird.csv',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/Sortable/1.15.2/Sortable.min.js',
];
// Worth keeping once seen: the sticker pictures (here and on the pinned CDN), region outlines, names, Wikipedia
const KEEP = [/\/stickers\//, /\/data\/regions(-fine)?\//, /\/data\/names\//, /^https:\/\/en\.wikipedia\.org\/api\/rest_v1\/page\/summary\//,
  /^https:\/\/fonts\.(googleapis|gstatic)\.com\//, /^https:\/\/cdn\.jsdelivr\.net\/gh\/alchaincyf\/huashu-bird-sticker@/];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;                            // Lyrebird's questions (POST) always go to the network
  const url = new URL(req.url);
  const core = url.origin === location.origin || CORE.includes(req.url);
  const keep = KEEP.some(re => re.test(req.url));
  if (!core && !keep) return;                                  // eBird, GBIF, xeno-canto…: the network as usual
  e.respondWith(
    // Network first, so updates arrive at once. The site's own files ask GitHub "has this changed?" every time
    // (no-cache), rather than reusing the phone's copy for up to 10 minutes; an unchanged file is a tiny "not modified".
    // (A page load can't take options of its own, so it's asked for again by its address, leaving any redirect to the browser.)
    (url.origin !== location.origin ? fetch(req) : req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', redirect: 'manual' }) : fetch(req, { cache: 'no-cache' })).then(res => {
      if (res.ok && (core || keep)) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: url.origin === location.origin }).then(hit => hit ||
      (req.mode === 'navigate' && req.destination !== 'iframe' ? caches.match('index.html') : Response.error())))
  );
});
