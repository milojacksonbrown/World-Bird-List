// Tests for Lyrebird on Cloudflare Workers (worker/main.js, bundled into worker/dist/lyrebird.js).
// The Worker's storage (D1) is played by Node's own SQLite, so the real SQL is tested, and the
// network by a fake fetch: no Cloudflare account, internet or real key needed.
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { DatabaseSync } = require('node:sqlite');
const { bundle, OUT } = require('../tools/build-worker');

const KEYS = { GROQ_API_KEY: 'TEST-GROQ-not-real', GEMINI_API_KEY: 'TEST-GEMINI-not-real', EBIRD_API_KEY: 'TEST-EBIRD-not-real' };
const SITE = 'https://milojacksonbrown.github.io';

/** D1's interface (prepare → bind → first / run / all), on an in-memory SQLite database. */
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) || null,
    run: async () => db.prepare(sql).run(...args),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return { prepare: sql => stmt(sql), db };
}

/**
 * A fresh Worker, its storage, and a fake network. replies: what the AI and eBird answer, in order:
 * [httpCode, body] for each AI call; ebird: [httpCode, list].
 */
async function setup({ ai = [[200, { status: 'query', reason: 'Owls', table: 'species', filters: [], sortField: '', sortDir: '' }]], ebird = [200, []], env = {} } = {}) {
  const calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (/api\.ebird\.org/.test(url)) return new Response(JSON.stringify(ebird[1]), { status: ebird[0] });
    const [code, body] = ai[Math.min(calls.filter(c => !/ebird/.test(c.url)).length - 1, ai.length - 1)];
    const groq = /groq/.test(url);
    const text = code !== 200 ? JSON.stringify(body) : groq ? JSON.stringify({ choices: [{ message: { content: JSON.stringify(body) } }] })
      : JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] });
    return new Response(text, { status: code });
  };
  // A fresh copy of the module each time (its "tables ready" note starts empty)
  const mod = await import(pathToFileURL(OUT).href + '?t=' + Math.random());
  const DB = fakeD1();
  const fullEnv = Object.assign({ DB }, KEYS, env);
  const send = async (method, body, origin = SITE) => {
    const headers = origin ? { Origin: origin } : {};
    const res = await mod.default.fetch(new Request('https://lyrebird.example.workers.dev/', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), fullEnv);
    return { res, json: res.headers.get('Content-Type') === 'application/json' ? await res.json() : null };
  };
  const post = async body => (await send('POST', body)).json;
  return { post, send, calls, DB };
}

test('the bundle is up to date with the shared code and worker/main.js (else run: node tools/build-worker.js)', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), bundle());
});

test('opening the address shows it is running, without revealing any key', async () => {
  const { send } = await setup();
  const { res, json } = await send('GET');
  assert.equal(json.ok, true);
  assert.equal(json.host, 'Cloudflare Worker');
  assert.deepEqual(json.actions, ['nameFix', 'query', 'recent', 'story', 'hotspots', 'share', 'plan', 'species']);
  assert.equal(json.usedToday, 0);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.ok(!JSON.stringify(json).includes('TEST-'));
});

test('only the site (or no page at all) may use it; the browser\'s pre-check is answered', async () => {
  const { send } = await setup();
  assert.equal((await send('POST', { action: 'query', question: 'Owls?' }, 'https://evil.example')).res.status, 403);
  assert.equal((await send('POST', { action: 'query', question: 'Owls?' }, '')).json.ok, true);
  const pre = await send('OPTIONS', undefined);
  assert.equal(pre.res.status, 204);
  assert.match(pre.res.headers.get('Access-Control-Allow-Methods'), /POST/);
});

test('a question: Groq first, the key in a header, only the question sent, and the same checked reply as Apps Script', async () => {
  const { post, calls } = await setup();
  const r = await post({ action: 'query', question: 'Which owls have I seen?', location: 'my garden' });
  assert.equal(r.status, 'query');
  assert.equal(r.model, 'groq:openai/gpt-oss-120b');
  assert.equal(r.backup, false);
  assert.equal(r.query.table, 'species');
  assert.match(calls[0].url, /api\.groq\.com/);
  assert.ok(!calls[0].url.includes('TEST-'));
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer TEST-GROQ-not-real');
  assert.match(calls[0].opts.body, /Which owls have I seen/);
  assert.ok(!/garden/.test(calls[0].opts.body));
});

test('the same question again that day comes from memory: no AI call, nothing counted', async () => {
  const { post, calls, send } = await setup();
  await post({ action: 'query', question: 'Which owls have I seen?' });
  const again = await post({ action: 'query', question: '  which OWLS have I seen? ' });
  assert.equal(again.cached, true);
  assert.equal(calls.length, 1);
  assert.equal((await send('GET')).json.usedToday, 1);
});

test('a query outside the allowed tables is refused, as in Apps Script, and not remembered', async () => {
  const { post, calls } = await setup({ ai: [[200, { status: 'query', reason: '', table: 'species', filters: [{ field: 'email', op: 'eq', value: 'x' }] }]] });
  assert.equal((await post({ action: 'query', question: 'Everything' })).status, 'invalid');
  await post({ action: 'query', question: 'Everything' });
  assert.equal(calls.length, 2);
});

test('when Groq fails, Gemini answers through the same checks, and says it was the backup', async () => {
  const { post, calls } = await setup({ ai: [[503, { error: { message: 'busy' } }], [200, { status: 'query', reason: 'Owls', table: 'species', filters: [] }]] });
  const r = await post({ action: 'query', question: 'Owls?' });
  assert.equal(r.status, 'query');
  assert.equal(r.model, 'gemini-3-flash-preview');
  assert.equal(r.backup, true);
  assert.equal(calls[1].opts.headers['x-goog-api-key'], 'TEST-GEMINI-not-real');
});

