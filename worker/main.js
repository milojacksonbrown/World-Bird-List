// ===========================================================================
//  Lyrebird on Cloudflare Workers: the same middleman as Lyrebird/Lyrebird.gs,
//  on faster plumbing.
//
//  Everything that decides anything is the shared code bundled above this
//  part, unchanged: the request checks (checkRequest_), the prompts, the
//  answer checks (readQueryAnswer_, parseAiAnswer_), the replies (queryReply_,
//  nameFixReply_, recentReply_), the caps (LYREBIRD), and which AI model to
//  try and when to fall back (aiRequest_, aiReply_, aiTryNext_). This part
//  only sends and stores:
//
//    Apps Script                  this Worker
//    Script Properties (keys)     secrets: env.GROQ_API_KEY, env.GEMINI_API_KEY, env.EBIRD_API_KEY
//    Script Properties (counts)   D1 (Cloudflare's small SQL database): env.DB, table "counts"
//    CacheService                 D1: table "memo" (Cloudflare's own cache does nothing on workers.dev)
//    UrlFetchApp                  fetch
//
//  Built into dist/lyrebird.js by tools/build-worker.js; deployed with wrangler (see README.md here).
// ===========================================================================

const WORKER = {
  // Shown when the address is opened, so you can tell which code is live
  VERSION: '2026-12-24c (Cloudflare Worker)',
  // Web pages allowed to use it (a browser always says which page is asking). A request from no
  // page at all, such as a test from the command line, is allowed: the daily caps protect the quota.
  ORIGINS: ['https://milojacksonbrown.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765'],
  // The models to try, in order (as Script Property AI_MODELS in Apps Script); wrangler.toml can change it
  DEFAULT_MODELS: 'groq:openai/gpt-oss-120b, gemini-3-flash-preview',
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (origin && !WORKER.ORIGINS.includes(origin)) return new Response('Not allowed from this site.', { status: 403 });
    const cors = {
      'Access-Control-Allow-Origin': origin || '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = obj => new Response(JSON.stringify(obj), { headers: Object.assign({ 'Content-Type': 'application/json' }, cors) });
    try {
      await tables_(env);
      if (request.method === 'GET') {
        return reply({ ok: true, service: 'Lyrebird (Life List AI middleman)', version: WORKER.VERSION, host: 'Cloudflare Worker',
          actions: LYREBIRD.ACTIONS, usedToday: await usedToday_W(env, 'USED_'), dailyCap: LYREBIRD.DAILY_CAP });
      }
      if (request.method !== 'POST') return new Response('Use GET or POST.', { status: 405, headers: cors });
      let body;
      const text = await request.text();
      if (text.length > 600000) return reply({ ok: false, error: 'bad-request', message: 'That request is too large.' });   // a whole life list is ~20 KB
      try { body = JSON.parse(text); } catch (e) {
        return reply({ ok: false, error: 'bad-request', message: 'The request was not valid JSON.' });
      }
      return reply(await answer_(body, env));
    } catch (err) {
      return reply({ ok: false, error: 'ai-unavailable', message: String((err && err.message) || err).slice(0, 200) });
    }
  },
};