test('when both fail, the reply explains both, in Apps Script\'s words, without a key', async () => {
  const { post } = await setup({ ai: [[429, {}], [500, { error: { message: 'Internal error' } }]] });
  const r = await post({ action: 'query', question: 'Owls?' });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'ai-unavailable');
  assert.match(r.message, /groq:openai\/gpt-oss-120b: Groq free-tier limit reached.*then gemini-3-flash-preview: Gemini error 500: Internal error/);
  assert.ok(!r.message.includes('TEST-'));
});

test('name fixes: the AI must pick from the shortlist', async () => {
  const shortlist = [{ sci: 'Corvus corone', common: 'Carrion Crow' }, { sci: 'Corvus corax', common: 'Common Raven' }];
  const ok = await (await setup({ ai: [[200, { choice: 1, reason: 'Hooded Crow is part of Carrion Crow here' }]] }))
    .post({ action: 'nameFix', ebird: { sci: 'Corvus cornix', common: 'Hooded Crow' }, shortlist });
  assert.equal(ok.status, 'pick');
  assert.equal(ok.choice, 1);
  const bad = await (await setup({ ai: [[200, { choice: 7, reason: 'made up' }]] }))
    .post({ action: 'nameFix', ebird: { sci: 'Corvus cornix', common: 'Hooded Crow' }, shortlist });
  assert.equal(bad.status, 'invalid');
});

test('bad requests are refused before any AI call', async () => {
  const { post, calls, send } = await setup();
  assert.equal((await post({ action: 'deleteEverything' })).error, 'bad-request');
  assert.equal((await post({ action: 'query', question: 'x'.repeat(301) })).error, 'bad-request');
  const notJson = await send('POST', undefined);
  assert.equal(notJson.json.error, 'bad-request');
  assert.equal(calls.length, 0);
});

test('the daily cap stops calls before the AI is asked, and one SQL step counts', async () => {
  const { post, calls, DB } = await setup();
  const day = new Date().toISOString().slice(0, 10);
  DB.db.exec('CREATE TABLE IF NOT EXISTS counts (name TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (name, day))');
  DB.db.prepare('INSERT INTO counts VALUES (?, ?, ?)').run('USED_', day, 200);
  const r = await post({ action: 'query', question: 'Owls?' });
  assert.equal(r.error, 'limit');
  assert.equal(calls.length, 0);
});

test('a new day tidies away old counts and forgotten answers, never anything else', async () => {
  const { post, DB } = await setup();
  await post({ action: 'query', question: 'Warm-up' });          // makes the tables
  DB.db.prepare('INSERT INTO counts VALUES (?, ?, ?)').run('USED_', '2020-01-01', 5);
  DB.db.prepare('INSERT INTO memo VALUES (?, ?, ?)').run('old', '{}', 1);
  DB.db.prepare('DELETE FROM counts WHERE day >= ?').run('2021-01-01');   // as if today's first call
  await post({ action: 'query', question: 'First of the day' });
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM counts WHERE day = ?').get('2020-01-01').n, 0);
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM memo WHERE key = ?').get('old').n, 0);
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM memo').get().n, 2);   // today's answers kept
});

test('Explore: one entry per species, birders\' own places marked personal, the key in a header, remembered for an hour', async () => {
  const sightings = [
    { speciesCode: 'eurrob1', obsDt: '2026-11-17 08:00', locName: 'Minsmere RSPB', locId: 'L123456', lat: 52.2471834, lng: 1.6203912 },
    { speciesCode: 'eurrob1', obsDt: '2026-11-16 08:00', locName: 'Elsewhere' },
    { speciesCode: 'blutit', obsDt: '2026-11-15', locName: '12 Acacia Avenue', locId: 'L999999', lat: 52.1, lng: 1.4, locationPrivate: true },
  ];
  const { post, calls } = await setup({ ebird: [200, sightings] });
  const r = await post({ action: 'recent', region: 'GB-ENG-SUF' });
  assert.deepEqual(r.species, [{ code: 'eurrob1', date: '2026-11-17', loc: 'Minsmere RSPB', lat: 52.2472, lng: 1.6204, hotspot: 'L123456' }, { code: 'blutit', date: '2026-11-15', loc: '12 Acacia Avenue', lat: 52.1, lng: 1.4, personal: true }]);
  assert.equal(calls[0].opts.headers['X-eBirdApiToken'], 'TEST-EBIRD-not-real');
  assert.ok(!calls[0].url.includes('TEST-'));
  await post({ action: 'recent', region: 'GB-ENG-SUF' });
  assert.equal(calls.length, 1);                                  // the second came from memory
  assert.equal((await post({ action: 'recent', region: 'not a region' })).error, 'bad-request');
});

test('Explore\'s hotspots: the same short rows as Apps Script, remembered for a day', async () => {
  const { post, calls } = await setup({ ebird: [200, [{ locId: 'L11', locName: 'Minsmere RSPB', lat: 52.2471834, lng: 1.6203912, numSpeciesAllTime: 270, subnational2Code: 'GB-ENG-SFK' }]] });
  const r = await post({ action: 'hotspots', region: 'GB-ENG-SFK' });
  assert.deepEqual(r.hotspots, [['L11', 'Minsmere RSPB', 52.2472, 1.6204, 270, 'GB-ENG-SFK']]);
  assert.equal(calls[0].url, 'https://api.ebird.org/v2/ref/hotspot/GB-ENG-SFK?fmt=json');
  await post({ action: 'hotspots', region: 'GB-ENG-SFK' });
  assert.equal(calls.length, 1);
});

test('the write-up: refused once, the AI is asked again with the reason, as in Apps Script', async () => {
  const outing = { when: 'Saturday 9 May 2026', places: ['Greater Bendigo', 'Melbourne'], species: 91, stops: 18, days: 1, liferCount: 15,
    lifers: ['Red-capped Robin'], birds: [], kmOnFoot: 16, kmBetween: 353, best: { place: 'Crusoe Reservoir', species: 46 } };
  const { post, calls } = await setup({ ai: [[200, { story: 'Your best stop was Crusade Reservoir, with 46 species.' }], [200, { story: 'Your best stop was Crusoe Reservoir, with 46 species.' }]] });
  const r = await post({ action: 'story', outing });
  assert.equal(r.status, 'story');
  assert.equal(calls.length, 2);
  assert.ok(!('problem' in r));
  assert.match(String(calls[1].opts.body), /Your last attempt was refused because it wrote/);
});

test('Explore: no eBird key, and eBird errors, are explained', async () => {
  assert.equal((await (await setup({ env: { EBIRD_API_KEY: '' } })).post({ action: 'recent', region: 'GB' })).error, 'not-configured');
  assert.equal((await (await setup({ ebird: [503, []] })).post({ action: 'recent', region: 'GB' })).error, 'ebird-unavailable');
});

test('shared lists: a code to give friends and an edit key to keep; read by code, changed only with the key', async () => {
  const { post, DB } = await setup();
  const summary = { name: 'Milo', made: '2026-11-28', totals: { families: 2, countries: 1 }, birds: [['eurrob1', '2025-01-02', 'GB'], ['mutswa', '', '']] };
  const made = await post({ action: 'share', op: 'put', summary });
  assert.equal(made.ok, true);
  assert.match(made.code, /^[A-Z]{3,12}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.match(made.editKey, /^[0-9a-f]{32}$/);
  // Only a fingerprint of the edit key is stored, never the key
  const row = DB.db.prepare('SELECT * FROM shares').get();
  assert.ok(!JSON.stringify(row).includes(made.editKey));
  // Anyone with the code can read it
  const got = await post({ action: 'share', op: 'get', code: made.code });
  assert.deepEqual([got.summary.name, got.summary.totals.species, got.summary.birds.length], ['Milo', 2, 2]);
  // Only the edit key can change it: the old version is kept for "what's new"
  assert.equal((await post({ action: 'share', op: 'put', code: made.code, editKey: '0'.repeat(32), summary })).error, 'not-allowed');
  const newer = { ...summary, birds: summary.birds.concat([['hoocro1', '2026-11-25', 'GB']]) };
  assert.equal((await post({ action: 'share', op: 'put', code: made.code, editKey: made.editKey, summary: newer })).ok, true);
  const after = await post({ action: 'share', op: 'get', code: made.code });
  assert.equal(after.summary.birds.length, 3);
  // What's new since the update before: kept as just the species then, and when
  assert.deepEqual(after.since.added, ['hoocro1']);
  assert.equal(after.since.updated, made.updated);
  assert.deepEqual(Object.keys(JSON.parse(DB.db.prepare('SELECT prev FROM shares').get().prev)).sort(), ['keys', 'updated']);
  assert.equal(got.since, null);                                         // nothing to compare with before an update
  // Deleting needs the key too, and then it's gone
  assert.equal((await post({ action: 'share', op: 'delete', code: made.code, editKey: '0'.repeat(32) })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'delete', code: made.code, editKey: made.editKey })).deleted, true);
  assert.equal((await post({ action: 'share', op: 'get', code: made.code })).error, 'not-found');
});

test('shared lists: an oversized request is refused before it is read', async () => {
  const { send } = await setup();
  const { json } = await send('POST', { action: 'share', op: 'put', summary: { name: 'x', birds: Array(30000).fill(['eurrob1', '2025-01-02', 'GB']) } });
  assert.equal(json.error, 'bad-request');
  assert.match(json.message, /too large/);
});


test('shared lists: several read in one request, in the order asked, missing ones marked', async () => {
  const { post } = await setup();
  const summary = { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] };
  const a = await post({ action: 'share', op: 'put', summary });
  const b = await post({ action: 'share', op: 'put', summary: { ...summary, name: 'B', trip: { from: '2026-04-10', to: '2026-04-14', countries: ['ES'], birds: ['eurrob1', 'hoopoe'] } } });
  const many = await post({ action: 'share', op: 'many', codes: [b.code, 'OWL-0000-0000', a.code] });
  assert.deepEqual(many.lists.map(l => l.summary ? l.summary.name : l.error), ['B', 'not-found', 'A']);
  assert.deepEqual(many.lists[0].summary.trip, { from: '2026-04-10', to: '2026-04-14', countries: ['ES'], birds: ['eurrob1', 'hoopoe'] });
  assert.equal((await post({ action: 'share', op: 'many', codes: [] })).error, 'bad-request');
  assert.equal((await post({ action: 'share', op: 'many', codes: Array(51).fill(a.code) })).error, 'bad-request');
});

test('shared lists: a new code can start with the bird its sharer chose', async () => {
  const { post } = await setup();
  const summary = { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] };
  assert.match((await post({ action: 'share', op: 'put', word: 'KINGFISHER', summary })).code, /^KINGFISHER-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.equal((await post({ action: 'share', op: 'put', word: 'BADGER', summary })).error, 'bad-request');
});

test('shared lists: a list can move to a new code (with its key and what\'s new); the old code stops working', async () => {
  const { post } = await setup();
  const summary = { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] };
  const made = await post({ action: 'share', op: 'put', summary });
  await post({ action: 'share', op: 'put', code: made.code, editKey: made.editKey, summary: { ...summary, birds: summary.birds.concat([['hoopoe', '', 'ES']]) } });
  assert.equal((await post({ action: 'share', op: 'recode', code: made.code, editKey: '0'.repeat(32), word: 'ROBIN' })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'recode', code: made.code, editKey: made.editKey, word: 'BADGER' })).error, 'bad-request');
  const moved = await post({ action: 'share', op: 'recode', code: made.code, editKey: made.editKey, word: 'ROBIN' });
  assert.match(moved.code, /^ROBIN-/);
  assert.equal((await post({ action: 'share', op: 'get', code: made.code })).error, 'not-found');
  const got = await post({ action: 'share', op: 'get', code: moved.code });
  assert.deepEqual([got.summary.birds.length, got.since.added], [2, ['hoopoe']]);
  // The same edit key still updates and deletes it
  assert.equal((await post({ action: 'share', op: 'put', code: moved.code, editKey: made.editKey, summary })).ok, true);
  assert.equal((await post({ action: 'share', op: 'delete', code: moved.code, editKey: made.editKey })).deleted, true);
});