/** What doPost does in Lyrebird.gs, step for step, with this Worker's sending and storing. */
async function answer_(body, env) {
  const req = checkRequest_(body);
  if (req.problem) return { ok: false, error: 'bad-request', message: req.problem };
  if (req.action === 'recent') return recentW_(req.region, req.species, req.near, req.notable, env);
  if (req.action === 'share') return shareW_(req, env);
  if (req.action === 'species') return ebirdW_(speciesListMemoKey_(req.region), speciesListUrl_(req.region), LYREBIRD.SPECIES_LIST_CACHE_S, list => speciesListReply_(req.region, list), env);
  if (req.action === 'hotspots') return ebirdW_(hotspotsMemoKey_(req.region, req.near), hotspotsUrl_(req.region, req.near), LYREBIRD.HOTSPOT_CACHE_S, list => hotspotsReply_(req.region, list), env);

  // A question asked already today: the same checked search, from memory, nothing counted
  const memoText = memoTextOf_(req);
  const memoKey = memoText ? queryCacheKey_(memoText, new Date()) : '';
  if (memoKey) {
    const hit = await memoGet_(env, memoKey);
    if (hit) return Object.assign(JSON.parse(hit), { cached: true });
  }
  if (!env.GEMINI_API_KEY && !env.GROQ_API_KEY) return { ok: false, error: 'not-configured', message: 'The AI is not set up yet.' };
  if (!(await takeW_(env, 'USED_', LYREBIRD.DAILY_CAP))) {
    return { ok: false, error: 'limit', message: 'The AI limit for today has been reached. Please try again tomorrow.' };
  }
  try {
    if (req.action === 'query') {
      const out = queryReply_(await askAiW_(buildQueryPrompt_(req.question, new Date(), req.previous), queryResponseSchema_(), env));
      if (out.status === 'query') await memoPut_(env, memoKey, JSON.stringify(out), LYREBIRD.QUERY_CACHE_S);
      return out;
    }
    if (req.action === 'story') {
      // As in Lyrebird.gs: one more try, told what was wrong, if the day's allowance has room
      let out = storyReply_(await askAiW_(buildStoryPrompt_(req.outing), storyResponseSchema_(), env), req.outing);
      if (out.status === 'invalid' && await takeW_(env, 'USED_', LYREBIRD.DAILY_CAP)) {
        out = storyReply_(await askAiW_(storyRetryPrompt_(req.outing, out.problem), storyResponseSchema_(), env), req.outing);
      }
      out = storyOut_(out);
      if (out.status === 'story') await memoPut_(env, memoKey, JSON.stringify(out), LYREBIRD.QUERY_CACHE_S);
      return out;
    }
    if (req.action === 'plan') {
      const out = planReply_(await askAiW_(buildPlanPrompt_(req.trip), planResponseSchema_(), env), req.trip);
      if (out.status === 'plan') await memoPut_(env, memoKey, JSON.stringify(out), LYREBIRD.QUERY_CACHE_S);
      return out;
    }
    return nameFixReply_(await askAiW_(buildAiPrompt_(req.ebird, req.shortlist), undefined, env), req);
  } catch (err) {
    return { ok: false, error: 'ai-unavailable', message: String((err && err.message) || err).slice(0, 200) };
  }
}

/** Asks the AI, trying each model in turn, by the same rules as askAi_ in NameFixesAssistant.gs. */
async function askAiW_(prompt, schema, env) {
  const models = String(env.AI_MODELS || WORKER.DEFAULT_MODELS).split(',').map(m => m.trim()).filter(Boolean);
  const keys = { google: env.GEMINI_API_KEY || '', groq: env.GROQ_API_KEY || '' };
  let failure = null;
  for (let i = 0; i < models.length; i++) {
    const req = aiRequest_(models[i], prompt, schema, keys);
    let r = req.problem;
    if (!r && aiProvider_(models[i]) === 'google' && !keys.google) r = { ok: false, code: 401, error: new Error('no GEMINI_API_KEY set up') };
    if (!r) {
      const res = await fetch(req.url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, req.headers), body: JSON.stringify(req.body) });
      r = aiReply_(models[i], res.status, await res.text());
    }
    if (r.ok) return { text: r.text, model: models[i], backup: i > 0 };
    failure = aiFailure_(failure, models, i, r);
    if (!aiTryNext_(models, i, r)) break;
  }
  throw failure;
}

/** Explore: as recentSightings_ in Lyrebird.gs. */
function recentW_(region, species, near, notable, env) {
  return ebirdW_(recentMemoKey_(region, species, near, notable), recentUrl_(region, species, near, notable), LYREBIRD.RECENT_CACHE_S,
    sightings => species ? placesReply_(region, species, sightings) : recentReply_(region, sightings, notable), env);
}

/** As askEbird_ in Lyrebird.gs: eBird's answer, shaped, within the daily cap, remembered in D1. */
async function ebirdW_(memo, url, cacheS, shape, env) {
  const hit = await memoGet_(env, memo);
  if (hit) return JSON.parse(hit);
  if (!env.EBIRD_API_KEY) return { ok: false, error: 'not-configured', message: 'Explore is not set up yet (no eBird key).' };
  if (!(await takeW_(env, 'RECENT_', LYREBIRD.RECENT_CAP))) {
    return { ok: false, error: 'limit', message: 'Explore has reached its limit for today. Please try again tomorrow.' };
  }
  const res = await fetch(url, { headers: { 'X-eBirdApiToken': env.EBIRD_API_KEY } });
  if (res.status !== 200) return { ok: false, error: 'ebird-unavailable', message: 'eBird answered ' + res.status + '.' };
  const out = shape(await res.json());
  await memoPut_(env, memo, JSON.stringify(out), cacheS);
  return out;
}