test('shared lists: when someone adds your code, you can add them back (each told once; follows a new code; gone when deleted)', async () => {
  const { post } = await setup();
  const summary = name => ({ name, birds: [['eurrob1', '2025-01-02', 'GB']] });
  const a = await post({ action: 'share', op: 'put', summary: summary('A') }), b = await post({ action: 'share', op: 'put', summary: summary('B') });
  // Only B's own key can say B added A
  assert.equal((await post({ action: 'share', op: 'follow', code: a.code, from: b.code, editKey: a.editKey })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'follow', code: 'OWL-0000-0000', from: b.code, editKey: b.editKey })).error, 'not-found');
  assert.equal((await post({ action: 'share', op: 'follow', code: a.code, from: b.code, editKey: b.editKey })).ok, true);
  assert.equal((await post({ action: 'share', op: 'follow', code: a.code, from: b.code, editKey: b.editKey })).ok, true);   // twice is once
  // Only A can see who added A
  assert.equal((await post({ action: 'share', op: 'followers', code: a.code, editKey: b.editKey })).error, 'not-allowed');
  // B changes code before A looks: A hears the new one
  const b2 = await post({ action: 'share', op: 'recode', code: b.code, editKey: b.editKey, word: 'ROBIN' });
  assert.deepEqual((await post({ action: 'share', op: 'followers', code: a.code, editKey: a.editKey })).codes, [b2.code]);
  assert.deepEqual((await post({ action: 'share', op: 'followers', code: a.code, editKey: a.editKey })).codes, []);         // told once
  // A deleted list leaves no notes behind
  await post({ action: 'share', op: 'follow', code: a.code, from: b2.code, editKey: b.editKey });
  await post({ action: 'share', op: 'delete', code: b2.code, editKey: b.editKey });
  assert.deepEqual((await post({ action: 'share', op: 'followers', code: a.code, editKey: a.editKey })).codes, []);
});

test('your own eBird file, sealed, for your other devices: kept with your edit key, never replaced by an older one, moved with a new code, gone when you stop sharing', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] } });
  const sealed = 'A'.repeat(100) + '==', newer = 'B'.repeat(100);
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey })).error, 'not-found');          // nothing kept yet
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: '0'.repeat(32), data: sealed, mark: '2026-11-27|00004321' })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey, data: sealed, mark: '2026-11-27|00004321' })).kept, true);
  assert.equal((await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).fileMark, '2026-11-27|00004321');   // other devices see there's one
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: '0'.repeat(32) })).error, 'not-allowed');        // only with your edit key
  // An older file isn't kept over a newer one; a newer one is
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey, data: newer, mark: '2026-10-01|00009999' })).kept, false);
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey })).data, sealed);
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey, data: newer, mark: '2026-12-08|00004400' })).kept, true);
  // Not in the expected form: turned away
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey, data: 'not base64!', mark: '2026-12-09|00000001' })).error, 'bad-request');
  assert.equal((await post({ action: 'share', op: 'file', code: a.code, editKey: a.editKey, data: newer, mark: 'yesterday' })).error, 'bad-request');
  // A new code takes it along; stopping sharing deletes it
  const moved = await post({ action: 'share', op: 'recode', code: a.code, editKey: a.editKey, word: 'ROBIN' });
  assert.equal((await post({ action: 'share', op: 'file', code: moved.code, editKey: a.editKey })).data, newer);
  await post({ action: 'share', op: 'delete', code: moved.code, editKey: a.editKey });
  assert.equal((await post({ action: 'share', op: 'file', code: moved.code, editKey: a.editKey })).error, 'not-found');
});

test('your friends and settings: kept with your code, read back only with your edit key, and found after a change of code', async () => {
  const { post, DB } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] } });
  assert.equal((await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine, null);       // nothing kept yet
  const mine = { friends: [{ code: 'OWL-0000-0000', name: 'Ben <b>', seen: 5 }, { code: 'OWL-0000-0000', name: 'twice' }], settings: { name: 'Milo', colour: 'plum', trip: true, secret: 'x' }, changed: 7 };
  assert.equal((await post({ action: 'share', op: 'keep', code: a.code, editKey: '0'.repeat(32), mine })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine })).ok, true);
  assert.equal((await post({ action: 'share', op: 'mine', code: a.code, editKey: '0'.repeat(32) })).error, 'not-allowed');
  const got = await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey });
  assert.deepEqual(got.mine, { friends: [{ code: 'OWL-0000-0000', name: 'Ben b', seen: 5 }], settings: { name: 'Milo', trip: true, names: false, colour: 'plum' }, changed: 7 });
  // Which of a friend's trips you've seen, and updating by itself, are kept too (in their expected form only)
  const more = { friends: [{ code: 'OWL-0000-0000', name: 'Ben', seen: 5, tripSeen: '2026-10-20|2026-10-25' }, { code: 'OWL-1111-1111', name: 'Cy', tripSeen: 'Spain' }],
    settings: { name: 'Milo', autoUpdate: true }, changed: 8 };
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: more });
  const kept = (await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine;
  assert.equal(kept.friends[0].tripSeen, '2026-10-20|2026-10-25');
  assert.equal(kept.friends[1].tripSeen, undefined);
  assert.equal(kept.settings.autoUpdate, true);
  // The day's finished games, for your other devices: finished days only, the latest 7, streaks in their form
  const days = Object.fromEntries(Array.from({ length: 9 }, (_, k) => ['2026-12-0' + (k + 1), { done: true, seconds: k + 1 }]));
  days['2026-12-10'] = { done: false };
  const games = { quiz: { last: '2026-12-08', streak: 2, best: 3, scores: { '2026-12-08': 9, bad: 4 } }, flyway: { days, streak: { last: 'today', streak: 1 } },
    giss: { days: { '2026-12-08': { done: true, big: 'x'.repeat(7000) } } }, chess: { days } };
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: Object.assign({}, mine, { games }) });
  const g = (await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine.games;
  assert.deepEqual(g.quiz, { last: '2026-12-08', streak: 2, best: 3, scores: { '2026-12-08': 9 } });
  assert.deepEqual(Object.keys(g.flyway.days), ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
  assert.equal(g.flyway.streak, undefined);                              // not a streak record: dropped
  assert.deepEqual([g.giss, g.chess], [undefined, undefined]);           // too big; not a game
  // The Hide's notebook and seat: days since it opened, in their expected form only
  const hide = { seat: 'k3j9x2ab', days: { '2026-12-20': { place: 'wetland', birds: ['heron'] }, '2026-12-24': { place: 'forest', birds: ['robin', '<b>', 'robin', 'wren'], tries: { robin: 2, wren: 'x', jay: 1 } },
    '2026-12-25': { place: 'Jungle!', birds: [] } } };
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: Object.assign({}, mine, { games: { hide } }) });
  assert.deepEqual((await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine.games.hide,
    { days: { '2026-12-24': { place: 'forest', birds: ['robin', 'wren'], tries: { robin: 2 } } }, seat: 'k3j9x2ab' });
  // Something not in the expected form is dropped, but the notebook kept before stays: a notebook is only ever added to
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: Object.assign({}, mine, { games: { hide: { seat: 'NO SEAT' } } }) });
  assert.deepEqual((await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine.games.hide,
    { days: { '2026-12-24': { place: 'forest', birds: ['robin', 'wren'], tries: { robin: 2 } } }, seat: 'k3j9x2ab' });
  // Two devices sending at once: the phone read what was kept before the laptop's watch arrived, and sends its own empty day
  // after it. Both are kept: the laptop's birds aren't lost
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: Object.assign({}, mine, { games: { hide: { seat: 'k3j9x2ab', days: { '2026-12-24': { place: 'forest', birds: ['jay'], tries: { jay: 1, robin: 1 } }, '2026-12-25': { place: 'jungle', birds: [] } } } } }) });
  assert.deepEqual((await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine.games.hide,
    { days: { '2026-12-24': { place: 'forest', birds: ['robin', 'wren', 'jay'], tries: { robin: 2, jay: 1 } }, '2026-12-25': { place: 'jungle', birds: [], tries: {} } }, seat: 'k3j9x2ab' });
  // Your name fixes, for your other devices: in their expected form only
  const fixes = { at: 1765000000000, list: [['corvus cornix', 'Corvus cornix'], ['porphyrio melanotus', 'IGNORE'], ['bad', '<b>'], 'nope', ['corvus cornix', 'twice']] };
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: Object.assign({}, mine, { fixes }) });
  assert.deepEqual((await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey })).mine.fixes,
    { at: 1765000000000, list: [['corvus cornix', 'Corvus cornix'], ['porphyrio melanotus', 'IGNORE']] });
  await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine });
  // Friends who have your code never see it
  assert.ok(!JSON.stringify(await post({ action: 'share', op: 'get', code: a.code })).includes('OWL-0000-0000'));
  assert.equal((await post({ action: 'share', op: 'keep', code: a.code, editKey: a.editKey, mine: { friends: [{ code: 'nope' }] } })).error, 'bad-request');
  // A new code: another device asking with the old one is pointed to it, friends and all
  const moved = await post({ action: 'share', op: 'recode', code: a.code, editKey: a.editKey, word: 'ROBIN' });
  const later = await post({ action: 'share', op: 'mine', code: a.code, editKey: a.editKey });
  assert.deepEqual([later.code, later.mine.friends.length], [moved.code, 1]);
  assert.equal((await post({ action: 'share', op: 'mine', code: a.code, editKey: '0'.repeat(32) })).error, 'not-allowed');
  // Deleting takes it all
  await post({ action: 'share', op: 'delete', code: moved.code, editKey: a.editKey });
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM kept').get().n, 0);
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM moved').get().n, 0);
});

test('quizzes: played ones are kept so friends can play the same one; challenges set by their owner; the latest few kept', async () => {
  const { post, DB } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] } });
  const quiz = { by: 'sound', mode: 'choice', level: 'easy', about: 'owls <b>', birds: ['eurrob1', 'hoopoe', 'mutswa', 'eubeat1'],
    options: [['eurrob1', 'hoopoe'], ['hoopoe', 'mutswa'], ['mutswa', 'eurrob1'], ['eubeat1', 'hoopoe']], sounds: ['1', '22', '333', '4444'], score: 3 };
  assert.equal((await post({ action: 'share', op: 'quiz', code: a.code, editKey: '0'.repeat(32), quiz })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'quiz', code: a.code, editKey: a.editKey, quiz: { ...quiz, score: 9 } })).error, 'bad-request');
  assert.equal((await post({ action: 'share', op: 'quiz', code: a.code, editKey: a.editKey, quiz: { ...quiz, sounds: ['x'] } })).error, 'bad-request');
  const saved = await post({ action: 'share', op: 'quiz', code: a.code, editKey: a.editKey, quiz });
  assert.match(saved.id, /^[0-9A-Z]{8}$/);
  // A challenge to a friend, set afterwards
  assert.equal((await post({ action: 'share', op: 'quiz', code: a.code, editKey: a.editKey, id: saved.id, quiz: { ...quiz, to: ['OWL-0000-0000'] } })).ok, true);
  const got = await post({ action: 'share', op: 'quizzes', codes: [a.code, 'OWL-0000-0000'] });
  assert.equal(got.quizzes.length, 1);
  assert.deepEqual([got.quizzes[0].quiz.about, got.quizzes[0].quiz.to, got.quizzes[0].quiz.sounds[3]], ['owls b', ['OWL-0000-0000'], '4444']);
  // Only the latest 20
  for (let k = 0; k < 22; k++) await post({ action: 'share', op: 'quiz', code: a.code, editKey: a.editKey, quiz: { ...quiz, by: 'picture', sounds: undefined } });
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n, 20);
  await post({ action: 'share', op: 'delete', code: a.code, editKey: a.editKey });
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n, 0);
});