// ---------- Storage (D1) ----------
// counts: one row per counter per day ("USED_" for the AI, "RECENT_" for Explore).
// memo: remembered answers, each with the time it's forgotten.
let tablesReady = false;
async function tables_(env) {
  if (tablesReady) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS counts (name TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (name, day))').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS memo (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL)').run();
  // shares: life lists shared with friends: the checked summary, a fingerprint of its edit key (never the
  // key itself), when it was last updated, and the version before (for "what's new" later)
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS shares (code TEXT PRIMARY KEY, data TEXT NOT NULL, keyhash TEXT NOT NULL, updated INTEGER NOT NULL, prev TEXT)').run();
  // "follower has added target": kept until target next looks, so they can add follower back
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS follows (target TEXT NOT NULL, follower TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (target, follower))').run();
  // Your own friends and settings (read only with your edit key), and where an old code moved to
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS kept (code TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS moved (old TEXT PRIMARY KEY, code TEXT NOT NULL, at INTEGER NOT NULL)').run();
  // Quizzes played, so friends can play the same one: the latest few for each code
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS quizzes (code TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (code, id))').run();
  // flyway: each code's result on each day's Flyway board (the first finish), kept for the all-time totals
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS flyway (code TEXT NOT NULL, day TEXT NOT NULL, seconds INTEGER NOT NULL, hints INTEGER NOT NULL, board TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (code, day))').run();
  // scores: the other games' results, kept for the all-time totals. Field notes: a day's mystery bird (a = clues needed,
  // b = seconds); GISS: a = points, b = seconds; Pecking Order: each code's best streak (a), day '' for the best ever and
  // a date for that day's best; Quiz: each quiz by its id (a = named right, b = asked), as only its latest 20 are kept whole
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS scores (code TEXT NOT NULL, game TEXT NOT NULL, day TEXT NOT NULL, a INTEGER NOT NULL, b INTEGER NOT NULL, bird TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (code, game, day))').run();
  // files: your own eBird file, for your other devices: sealed on your device with a key made from your edit key,
  // so what's kept here can't be read (the edit key itself is never kept). mark: its newest date and size, so an
  // older file never replaces a newer one
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS files (code TEXT PRIMARY KEY, data TEXT NOT NULL, mark TEXT NOT NULL, updated INTEGER NOT NULL)').run();
  tablesReady = true;
}

/**
 * Takes one from today's allowance, or false if it's used up. One SQL statement does the check and
 * the count together, so two requests arriving at once can't both take the last one.
 */
async function takeW_(env, name, cap) {
  const day = dayKey_(new Date());
  const row = await env.DB.prepare('INSERT INTO counts (name, day, n) VALUES (?1, ?2, 1) ' +
    'ON CONFLICT (name, day) DO UPDATE SET n = n + 1 WHERE n < ?3 RETURNING n').bind(name, day, cap).first();
  if (row && row.n === 1) {                                     // a new day: tidy away old counts and forgotten answers
    await env.DB.prepare('DELETE FROM counts WHERE day < ?1').bind(day).run();
    await env.DB.prepare('DELETE FROM memo WHERE expires < ?1').bind(Date.now()).run();
  }
  return !!row;
}

async function usedToday_W(env, name) {
  const row = await env.DB.prepare('SELECT n FROM counts WHERE name = ?1 AND day = ?2').bind(name, dayKey_(new Date())).first();
  return row ? row.n : 0;
}

async function memoGet_(env, key) {
  const row = await env.DB.prepare('SELECT value FROM memo WHERE key = ?1 AND expires > ?2').bind(key, Date.now()).first();
  return row ? row.value : null;
}

async function memoPut_(env, key, value, seconds) {
  await env.DB.prepare('INSERT OR REPLACE INTO memo (key, value, expires) VALUES (?1, ?2, ?3)').bind(key, value, Date.now() + seconds * 1000).run();
}

// ---------- Lists shared with friends (the Worker only: Apps Script has nowhere to keep them) ----------