test('wants and look: changed on a shared list on their own, by its owner, without sending the list again', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '2025-01-02', 'GB']] } });
  const wants = { bogey: 'Tichodroma muraria', list: ['snoowl1', 'Tichodroma muraria', 'puffin'] };
  assert.equal((await post({ action: 'share', op: 'patch', code: a.code, editKey: '0'.repeat(32), wants })).error, 'not-allowed');
  assert.equal((await post({ action: 'share', op: 'patch', code: a.code, editKey: a.editKey, wants: { list: Array(6).fill('puffin') } })).error, 'bad-request');
  assert.equal((await post({ action: 'share', op: 'patch', code: a.code, editKey: a.editKey, wants, look: { colour: 'teal' } })).ok, true);
  const got = await post({ action: 'share', op: 'get', code: a.code });
  assert.deepEqual(got.summary.wants, { bogey: 'Tichodroma muraria', list: ['snoowl1', 'puffin'] });     // the bogey bird isn't listed twice
  assert.equal(got.summary.look.colour, 'teal');
  assert.equal(got.summary.birds.length, 1);                                                          // the list itself unchanged
});

test('GISS: a day\'s points and time, kept by their owner only, the first finish counting, read back by day', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '', 'GB']] } });
  const send = x => post(Object.assign({ action: 'share', op: 'score', game: 'giss', code: a.code, editKey: a.editKey, day: '2026-12-02' }, x));
  assert.equal((await send({ points: 24, seconds: 80 })).ok, true);
  await send({ points: 30, seconds: 10 });                                          // a second go: not counted
  assert.equal((await send({ points: 31, seconds: 10, day: '2026-12-03' })).error, 'bad-request');
  assert.equal((await post({ action: 'share', op: 'score', game: 'giss', code: a.code, editKey: '0'.repeat(32), day: '2026-12-02', points: 1, seconds: 5 })).error, 'not-allowed');
  const got = await post({ action: 'share', op: 'scores', game: 'giss', day: '2026-12-02', codes: [a.code] });
  assert.deepEqual(got.results.map(r => [r.points, r.seconds]), [[24, 80]]);
  assert.equal((await post({ action: 'share', op: 'scores', game: 'giss', codes: [a.code] })).error, 'bad-request');   // a day is needed
});

test('The Hide: only numbers kept, never which birds; each replaces the last; a friend\'s watch that day and notebook read back', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '', 'GB']] } });
  const b = await post({ action: 'share', op: 'put', summary: { name: 'B', birds: [['eurrob1', '', 'GB']] } });
  const send = (who, x) => post(Object.assign({ action: 'share', op: 'score', game: 'hide', code: who.code, editKey: who.editKey, day: '2026-12-25' }, x));
  const today = (named, scarce, rare, vagrant) => ({ named, scarce, rare, vagrant }), book = (species, scarce, rare, vagrants, watches) => ({ species, scarce, rare, vagrants, watches });
  assert.equal((await send(a, { today: today(6, 1, 0, 0), book: book(20, 3, 1, 1, 2) })).ok, true);
  assert.equal((await send(a, { today: today(12, 2, 1, 1), book: book(25, 4, 2, 2, 2), birds: ['robin'] })).ok, true);   // written as it goes: the latest stands (and no birds are kept)
  await send(b, { today: today(9, 0, 0, 0), book: book(9, 0, 0, 0, 1), day: '2026-12-24' });                             // b played yesterday only
  for (const bad of [{ today: today(17, 0, 0, 0), book: book(20, 0, 0, 0, 1) }, { today: today(5, 6, 0, 0), book: book(20, 0, 0, 0, 1) },
    { today: today(5, 0, 0, 2), book: book(20, 0, 0, 0, 1) }, { today: today(5, 0, 0, 0), book: book(4, 0, 0, 0, 1) },
    { today: today(5, 0, 0, 0), book: book(20, 21, 0, 0, 1) }, { today: today(5, 0, 0, 0), book: book(20, 0, 0, 0, 0) },
    { today: today(5, 0, 0, 0), book: book(20, 0, 0, 0, 1), day: '2026-12-23' }, { today: today(5, 0, 0, 0) }]) assert.equal((await send(a, bad)).error, 'bad-request', JSON.stringify(bad));
  assert.equal((await post({ action: 'share', op: 'score', game: 'hide', code: a.code, editKey: '0'.repeat(32), day: '2026-12-25', today: today(1, 0, 0, 0), book: book(1, 0, 0, 0, 1) })).error, 'not-allowed');
  const got = await post({ action: 'share', op: 'scores', game: 'hide', day: '2026-12-25', codes: [a.code, b.code] });
  const of = code => got.results.find(r => r.code === code);
  assert.deepEqual(of(a.code), { code: a.code, today: today(12, 2, 1, 1), book: book(25, 4, 2, 2, 2) });
  assert.deepEqual(of(b.code), { code: b.code, book: book(9, 0, 0, 0, 1) });                                             // no watch today, but a notebook
  assert.ok(!JSON.stringify(got).includes('robin'));
  // A day not yet watched: the notebook alone (no watch that day)
  assert.equal((await send(b, { book: book(10, 0, 0, 0, 2), day: '2026-12-26' })).ok, true);
  assert.deepEqual((await post({ action: 'share', op: 'scores', game: 'hide', day: '2026-12-26', codes: [b.code] })).results, [{ code: b.code, book: book(10, 0, 0, 0, 2) }]);
  // A friend whose Hide never sent a score, but whose devices keep their notebook here: counted from it, as the game counts
  // (different birds; how many scarce, rare and seen away from home), only numbers coming back
  const c = await post({ action: 'share', op: 'put', summary: { name: 'C', birds: [['eurrob1', '', 'GB']] } });
  const BIRDS = require('../docs/hide/birds.js'), lives = (x, h) => (x.habitats || []).includes(h);
  const scarce = BIRDS.find(x => x.rarity === 'scarce' && lives(x, 'forest')), plain = BIRDS.filter(x => !x.rarity && lives(x, 'forest')), away = BIRDS.find(x => !x.rarity && lives(x, 'coast') && !lives(x, 'forest'));
  const days = { '2026-12-24': { place: 'forest', birds: [plain[0].id, scarce.id], tries: {} }, '2026-12-25': { place: 'forest', birds: [plain[0].id, plain[1].id, away.id], tries: {} } };
  await post({ action: 'share', op: 'keep', code: c.code, editKey: c.editKey, mine: { friends: [], settings: {}, changed: 1, games: { hide: { days } } } });
  const fromKept = (await post({ action: 'share', op: 'scores', game: 'hide', day: '2026-12-25', codes: [c.code] })).results;
  assert.deepEqual(fromKept, [{ code: c.code, book: book(4, 1, 0, 1, 2), today: today(3, 0, 0, 1) }]);
  assert.ok(!JSON.stringify(fromKept).includes(plain[0].id));
});

test('Pecking Order: a best streak for each day as well as the best ever, both only going up, read back by day', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '', 'GB']] } });
  const b = await post({ action: 'share', op: 'put', summary: { name: 'B', birds: [['eurrob1', '', 'GB']] } });
  const send = (who, best, day, today) => post(Object.assign({ action: 'share', op: 'score', game: 'sizes', code: who.code, editKey: who.editKey, best }, day ? { day, today } : {}));
  await send(a, 9, '2026-12-01', 9);
  await send(a, 9, '2026-12-02', 3);                                                    // a new day: today's best starts again
  await send(a, 9, '2026-12-02', 5);
  await send(a, 9, '2026-12-02', 2);                                                    // lower: not kept
  await send(b, 4, '2026-12-02', 4);
  assert.equal((await send(b, 4, '2026-12-02', 6)).error, 'bad-request');               // a day's best can't beat the best ever
  assert.equal((await send(b, 4, 'yesterday', 2)).error, 'bad-request');
  const day = async d => (await post({ action: 'share', op: 'scores', game: 'sizes', day: d, codes: [a.code, b.code] })).results.map(r => [r.code === a.code ? 'A' : 'B', r.best]).sort();
  assert.deepEqual(await day('2026-12-02'), [['A', 5], ['B', 4]]);
  assert.deepEqual(await day('2026-12-01'), [['A', 9]]);
  const ever = (await post({ action: 'share', op: 'scores', game: 'sizes', codes: [a.code, b.code] })).results.map(r => [r.code === a.code ? 'A' : 'B', r.best]).sort();
  assert.deepEqual(ever, [['A', 9], ['B', 4]]);
  await send(a, 7);                                                                     // an older page, with no day: still fine
});

test('Field notes and Bigger or smaller: kept by their owner only, the first finish or the best streak, moved with a new code and gone with the list', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '', 'GB']] } });
  const b = await post({ action: 'share', op: 'put', summary: { name: 'B', birds: [['eurrob1', '', 'GB']] } });
  const notes = (who, x) => post(Object.assign({ action: 'share', op: 'score', game: 'notes', code: who.code, editKey: who.editKey, day: '2026-12-01', bird: 'Aythya affinis' }, x));
  assert.equal((await notes(a, { editKey: '0'.repeat(32), clues: 2, seconds: 60 })).error, 'not-allowed');
  assert.equal((await notes(a, { clues: 3, seconds: 95 })).ok, true);
  await notes(a, { clues: 1, seconds: 5 });                                          // a second finish: not counted
  await notes(b, { clues: 5, seconds: 40 });
  assert.equal((await notes(b, { clues: 0, seconds: 40 })).error, 'bad-request');
  assert.equal((await notes(b, { clues: 2, seconds: 40, bird: '<b>' })).error, 'bad-request');
  const got = await post({ action: 'share', op: 'scores', game: 'notes', day: '2026-12-01', codes: [a.code, b.code] });
  assert.deepEqual(got.results.map(r => [r.code === a.code ? 'A' : 'B', r.clues, r.seconds, r.bird]).sort(), [['A', 3, 95, 'Aythya affinis'], ['B', 5, 40, 'Aythya affinis']]);
  // A best streak only goes up
  const sizes = (who, best) => post({ action: 'share', op: 'score', game: 'sizes', code: who.code, editKey: who.editKey, best });
  await sizes(a, 7); await sizes(a, 4); await sizes(b, 12);
  const best = await post({ action: 'share', op: 'scores', game: 'sizes', codes: [a.code, b.code] });
  assert.deepEqual(best.results.map(r => [r.code === a.code ? 'A' : 'B', r.best]).sort(), [['A', 7], ['B', 12]]);
  assert.equal((await post({ action: 'share', op: 'scores', game: 'chess', codes: [a.code] })).error, 'bad-request');
  const moved = await post({ action: 'share', op: 'recode', code: a.code, editKey: a.editKey, word: 'ROBIN' });
  assert.equal((await post({ action: 'share', op: 'scores', game: 'sizes', codes: [moved.code] })).results[0].best, 7);
  await post({ action: 'share', op: 'delete', code: moved.code, editKey: a.editKey });
  assert.equal((await post({ action: 'share', op: 'scores', game: 'notes', day: '2026-12-01', codes: [moved.code] })).results.length, 0);
});