/** The SHA-256 of an edit key, as hex: what's kept, so the key itself is never stored. */
async function keyHash_(key) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Saves, fetches or deletes a shared list. A new list gets a code (to give to friends) and an edit key
 * (kept in the sharer's browser, to update or delete it); anyone with the code can read it, only the edit
 * key can change it. Saving counts towards a daily cap; lists not updated for a year are deleted.
 */
/** What's kept of a list when it's updated: when it was, and its species (enough to say what's new later). */
function prevKeys_(row) {
  try { return JSON.stringify({ updated: row.updated, keys: JSON.parse(row.data).birds.map(b => b[0]) }); } catch (e) { return null; }
}

async function shareW_(req, env) {
  // A list as friends see it: the summary, when it was updated, and what's new since the update before
  const shown = row => { const summary = JSON.parse(row.data); return { code: row.code, summary, updated: row.updated, since: sharedSince_(summary, row.prev) }; };
  if (req.op === 'get') {
    const row = await env.DB.prepare('SELECT code, data, updated, prev FROM shares WHERE code = ?1').bind(req.code).first();
    return row ? Object.assign({ ok: true }, shown(row))
      : { ok: false, error: 'not-found', message: 'No list is shared under that code (it may have been deleted).' };
  }
  if (req.op === 'many') {
    const marks = req.codes.map((_, k) => '?' + (k + 1)).join(',');
    const rows = (await env.DB.prepare('SELECT code, data, updated, prev FROM shares WHERE code IN (' + marks + ')').bind(...req.codes).all()).results || [];
    const found = new Map(rows.map(r => [r.code, shown(r)]));
    return { ok: true, lists: req.codes.map(code => found.get(code) || { code, error: 'not-found' }) };
  }
  const owned = async () => {
    const row = await env.DB.prepare('SELECT keyhash, data, updated FROM shares WHERE code = ?1').bind(req.code).first();
    if (!row) return { problem: { ok: false, error: 'not-found', message: 'No list is shared under that code.' } };
    if (row.keyhash !== await keyHash_(req.editKey)) return { problem: { ok: false, error: 'not-allowed', message: 'That edit key doesn\'t match this code.' } };
    return { row };
  };
  if (req.op === 'mine') {
    // Your own code, or, if you've changed it since this device last looked, the code it moved to
    let code = req.code, row = await env.DB.prepare('SELECT keyhash FROM shares WHERE code = ?1').bind(code).first();
    if (!row) {
      const to = await env.DB.prepare('SELECT code FROM moved WHERE old = ?1').bind(code).first();
      if (to) { code = to.code; row = await env.DB.prepare('SELECT keyhash FROM shares WHERE code = ?1').bind(code).first(); }
    }
    if (!row) return { ok: false, error: 'not-found', message: 'No list is shared under that code.' };
    if (row.keyhash !== await keyHash_(req.editKey)) return { ok: false, error: 'not-allowed', message: 'That edit key doesn\'t match this code.' };
    const kept = await env.DB.prepare('SELECT data, updated FROM kept WHERE code = ?1').bind(code).first();
    const file = await env.DB.prepare('SELECT mark FROM files WHERE code = ?1').bind(code).first();
    return Object.assign({ ok: true, code, mine: kept ? JSON.parse(kept.data) : null, updated: kept ? kept.updated : 0 }, file ? { fileMark: file.mark } : {});
  }
  if (req.op === 'keep') {
    const o = await owned();
    if (o.problem) return o.problem;
    if (!(await takeW_(env, 'KEEP_', LYREBIRD.SHARE_CAP * 10))) return { ok: false, error: 'limit', message: 'Please try again tomorrow.' };
    const now = Date.now(), mine = req.mine;
    // The Hide's notebook is put together with what's kept, never replaced: two devices sending at once (one that read
    // what was kept just before the other sent) would otherwise lose one's birds. Days and birds are only ever added
    const had = await env.DB.prepare('SELECT data FROM kept WHERE code = ?1').bind(req.code).first();
    const was = had && ((JSON.parse(had.data).games || {}).hide || null);
    if (was && was.days) {
      const now_ = (mine.games && mine.games.hide) || {}, days = HideNotebook.combine(was.days, now_.days || {});
      const last = Object.keys(days).sort().slice(-1000), seat = now_.seat || was.seat;
      mine.games = Object.assign({}, mine.games, { hide: Object.assign({ days: Object.fromEntries(last.map(d => [d, days[d]])) }, seat ? { seat } : {}) });
    }
    await env.DB.prepare('INSERT INTO kept (code, data, updated) VALUES (?1, ?2, ?3) ON CONFLICT(code) DO UPDATE SET data = ?2, updated = ?3').bind(req.code, JSON.stringify(mine), now).run();
    return { ok: true, updated: now };
  }
  if (req.op === 'file') {
    // Your own eBird file, sealed: kept (unless what's kept is newer), or fetched for another of your devices
    const o = await owned();
    if (o.problem) return o.problem;
    const had = await env.DB.prepare('SELECT data, mark, updated FROM files WHERE code = ?1').bind(req.code).first();
    if (req.data == null) return had ? { ok: true, data: had.data, mark: had.mark, updated: had.updated } : { ok: false, error: 'not-found', message: 'No list is kept for your devices yet.' };
    if (had && had.mark > req.mark) return { ok: true, kept: false, mark: had.mark, message: 'A newer list is already kept.' };
    if (!(await takeW_(env, 'FILE_', LYREBIRD.SHARE_CAP * 3))) return { ok: false, error: 'limit', message: 'Please try again tomorrow.' };
    const now = Date.now();
    await env.DB.prepare('INSERT INTO files (code, data, mark, updated) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(code) DO UPDATE SET data = ?2, mark = ?3, updated = ?4').bind(req.code, req.data, req.mark, now).run();
    return { ok: true, kept: true, mark: req.mark, updated: now };
  }
  if (req.op === 'patch') {
    const o = await owned();
    if (o.problem) return o.problem;
    const data = JSON.parse(o.row.data);
    if (req.wants) data.wants = req.wants;
    if (req.look) data.look = req.look;
    await env.DB.prepare('UPDATE shares SET data = ?1 WHERE code = ?2').bind(JSON.stringify(data), req.code).run();
    return { ok: true };
  }
  if (req.op === 'quiz') {
    const o = await owned();
    if (o.problem) return o.problem;
    if (req.id) {
      // Changing who a quiz challenges (it stays the same quiz)
      const had = await env.DB.prepare('SELECT data FROM quizzes WHERE code = ?1 AND id = ?2').bind(req.code, req.id).first();
      if (!had) return { ok: false, error: 'not-found', message: 'That quiz isn\'t kept any more.' };
      const data = Object.assign(JSON.parse(had.data), req.quiz.to ? { to: req.quiz.to } : {});
      await env.DB.prepare('UPDATE quizzes SET data = ?1 WHERE code = ?2 AND id = ?3').bind(JSON.stringify(data), req.code, req.id).run();
      return { ok: true, id: req.id };
    }
    if (!(await takeW_(env, 'QUIZ_', LYREBIRD.QUIZ_CAP))) return { ok: false, error: 'limit', message: 'Please try again tomorrow.' };
    const id = [...crypto.getRandomValues(new Uint8Array(8))].map(b => SHARE_LETTERS_[b % 32]).join(''), now = Date.now();
    await env.DB.prepare('INSERT OR REPLACE INTO quizzes (code, id, data, at) VALUES (?1, ?2, ?3, ?4)').bind(req.code, id, JSON.stringify(req.quiz), now).run();
    // Only the latest few are kept
    await quizScoresKept_(env, [req.code]);                          // its score is kept for good, before only the latest few stay whole
    await env.DB.prepare('DELETE FROM quizzes WHERE code = ?1 AND id NOT IN (SELECT id FROM quizzes WHERE code = ?1 ORDER BY at DESC LIMIT ?2)').bind(req.code, LYREBIRD.QUIZ_KEEP).run();
    return { ok: true, id, at: now };
  }
  if (req.op === 'flyway') {
    const o = await owned();
    if (o.problem) return o.problem;
    if (!(await takeW_(env, 'FLY_', LYREBIRD.QUIZ_CAP))) return { ok: false, error: 'limit', message: 'Please try again tomorrow.' };
    const now = Date.now();
    await env.DB.prepare('INSERT OR IGNORE INTO flyway (code, day, seconds, hints, board, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(req.code, req.day, req.seconds, req.hints, req.board, now).run();
    return { ok: true };
  }
  if (req.op === 'score') {
    const o = await owned();
    if (o.problem) return o.problem;
    if (!(await takeW_(env, 'SCORE_', LYREBIRD.QUIZ_CAP))) return { ok: false, error: 'limit', message: 'Please try again tomorrow.' };
    const now = Date.now();
    if (req.game === 'hide') {
      // The Hide: that day's watch (a: named, b: the vagrant found or not, bird: scarce.rare) and the notebook so far (day '': a: different
      // birds, b: watches, bird: scarce.rare.vagrants). Only numbers, never which birds. Each replaces the last (the watch is written as it goes)
      const put = 'INSERT INTO scores (code, game, day, a, b, bird, at) VALUES (?1, \'hide\', ?2, ?3, ?4, ?5, ?6) ON CONFLICT (code, game, day) DO UPDATE SET a = excluded.a, b = excluded.b, bird = excluded.bird, at = excluded.at';
      const t = req.today, k = req.book;
      if (t) await env.DB.prepare(put).bind(req.code, req.day, t.named, t.vagrant, t.scarce + '.' + t.rare, now).run();      // (none on a day not yet watched)
      await env.DB.prepare(put).bind(req.code, '', k.species, k.watches, k.scarce + '.' + k.rare + '.' + k.vagrants, now).run();
    } else if (req.game === 'giss') {
      // A day's GISS: points (a) and seconds (b); only the first finish counts
      await env.DB.prepare('INSERT OR IGNORE INTO scores (code, game, day, a, b, bird, at) VALUES (?1, \'giss\', ?2, ?3, ?4, \'\', ?5)').bind(req.code, req.day, req.points, req.seconds, now).run();
    } else if (req.game === 'notes') {
      // Only the first finish of a day counts
      await env.DB.prepare('INSERT OR IGNORE INTO scores (code, game, day, a, b, bird, at) VALUES (?1, \'notes\', ?2, ?3, ?4, ?5, ?6)').bind(req.code, req.day, req.clues, req.seconds, req.bird, now).run();
    } else {
      // A best streak only ever goes up: the best ever (day ''), and, with a day, that day's best
      const best = 'INSERT INTO scores (code, game, day, a, b, bird, at) VALUES (?1, \'sizes\', ?2, ?3, 0, \'\', ?4) ON CONFLICT (code, game, day) DO UPDATE SET a = MAX(a, excluded.a), at = excluded.at';
      await env.DB.prepare(best).bind(req.code, '', req.best, now).run();
      if (req.day) {
        await env.DB.prepare(best).bind(req.code, req.day, req.today, now).run();
      }
    }
    return { ok: true };
  }
  if (req.op === 'scores' && req.game === 'hide') {
    // Each one's watch that day and their notebook (either may be missing)
    const marks = req.codes.map((_, k) => '?' + (k + 2)).join(',');
    const rows = (await env.DB.prepare('SELECT code, day, a, b, bird FROM scores WHERE game = \'hide\' AND day IN (?1, \'\') AND code IN (' + marks + ')').bind(req.day, ...req.codes).all()).results || [];
    const by = {};
    for (const r of rows) {
      const n = String(r.bird).split('.').map(Number), one = by[r.code] || (by[r.code] = { code: r.code });
      if (r.day) one.today = { named: r.a, scarce: n[0] || 0, rare: n[1] || 0, vagrant: r.b };
      else one.book = { species: r.a, scarce: n[0] || 0, rare: n[1] || 0, vagrants: n[2] || 0, watches: r.b };
    }
    // And from each one's notebook as their devices keep it here (only numbers leave it), for anyone whose Hide hasn't sent a
    // score yet, or whose notebook has moved on since: so friends show up once Life List has synced, not only after opening the Hide
    const kept = (await env.DB.prepare('SELECT code, data FROM kept WHERE code IN (' + marks.replace(/\?(\d+)/g, (_, n) => '?' + (n - 1)) + ')').bind(...req.codes).all()).results || [];
    for (const r of kept) {
      const days = ((JSON.parse(r.data).games || {}).hide || {}).days;
      if (!days || !Object.keys(days).length) continue;
      const s = HideNotebook.standing({ days }, HIDE_BIRDS_, req.day), one = by[r.code] || (by[r.code] = { code: r.code });
      if (!one.book || s.book.species > one.book.species || (s.book.species === one.book.species && s.book.watches > one.book.watches)) one.book = s.book;
      if (s.today && (!one.today || s.today.named > one.today.named)) one.today = s.today;
    }
    return { ok: true, game: 'hide', day: req.day, results: Object.values(by) };
  }
  if (req.op === 'scores') {
    const marks = req.codes.map((_, k) => '?' + (k + 3)).join(',');
    const rows = (await env.DB.prepare('SELECT code, a, b, bird FROM scores WHERE game = ?1 AND day = ?2 AND code IN (' + marks + ')').bind(req.game, req.day || '', ...req.codes).all()).results || [];
    return { ok: true, game: req.game, ...(req.day ? { day: req.day } : {}), results: rows.map(r => (req.game === 'notes' ? { code: r.code, clues: r.a, seconds: r.b, bird: r.bird } : req.game === 'giss' ? { code: r.code, points: r.a, seconds: r.b } : { code: r.code, best: r.a })) };
  }
  if (req.op === 'totals') return { ok: true, game: req.game, results: await gameTotals_(env, req.game, req.day, req.codes) };
  if (req.op === 'flyways') {
    const marks = req.codes.map((_, k) => '?' + (k + 2)).join(',');
    const rows = (await env.DB.prepare('SELECT code, seconds, hints, board FROM flyway WHERE day = ?1 AND code IN (' + marks + ')').bind(req.day, ...req.codes).all()).results || [];
    return { ok: true, day: req.day, results: rows.map(r => ({ code: r.code, seconds: r.seconds, hints: r.hints, board: r.board })) };
  }
  if (req.op === 'quizzes') {
    const marks = req.codes.map((_, k) => '?' + (k + 1)).join(',');
    const rows = (await env.DB.prepare('SELECT code, id, data, at FROM quizzes WHERE code IN (' + marks + ') ORDER BY at DESC').bind(...req.codes).all()).results || [];
    return { ok: true, quizzes: rows.map(r => ({ code: r.code, id: r.id, at: r.at, quiz: JSON.parse(r.data) })) };
  }
  if (req.op === 'follow') {
    // Only the owner of `from` (their edit key) can say they've added someone, and both lists must exist
    const me = await env.DB.prepare('SELECT keyhash FROM shares WHERE code = ?1').bind(req.from).first();
    if (!me || me.keyhash !== await keyHash_(req.editKey)) return { ok: false, error: 'not-allowed', message: 'That edit key doesn\'t match your code.' };
    if (!(await env.DB.prepare('SELECT code FROM shares WHERE code = ?1').bind(req.code).first())) return { ok: false, error: 'not-found', message: 'No list is shared under that code.' };
    if (!(await takeW_(env, 'FOLLOW_', LYREBIRD.FOLLOW_CAP))) return { ok: false, error: 'limit', message: 'Please try again tomorrow.' };
    await env.DB.prepare('INSERT OR IGNORE INTO follows (target, follower, at) VALUES (?1, ?2, ?3)').bind(req.code, req.from, Date.now()).run();
    return { ok: true };
  }
  if (req.op === 'followers') {
    const o = await owned();
    if (o.problem) return o.problem;
    // Who has added you (whose lists still exist), each told once; and notes older than a year go
    const rows = (await env.DB.prepare('SELECT f.follower AS code FROM follows f JOIN shares s ON s.code = f.follower WHERE f.target = ?1 ORDER BY f.at').bind(req.code).all()).results || [];
    await env.DB.prepare('DELETE FROM follows WHERE target = ?1 OR at < ?2').bind(req.code, Date.now() - LYREBIRD.SHARE_DAYS * 86400000).run();
    return { ok: true, codes: rows.map(r => r.code) };
  }
  if (req.op === 'recode') {
    const o = await owned();
    if (o.problem) return o.problem;
    if (!(await takeW_(env, 'SHARE_', LYREBIRD.SHARE_CAP))) {
      return { ok: false, error: 'limit', message: 'Sharing has reached its limit for today. Please try again tomorrow.' };
    }
    for (let tries = 0; tries < 5; tries++) {
      const code = shareCode_(crypto.getRandomValues(new Uint8Array(10)), req.word);
      // The whole row moves (list, edit key fingerprint, when, and what's new), then the old code goes
      const moved = await env.DB.prepare('INSERT OR IGNORE INTO shares (code, data, keyhash, updated, prev) SELECT ?1, data, keyhash, updated, prev FROM shares WHERE code = ?2 RETURNING code')
        .bind(code, req.code).first();
      if (moved) {
        await env.DB.prepare('DELETE FROM shares WHERE code = ?1').bind(req.code).run();
        // Anyone waiting to be added back (or to add you back) follows you to the new code
        await env.DB.prepare('UPDATE OR IGNORE follows SET target = ?1 WHERE target = ?2').bind(code, req.code).run();
        await env.DB.prepare('UPDATE OR IGNORE follows SET follower = ?1 WHERE follower = ?2').bind(code, req.code).run();
        // Your friends and settings come too, and other devices with the old code are pointed to the new one
        await env.DB.prepare('UPDATE OR IGNORE kept SET code = ?1 WHERE code = ?2').bind(code, req.code).run();
        await env.DB.prepare('UPDATE OR IGNORE files SET code = ?1 WHERE code = ?2').bind(code, req.code).run();
        await env.DB.prepare('UPDATE quizzes SET code = ?1 WHERE code = ?2').bind(code, req.code).run();
        await env.DB.prepare('UPDATE OR IGNORE flyway SET code = ?1 WHERE code = ?2').bind(code, req.code).run();
        await env.DB.prepare('UPDATE OR IGNORE scores SET code = ?1 WHERE code = ?2').bind(code, req.code).run();
        await env.DB.prepare('UPDATE moved SET code = ?1 WHERE code = ?2').bind(code, req.code).run();
        await env.DB.prepare('INSERT OR REPLACE INTO moved (old, code, at) VALUES (?1, ?2, ?3)').bind(req.code, code, Date.now()).run();
        return { ok: true, code, was: req.code };
      }
    }
    return { ok: false, error: 'unavailable', message: 'A new code couldn\'t be made just now. Please try again.' };
  }
  if (req.op === 'delete') {
    const o = await owned();
    if (o.problem) return o.problem;
    await env.DB.prepare('DELETE FROM shares WHERE code = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM follows WHERE target = ?1 OR follower = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM kept WHERE code = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM files WHERE code = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM quizzes WHERE code = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM flyway WHERE code = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM scores WHERE code = ?1').bind(req.code).run();
    await env.DB.prepare('DELETE FROM moved WHERE code = ?1').bind(req.code).run();
    return { ok: true, code: req.code, deleted: true };
  }
  // put
  if (!(await takeW_(env, 'SHARE_', LYREBIRD.SHARE_CAP))) {
    return { ok: false, error: 'limit', message: 'Sharing has reached its limit for today. Please try again tomorrow.' };
  }
  const now = Date.now(), data = JSON.stringify(req.summary);
  await env.DB.prepare('DELETE FROM shares WHERE updated < ?1').bind(now - LYREBIRD.SHARE_DAYS * 86400000).run();
  if (req.code) {
    const o = await owned();
    if (o.problem) return o.problem;
    await env.DB.prepare('UPDATE shares SET data = ?1, updated = ?2, prev = ?3 WHERE code = ?4').bind(data, now, prevKeys_(o.row), req.code).run();
    return { ok: true, code: req.code, updated: now };
  }
  const editKey = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const keyhash = await keyHash_(editKey);
  for (let tries = 0; tries < 5; tries++) {                    // a new code, retried in the (very) unlikely event it's taken
    const code = shareCode_(crypto.getRandomValues(new Uint8Array(10)), req.word);
    const made = await env.DB.prepare('INSERT OR IGNORE INTO shares (code, data, keyhash, updated) VALUES (?1, ?2, ?3, ?4) RETURNING code')
      .bind(code, data, keyhash, now).first();
    if (made) return { ok: true, code, editKey, updated: now };
  }
  return { ok: false, error: 'unavailable', message: 'A code couldn\'t be made just now. Please try again.' };
}

/** Each kept quiz's score (named right, asked) noted in scores, where it stays once the quiz itself is let go. */
async function quizScoresKept_(env, codes) {
  const marks = codes.map((_, k) => '?' + (k + 1)).join(',');
  await env.DB.prepare('INSERT OR IGNORE INTO scores (code, game, day, a, b, bird, at) SELECT code, \'quiz\', id, json_extract(data, \'$.score\'), json_array_length(data, \'$.birds\'), \'\', at ' +
    'FROM quizzes WHERE code IN (' + marks + ')').bind(...codes).run();
}

/**
 * All time at one game, for these codes: how many played, the figures added up, the time taken (a game counts an hour at
 * most: before 8 December the clock ran all day), and the days won among these codes (finished days two or more played;
 * a tie is a win for both).
 */
async function gameTotals_(env, game, today, codes) {
  if (game === 'quiz') {
    await quizScoresKept_(env, codes);
    const marks = codes.map((_, k) => '?' + (k + 1)).join(',');
    const rows = (await env.DB.prepare('SELECT code, COUNT(*) AS n, SUM(a) AS a, SUM(b) AS b FROM scores WHERE game = \'quiz\' AND code IN (' + marks + ') GROUP BY code').bind(...codes).all()).results || [];
    return rows.map(r => ({ code: r.code, games: r.n, right: r.a, asked: r.b }));
  }
  // One row a day for each person: a and b as kept, and what decides the day (fewest hints or tries, most points, longest streak; then the time)
  const marks = codes.map((_, k) => '?' + (k + 2)).join(',');
  const days = game === 'flyway' ? 'SELECT code, day, board AS bird, hints AS a, seconds AS b FROM flyway WHERE code IN (' + marks + ')'
    : 'SELECT code, day, bird, a, b FROM scores WHERE game = \'' + game + '\' AND day != \'\' AND code IN (' + marks + ')';
  const order = game === 'flyway' || game === 'notes' ? 'a, b' : 'a DESC, b';
  const rows = (await env.DB.prepare('SELECT code, COUNT(*) AS n, SUM(a) AS a, SUM(MIN(b, 3600)) AS b, MIN(a) AS low, MAX(a) AS high, SUM(place = 1 AND people > 1 AND day < ?1) AS wins FROM (' +
    'SELECT *, RANK() OVER (PARTITION BY day, bird ORDER BY ' + order + ') AS place, COUNT(*) OVER (PARTITION BY day, bird) AS people FROM (' + days + ')) GROUP BY code').bind(today, ...codes).all()).results || [];
  const out = rows.map(r => ({ code: r.code, games: r.n, total: r.a, seconds: r.b, low: r.low, high: r.high, wins: r.wins }));
  if (game !== 'sizes') return out;
  // Pecking Order's best ever is kept on its own (it's older than the daily ones)
  const best = (await env.DB.prepare('SELECT code, a FROM scores WHERE game = \'sizes\' AND day = \'\' AND code IN (' + codes.map((_, k) => '?' + (k + 1)).join(',') + ')').bind(...codes).all()).results || [];
  return best.map(x => Object.assign({ games: 0, total: 0, seconds: 0, low: 0, wins: 0 }, out.find(r => r.code === x.code), { code: x.code, high: x.a }));
}