test('Flyway results: kept by their owner only, the first finish counts, read back by day, moved with a new code and gone with the list', async () => {
  const { post } = await setup();
  const a = await post({ action: 'share', op: 'put', summary: { name: 'A', birds: [['eurrob1', '', 'GB']] } });
  const b = await post({ action: 'share', op: 'put', summary: { name: 'B', birds: [['eurrob1', '', 'GB']] } });
  const send = (who, x) => post(Object.assign({ action: 'share', op: 'flyway', code: who.code, editKey: who.editKey, day: '2026-11-30', board: 'HERONS' }, x));
  assert.equal((await send(a, { editKey: '0'.repeat(32), seconds: 60, hints: 0 })).error, 'not-allowed');
  assert.equal((await send(a, { seconds: 161, hints: 1 })).ok, true);
  await send(a, { seconds: 20, hints: 0 });                                          // a second finish: not counted
  await send(b, { seconds: 300, hints: 0 });
  assert.equal((await send(b, { seconds: 0, hints: 0 })).error, 'bad-request');
  const got = await post({ action: 'share', op: 'flyways', day: '2026-11-30', codes: [a.code, b.code] });
  assert.deepEqual(got.results.map(r => [r.code === a.code ? 'A' : 'B', r.seconds, r.hints, r.board]).sort(), [['A', 161, 1, 'HERONS'], ['B', 300, 0, 'HERONS']]);
  assert.deepEqual((await post({ action: 'share', op: 'flyways', day: '2026-12-01', codes: [a.code] })).results, []);
  const moved = await post({ action: 'share', op: 'recode', code: a.code, editKey: a.editKey, word: 'ROBIN' });
  assert.equal((await post({ action: 'share', op: 'flyways', day: '2026-11-30', codes: [moved.code] })).results.length, 1);
  await post({ action: 'share', op: 'delete', code: moved.code, editKey: a.editKey });
  assert.equal((await post({ action: 'share', op: 'flyways', day: '2026-11-30', codes: [moved.code] })).results.length, 0);
});

test('totals: every quiz and day kept and added up for good, with days won among friends once the day is over', async () => {
  const { post, DB } = await setup();
  const person = name => post({ action: 'share', op: 'put', summary: { name, birds: [['eurrob1', '', 'GB']] } });
  const a = await person('A'), b = await person('B'), codes = [a.code, b.code];
  const as = (who, x) => post(Object.assign({ action: 'share', op: 'score', code: who.code, editKey: who.editKey }, x));
  const totals = async (game, day = '2026-12-03') => Object.fromEntries((await post({ action: 'share', op: 'totals', game, day, codes })).results.map(r => [r.code === a.code ? 'A' : 'B', r]));
  // Quiz: 23 quizzes of 3 right in 4, though only the latest 20 are kept whole
  const quiz = { by: 'picture', mode: 'typed', level: 'easy', about: '', birds: ['eurrob1', 'hoopoe', 'mutswa', 'eubeat1'], score: 3 };
  for (let k = 0; k < 23; k++) await post({ action: 'share', op: 'quiz', code: a.code, editKey: a.editKey, quiz });
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM quizzes').get().n, 20);
  assert.deepEqual((await totals('quiz')).A, { code: a.code, games: 23, right: 69, asked: 92 });
  // Field notes: A wins the 1st, they tie on the 2nd (both win), B is ahead on the 3rd (today: not won yet), and A plays the 4th alone
  const note = (who, day, clues, seconds) => as(who, { game: 'notes', day, clues, seconds, bird: 'Aythya affinis' });
  await note(a, '2026-12-01', 2, 60); await note(b, '2026-12-01', 3, 10); await note(a, '2026-12-02', 4, 50); await note(b, '2026-12-02', 4, 50);
  await note(a, '2026-12-03', 9, 45000); await note(b, '2026-12-03', 1, 5);
  let n = await totals('notes');
  assert.deepEqual([n.A.games, n.A.total, n.A.seconds, n.A.low, n.A.wins], [3, 15, 60 + 50 + 3600, 2, 2]);        // the 12-hour game counts an hour
  assert.deepEqual([n.B.games, n.B.total, n.B.low, n.B.wins], [3, 8, 1, 1]);
  n = await totals('notes', '2026-12-04');
  assert.equal(n.B.wins, 2);
  // Flyway: fewest hints, then the quickest; GISS: most points
  const fly = (who, hints, seconds) => post({ action: 'share', op: 'flyway', code: who.code, editKey: who.editKey, day: '2026-12-01', hints, seconds, board: 'SHEARWATER' });
  await fly(a, 2, 900); await fly(b, 5, 100);
  assert.deepEqual([(await totals('flyway')).A.wins, (await totals('flyway')).B.wins], [1, 0]);
  await as(a, { game: 'giss', day: '2026-12-01', points: 20, seconds: 90 }); await as(b, { game: 'giss', day: '2026-12-01', points: 25, seconds: 300 });
  assert.deepEqual([(await totals('giss')).A.wins, (await totals('giss')).B.wins, (await totals('giss')).B.high], [0, 1, 25]);
  // Pecking Order: a best from before its daily board has no days
  await as(a, { game: 'sizes', best: 12 }); await as(b, { game: 'sizes', best: 9, day: '2026-12-01', today: 6 });
  const s = await totals('sizes');
  assert.deepEqual([s.A.high, s.A.games, s.B.high, s.B.games, s.B.total], [12, 0, 9, 1, 6]);
  // Results stay (nothing is cleared after a month), and go when their owner's list is deleted
  DB.db.prepare('UPDATE scores SET at = 1').run();
  await note(b, '2026-12-05', 2, 20);
  assert.equal((await totals('notes', '2026-12-06')).A.games, 3);
  await post({ action: 'share', op: 'delete', code: a.code, editKey: a.editKey });
  assert.equal((await totals('quiz')).A, undefined);
  assert.equal((await post({ action: 'share', op: 'totals', game: 'notes', codes })).error, 'bad-request');          // today's date is needed
  assert.equal((await post({ action: 'share', op: 'totals', game: 'chess', day: '2026-12-03', codes })).error, 'bad-request');
});
