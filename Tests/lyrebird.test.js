// Tests for Lyrebird, the AI middleman (Lyrebird/Lyrebird.gs), run outside Google.
// Google's services are replaced by small fakes, including a fake Gemini,
// so these tests never use the internet or a real key.
// Run with:   node --test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const KEY = 'TEST-KEY-not-a-real-key';
const SHORTLIST = [{ sci: 'Corvus corone', common: 'Carrion Crow' }, { sci: 'Corvus corax', common: 'Common Raven' }];
const request = extra => JSON.stringify({ action: 'nameFix', ebird: { sci: 'Corvus cornix', common: 'Hooded Crow' }, shortlist: SHORTLIST, ...extra });

/**
 * A fresh Lyrebird with fake Google services. geminiReply: [httpCode, body].
 * geminiReplies: several, one per call in order (e.g. Flash fails, then Gemma answers).
 */
function setup({ geminiReply = [200, { choice: 1, reason: 'Hooded Crow is part of Carrion Crow here' }], geminiReplies, props = {}, ebirdReply = [200, []] } = {}) {
  const store = new Map(Object.entries({ GEMINI_API_KEY: KEY, ...props }));
  const calls = [];
  const cacheStore = new Map();
  const fakes = {
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (store.has(k) ? store.get(k) : null),
      setProperty: (k, v) => store.set(k, String(v)),
      deleteProperty: k => store.delete(k),
      getKeys: () => [...store.keys()],
    }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => (cacheStore.has(k) ? cacheStore.get(k) : null), put: (k, v) => cacheStore.set(k, v) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ setMimeType: () => ({ text }) }) },
    UrlFetchApp: { fetch: (url, opts) => {
      calls.push({ url, opts });
      if (/api\.ebird\.org/.test(url)) return { getResponseCode: () => ebirdReply[0], getContentText: () => JSON.stringify(ebirdReply[1]) };
      const [code, body] = geminiReplies ? geminiReplies[Math.min(calls.length - 1, geminiReplies.length - 1)] : geminiReply;
      const groq = /api\.groq\.com/.test(url);       // Groq replies in OpenAI's chat format
      const text = typeof body === 'string' ? body : JSON.stringify(code !== 200 ? body
        : groq ? { choices: [{ message: { content: JSON.stringify(body) } }] }
          : { candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] });
      return { getResponseCode: () => code, getContentText: () => text };
    } },
  };
  const ctx = vm.createContext(fakes);
  for (const file of ['NameFixesAssistant.gs', 'AskYourList.gs', 'Lyrebird/Lyrebird.gs']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx, { filename: file });
  }
  const run = expr => vm.runInContext(expr, ctx);
  const post = contents => JSON.parse(run('doPost')({ postData: { contents } }).text);
  const today = 'USED_' + new Date().toISOString().slice(0, 10);
  return { post, run, store, calls, today };
}

test('opening the web address shows it is running, without revealing the key', () => {
  const { run } = setup();
  const text = run('doGet')().text;
  assert.deepEqual(JSON.parse(text), { ok: true, service: 'Lyrebird (Life List AI middleman)', version: '2026-12-19a (shared with the Worker)', actions: ['nameFix', 'query', 'recent', 'story', 'hotspots', 'share', 'plan', 'species'], usedToday: 0, dailyCap: 200 });
  assert.ok(!text.includes(KEY));
});

test('nameFix: asks Gemini and returns the checked choice', () => {
  const { post, calls, store, today } = setup();
  const r = post(request());
  assert.equal(r.ok, true);
  assert.equal(r.status, 'pick');
  assert.equal(r.choice, 1);
  assert.match(r.reason, /Carrion Crow/);
  assert.equal(calls.length, 1);
  assert.equal(store.get(today), '1');                 // counted towards today's allowance
});

test('the key goes in a header, never the web address, and only bird names are sent', () => {
  const { post, calls } = setup();
  post(request({ location: 'My garden, 51.5,-0.1', date: '2026-11-11' }));     // extra fields are dropped
  const { url, opts } = calls[0];
  assert.ok(!url.includes(KEY));
  assert.equal(opts.headers['x-goog-api-key'], KEY);
  assert.match(opts.payload, /Corvus cornix/);
  assert.ok(!/garden|51\.5|2026-11-11/.test(opts.payload));
});

test('an answer that is not on the shortlist is rejected', () => {
  const { post } = setup({ geminiReply: [200, { choice: 9, reason: 'made up' }] });
  const r = post(request());
  assert.equal(r.ok, true);
  assert.equal(r.status, 'invalid');
  assert.equal(r.choice, 0);
});

test('bad requests are refused before Gemini is asked', () => {
  const { post, calls } = setup();
  const long = 'x'.repeat(121);
  const cases = [
    'not json',
    JSON.stringify({ action: 'deleteEverything' }),
    JSON.stringify([1, 2]),
    request({ ebird: { sci: long, common: '' } }),
    request({ ebird: { sci: '', common: 'Hooded Crow' } }),
    request({ shortlist: [] }),
    request({ shortlist: Array(21).fill(SHORTLIST[0]) }),
    request({ shortlist: [{ sci: 42 }] }),
  ];
  cases.forEach(c => {
    const r = post(c);
    assert.equal(r.ok, false, c.slice(0, 40));
    assert.equal(r.error, 'bad-request', c.slice(0, 40));
  });
  assert.equal(calls.length, 0);
});

test('the daily cap stops calls before Gemini is asked', () => {
  const t = 'USED_' + new Date().toISOString().slice(0, 10);
  const { post, calls } = setup({ props: { [t]: '200' } });
  const r = post(request());
  assert.equal(r.ok, false);
  assert.equal(r.error, 'limit');
  assert.equal(calls.length, 0);
});

test('a new day starts from zero and tidies away old counts', () => {
  const { post, store, today } = setup({ props: { 'USED_2020-01-01': '200' } });
  assert.equal(post(request()).ok, true);
  assert.equal(store.get(today), '1');
  assert.ok(!store.has('USED_2020-01-01'));
});

test('no key set up: a clear error, and nothing is counted', () => {
  const { post, store, today } = setup({ props: { GEMINI_API_KEY: '' } });
  const r = post(request());
  assert.equal(r.error, 'not-configured');
  assert.ok(!store.has(today));
});

test('a Gemini failure is reported without revealing the key', () => {
  const { post } = setup({ geminiReply: [500, { error: { message: 'Internal error' } }] });
  const r = post(request());
  assert.equal(r.ok, false);
  assert.equal(r.error, 'ai-unavailable');
  assert.match(r.message, /500/);
  assert.ok(!JSON.stringify(r).includes(KEY));
});

test('the candidate number is right even with an older NameFixesAssistant.gs (no "choice" in its answers)', () => {
  const { post, run } = setup({ geminiReply: [200, { choice: 2, reason: 'ravens' }] });
  // Simulate the older shared file: its parseAiAnswer_ didn't include the number
  const original = run('parseAiAnswer_');
  run('globalThis').parseAiAnswer_ = (text, list) => { const a = original(text, list); delete a.choice; return a; };
  const r = post(request());
  assert.equal(r.status, 'pick');
  assert.equal(r.choice, 2);
});

// ---------- the "query" action (Ask your list) ----------

const question = q => JSON.stringify({ action: 'query', question: q });

test('query: sends only the question, with the query reply shape, and returns a checked query', () => {
  const { post, calls } = setup({ geminiReply: [200, { status: 'query', reason: 'Families by % seen', table: 'families',
    filters: [{ field: 'pctSeen', op: 'lt', value: '10' }], sortField: 'pctSeen', sortDir: 'asc' }] });
  const r = post(question('Which families have I seen less than 10% of?'));
  assert.equal(r.ok, true);
  assert.equal(r.status, 'query');
  assert.deepEqual(r.query, { table: 'families', region: '', filters: [{ field: 'pctSeen', op: 'lt', value: 10 }], sortField: 'pctSeen', sortDir: 'asc', limit: 25, columns: [] });
  const sent = JSON.parse(calls[0].opts.payload);
  assert.match(sent.contents[0].parts[0].text, /Question: "Which families have I seen less than 10% of\?"/);
  assert.ok(sent.generationConfig.responseSchema.properties.table, 'asks for the query shape, not the name-fix shape');
});

test('query: the same question again that day comes from memory: no AI call, nothing counted', () => {
  const { post, calls, store, today } = setup({ geminiReply: [200, { status: 'query', reason: 'Heaviest first', table: 'species',
    filters: [], sortField: 'mass', sortDir: 'desc' }] });
  const first = post(question("What's the heaviest bird I've seen?"));
  assert.equal(first.status, 'query');
  assert.equal(first.cached, undefined);
  const again = post(question("  what's the HEAVIEST bird   I've seen?"));      // capitals and spacing don't matter
  assert.equal(again.cached, true);
  assert.deepEqual(again.query, first.query);
  assert.equal(calls.length, 1);                       // the AI was asked once
  assert.equal(store.get(today), '1');                 // and counted once
  post(question("What's the lightest bird I've seen?"));   // a different question is asked afresh
  assert.equal(calls.length, 2);
});

test('query: refusals are not remembered, and a new day asks again', () => {
  const { post, calls, run } = setup({ geminiReply: [200, { status: 'cannot', reason: 'Not in the tables.' }] });
  post(question('What did I see last weekend?'));
  post(question('What did I see last weekend?'));
  assert.equal(calls.length, 2);                       // "cannot" is asked again, in case it was a slip
  assert.notEqual(run('queryCacheKey_("Owls", new Date("2026-11-19T12:00:00Z"))'), run('queryCacheKey_("Owls", new Date("2026-11-20T12:00:00Z"))'));
  assert.notEqual(run('queryCacheKey_("Owls", new Date("2026-11-19T12:00:00Z"))'), run('queryCacheKey_("Owlz", new Date("2026-11-19T12:00:00Z"))'));
});

test('query: a query outside the allowed tables is not passed on', () => {
  const { post } = setup({ geminiReply: [200, { status: 'query', reason: '', table: 'species', filters: [{ field: 'email', op: 'eq', value: 'x' }] }] });
  const r = post(question('Show me everything'));
  assert.equal(r.status, 'invalid');
  assert.equal(r.query, undefined);
});

test('query: "cannot" is passed on with the reason', () => {
  const { post } = setup({ geminiReply: [200, { status: 'cannot', reason: 'Counties are not in the tables.' }] });
  assert.deepEqual(post(question('What did I see in Norfolk?')), { ok: true, status: 'cannot', reason: 'Counties are not in the tables.', model: 'gemini-3-flash-preview', backup: false });
});

test('query: missing or over-long questions are refused before Gemini is asked', () => {
  const { post, calls } = setup();
  assert.equal(post(question('   ')).error, 'bad-request');
  assert.equal(post(question('x'.repeat(301))).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'query', question: { text: 'hi' } })).error, 'bad-request');
  assert.equal(calls.length, 0);
});

// ---------- the backup model (Gemma) ----------

const FLASH = 'gemini-3-flash-preview', GEMMA = 'gemma-4-26b-a4b-it';
const modelOf = call => decodeURIComponent(call.url.match(/models\/([^:]+):/)[1]);
const OUT_OF_QUOTA = [429, { error: { message: 'Quota exceeded' } }];

test('name fixes: the main model answers when it can, and says so', () => {
  const { post, calls } = setup();
  const r = post(request());
  assert.deepEqual([r.model, r.backup], [FLASH, false]);
  assert.deepEqual(calls.map(modelOf), [FLASH]);
});

test('name fixes: when Flash is out of quota, Gemma answers, through the same checks', () => {
  const { post, calls, store, today } = setup({ geminiReplies: [OUT_OF_QUOTA, [200, { choice: 1, reason: 'Hooded Crow is treated as part of Carrion Crow' }]] });
  const r = post(request());
  assert.deepEqual(calls.map(modelOf), [FLASH, GEMMA]);
  assert.equal(r.status, 'pick');
  assert.equal(r.choice, 1);
  assert.deepEqual([r.model, r.backup], [GEMMA, true]);
  assert.equal(store.get(today), '1');            // counts once towards the daily cap
});

test('name fixes: Gemma\'s answer is still checked against the shortlist', () => {
  const { post } = setup({ geminiReplies: [OUT_OF_QUOTA, [200, { choice: 7, reason: 'made up' }]] });
  assert.equal(post(request()).status, 'invalid');
});

test('questions: when Flash is busy, Gemma answers, and its query is checked', () => {
  const { post, calls } = setup({ geminiReplies: [[503, { error: { message: 'high demand' } }],
    [200, { status: 'query', reason: 'Years', table: 'years', region: '', filters: [], sortField: 'lifers', sortDir: 'desc', limit: 1 }]] });
  const r = post(JSON.stringify({ action: 'query', question: 'Which year did I get the most lifers?' }));
  assert.deepEqual(calls.map(modelOf), [FLASH, GEMMA]);
  assert.equal(r.status, 'query');
  assert.equal(r.query.sortField, 'lifers');
  assert.equal(r.backup, true);
  // Gemma gets the same reply shape (responseSchema) as Flash
  assert.ok(JSON.parse(calls[1].opts.payload).generationConfig.responseSchema.properties.table);
});

test('questions: a bad query from Gemma is rejected, as from Flash', () => {
  const { post } = setup({ geminiReplies: [OUT_OF_QUOTA, [200, { status: 'query', reason: '', table: 'species', region: '',
    filters: [{ field: ' состояния_seen', op: 'eq', value: 'true' }], sortField: '', sortDir: 'desc', limit: 0 }]] });
  const r = post(JSON.stringify({ action: 'query', question: 'Which threatened species have I seen?' }));
  assert.equal(r.status, 'invalid');
  assert.equal(r.query, undefined);
});

test('no fallback for problems Gemma would have too (a bad key or request)', () => {
  const { post, calls } = setup({ geminiReply: [403, { error: { message: 'API key not valid' } }] });
  const r = post(request());
  assert.equal(r.error, 'ai-unavailable');
  assert.deepEqual(calls.map(modelOf), [FLASH]);
});

test('when both models fail, the reply explains both, without the key', () => {
  const { post } = setup({ geminiReplies: [OUT_OF_QUOTA, [500, { error: { message: 'Internal error encountered.' } }]] });
  const r = post(request());
  assert.equal(r.error, 'ai-unavailable');
  assert.match(r.message, /gemini-3-flash-preview: free-tier limit reached.*then gemma-4-26b-a4b-it: Gemini error 500/);
  assert.ok(!JSON.stringify(r).includes(KEY));
});

test('the backup can be changed or turned off with Script Properties', () => {
  const other = setup({ geminiReplies: [OUT_OF_QUOTA, [200, { choice: 1, reason: 'x' }]], props: { GEMINI_FALLBACK_MODEL: 'gemma-4-31b-it' } });
  other.post(request());
  assert.deepEqual(other.calls.map(modelOf), [FLASH, 'gemma-4-31b-it']);
  const off = setup({ geminiReplies: [OUT_OF_QUOTA], props: { GEMINI_FALLBACK_MODEL: 'none' } });
  assert.equal(off.post(request()).error, 'ai-unavailable');
  assert.deepEqual(off.calls.map(modelOf), [FLASH]);
});

// ---------- Groq (another company's models, chosen with AI_MODELS) ----------

const GROQ = 'groq:openai/gpt-oss-120b';
const viaGroq = call => /api\.groq\.com/.test(call.url);

test('AI_MODELS can put a Groq model first: it gets the Groq key, strict JSON, and answers', () => {
  const { post, calls } = setup({ props: { AI_MODELS: GROQ + ', gemini-3-flash-preview', GROQ_API_KEY: 'TEST-GROQ-KEY' } });
  const r = post(request());
  assert.equal(r.status, 'pick');
  assert.deepEqual([r.model, r.backup], [GROQ, false]);
  assert.equal(calls.length, 1);
  assert.ok(viaGroq(calls[0]));
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer TEST-GROQ-KEY');
  assert.ok(!JSON.stringify(calls[0]).includes(KEY), 'the Google key is never sent to Groq');
  const body = JSON.parse(calls[0].opts.payload);
  assert.equal(body.model, 'openai/gpt-oss-120b');
  assert.equal(body.reasoning_effort, 'low');
  assert.equal(body.response_format.json_schema.strict, true);
  assert.deepEqual(body.response_format.json_schema.schema, {
    type: 'object', properties: { choice: { type: 'integer' }, reason: { type: 'string' } },
    required: ['choice', 'reason'], additionalProperties: false });
});

test('questions on Groq: the query reply shape is converted to strict JSON Schema, and checked', () => {
  const { post, calls } = setup({ props: { AI_MODELS: GROQ, GROQ_API_KEY: 'g' },
    geminiReply: [200, { status: 'query', reason: 'Owls seen', table: 'species', region: '', filters: [{ field: 'family', op: 'contains', value: 'owl' }], sortField: '', sortDir: 'desc', limit: 0 }] });
  const r = post(JSON.stringify({ action: 'query', question: 'Which owls have I seen?' }));
  assert.equal(r.status, 'query');
  assert.equal(r.model, GROQ);
  const schema = JSON.parse(calls[0].opts.payload).response_format.json_schema.schema;
  assert.equal(schema.properties.filters.items.additionalProperties, false);
  assert.deepEqual(schema.properties.filters.items.required, ['field', 'op', 'value']);
  assert.equal(schema.propertyOrdering, undefined);
});

test('if Groq fails for any reason, the next company\'s model answers (even a bad Groq key)', () => {
  const { post, calls } = setup({ props: { AI_MODELS: GROQ + ', gemini-3-flash-preview', GROQ_API_KEY: 'bad' },
    geminiReplies: [[401, { error: { message: 'Invalid API Key' } }], [200, { choice: 1, reason: 'Carrion Crow' }]] });
  const r = post(request());
  assert.deepEqual([r.model, r.backup], ['gemini-3-flash-preview', true]);
  assert.deepEqual(calls.map(viaGroq), [true, false]);
});

test('a Groq model with no GROQ_API_KEY is skipped, and Lyrebird runs on a Groq key alone', () => {
  const noGroqKey = setup({ props: { AI_MODELS: GROQ + ', gemini-3-flash-preview' } });
  assert.equal(noGroqKey.post(request()).model, 'gemini-3-flash-preview');
  assert.equal(noGroqKey.calls.length, 1);                        // nothing sent to Groq without a key
  const groqOnly = setup({ props: { GEMINI_API_KEY: '', AI_MODELS: GROQ, GROQ_API_KEY: 'g' } });
  assert.equal(groqOnly.post(request()).status, 'pick');
});

// ---------- recent: the birds reported in a place lately, for Explore ----------
const EBIRD_KEY = 'TEST-EBIRD-KEY';
const OBS = [
  { speciesCode: 'eurrob1', obsDt: '2026-11-17 08:10', locName: 'Minsmere RSPB', locId: 'L123456', lat: 52.2471834, lng: 1.6203912, locationPrivate: false },
  { speciesCode: 'eurrob1', obsDt: '2026-11-16 09:00', locName: 'Somewhere else', locationPrivate: false },   // the same bird again
  { speciesCode: 'bewswa1', obsDt: '2026-11-15 15:30', locName: '12 Acacia Avenue (my garden)', locId: 'L999999', lat: 52.1, lng: 1.4, locationPrivate: true },
];

test('recent: the species reported in a region lately, one each; a birder\'s own place shown, marked personal, with no hotspot link', () => {
  const { post, calls } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, OBS] });
  const r = post(JSON.stringify({ action: 'recent', region: 'GB-ENG-SUF' }));
  assert.deepEqual(r, { ok: true, region: 'GB-ENG-SUF', days: 30, species: [
    { code: 'eurrob1', date: '2026-11-17', loc: 'Minsmere RSPB', lat: 52.2472, lng: 1.6204, hotspot: 'L123456' },   // a hotspot: its pin, to about 10 m
    { code: 'bewswa1', date: '2026-11-15', loc: '12 Acacia Avenue (my garden)', lat: 52.1, lng: 1.4, personal: true }] });   // as eBird shows it, but no hotspot page
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/GB-ENG-SUF\/recent\?back=30&cat=species$/);
  assert.equal(calls[0].opts.headers['X-eBirdApiToken'], EBIRD_KEY);          // the key goes in a header
  assert.ok(!JSON.stringify(r).includes('L999999'));                          // a personal place's id isn't a hotspot, so it isn't linked
});

test('recent: a hotspot with a missing or impossible position gets no pin, and an odd id isn\'t passed on', () => {
  const { run } = setup();
  const r = run('recentReply_("GB", ' + JSON.stringify([
    { speciesCode: 'a1', obsDt: '2026-11-17', locName: 'A', locId: 'L1', lat: 'x', lng: 1 },
    { speciesCode: 'b1', obsDt: '2026-11-17', locName: 'B', locId: 'L2', lat: 95, lng: 1 },
    { speciesCode: 'c1', obsDt: '2026-11-17', locName: 'C', locId: '<script>', lat: 10, lng: 20 }]) + ')');
  assert.deepEqual(JSON.parse(JSON.stringify(r.species)), [
    { code: 'a1', date: '2026-11-17', loc: 'A' }, { code: 'b1', date: '2026-11-17', loc: 'B' },
    { code: 'c1', date: '2026-11-17', loc: 'C', lat: 10, lng: 20 }]);
});

test('recent with a species: its places in the region, one each, newest first, birders\' own places included', () => {
  const SP = [
    { speciesCode: 'bewswa1', obsDt: '2026-11-15 10:00', locName: 'Minsmere RSPB', locId: 'L11', lat: 52.2472, lng: 1.6204 },
    { speciesCode: 'bewswa1', obsDt: '2026-11-17 09:00', locName: 'Minsmere RSPB', locId: 'L11', lat: 52.2472, lng: 1.6204 },   // the same place, later
    { speciesCode: 'bewswa1', obsDt: '2026-11-16 08:00', locName: 'Lakenheath Fen', locId: 'L22', lat: 52.44, lng: 0.52 },
    { speciesCode: 'bewswa1', obsDt: '2026-11-18 08:00', locName: '12 Acacia Avenue', locId: 'L99', lat: 52.1, lng: 1.4, locationPrivate: true },
    { speciesCode: 'bewswa1', obsDt: '2026-11-14 08:00', locName: 'Back garden', locId: 'L98', lat: 52.0, lng: 1.3, locationPrivate: true },
  ];
  const { post, calls } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, SP] });
  const r = post(JSON.stringify({ action: 'recent', region: 'GB-ENG-SFK', species: 'bewswa1' }));
  assert.deepEqual(r, { ok: true, region: 'GB-ENG-SFK', species: 'bewswa1', days: 30, places: [
    { loc: '12 Acacia Avenue', date: '2026-11-18', lat: 52.1, lng: 1.4, personal: true },
    { loc: 'Minsmere RSPB', date: '2026-11-17', lat: 52.2472, lng: 1.6204, hotspot: 'L11' },
    { loc: 'Lakenheath Fen', date: '2026-11-16', lat: 52.44, lng: 0.52, hotspot: 'L22' },
    { loc: 'Back garden', date: '2026-11-14', lat: 52.0, lng: 1.3, personal: true }] });
  assert.match(calls[0].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/GB-ENG-SFK\/recent\/bewswa1\?back=30$/);
  assert.ok(!/L99|L98/.test(JSON.stringify(r)));
  post(JSON.stringify({ action: 'recent', region: 'GB-ENG-SFK', species: 'bewswa1' }));
  assert.equal(calls.length, 1);                                         // remembered for the hour
  for (const species of ['BEWSWA1', 'a b', '../x', 5]) {
    assert.equal(post(JSON.stringify({ action: 'recent', region: 'GB', species })).error, 'bad-request', String(species));
  }
});

test('recent near a point: eBird\'s nearby sightings, for an area it files nothing under', () => {
  const { post, calls } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, OBS] });
  const r = post(JSON.stringify({ action: 'recent', near: { lat: 55.95123, lng: -2.7549, km: 24.6 } }));
  assert.equal(r.ok, true);
  assert.equal(r.region, 'near');
  assert.equal(r.species.length, 2);
  assert.match(calls[0].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/geo\/recent\?back=30&cat=species&lat=55\.951&lng=-2\.755&dist=25$/);
  post(JSON.stringify({ action: 'recent', near: { lat: 55.95123, lng: -2.7549, km: 24.6 }, species: 'eurrob1' }));
  assert.match(calls[1].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/geo\/recent\/eurrob1\?back=30&lat=55\.951&lng=-2\.755&dist=25$/);
  for (const near of [{ lat: 95, lng: 0, km: 5 }, { lat: 0, lng: 0, km: 80 }, { lat: '1', lng: 0, km: 5 }, 'here', [1, 2]]) {
    assert.equal(post(JSON.stringify({ action: 'recent', near })).error, 'bad-request', JSON.stringify(near));
  }
});

test('recent with notable: only the rarities, from eBird\'s notable list, for a region or near a point', () => {
  const { post, calls, run } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, OBS] });
  const r = post(JSON.stringify({ action: 'recent', region: 'GB-ENG-SUF', notable: true }));
  assert.equal(r.ok, true);
  assert.equal(r.notable, true);
  assert.equal(r.species.length, 2);
  assert.match(calls[0].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/GB-ENG-SUF\/recent\/notable\?back=30$/);
  post(JSON.stringify({ action: 'recent', near: { lat: 52.1, lng: 1.6, km: 20 }, notable: true }));
  assert.match(calls[1].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/geo\/recent\/notable\?back=30&lat=52\.1&lng=1\.6&dist=20$/);
  // remembered apart from the ordinary list: asking for everything afterwards still asks eBird
  post(JSON.stringify({ action: 'recent', region: 'GB-ENG-SUF' }));
  assert.equal(calls.length, 3);
  assert.equal(post(JSON.stringify({ action: 'recent', region: 'GB', notable: 'yes' })).error, 'bad-request');
  // every report of a rarity comes back: the latest one is kept, whatever order eBird sends them in
  const latest = run('recentReply_("GB", ' + JSON.stringify([
    { speciesCode: 'rossgo', obsDt: '2026-11-20 09:00', locName: 'Older place' },
    { speciesCode: 'rossgo', obsDt: '2026-11-25 10:00', locName: 'Newer place' }]) + ', true)');
  assert.equal(latest.species.length, 1);
  assert.equal(latest.species[0].loc, 'Newer place');
  assert.equal(post(JSON.stringify({ action: 'recent', region: 'GB', notable: true, species: 'eurrob1' })).error, 'bad-request');
});

test('recent at a hotspot: its id goes where the region would', () => {
  const { post, calls } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, OBS] });
  assert.equal(post(JSON.stringify({ action: 'recent', region: 'L123456' })).ok, true);
  assert.match(calls[0].url, /^https:\/\/api\.ebird\.org\/v2\/data\/obs\/L123456\/recent\?back=30&cat=species$/);
  post(JSON.stringify({ action: 'recent', region: 'L123456', notable: true }));
  assert.match(calls[1].url, /\/data\/obs\/L123456\/recent\/notable\?back=30$/);
  for (const region of ['L', 'L12x', 'l123', 'L1234567890123']) {
    assert.equal(post(JSON.stringify({ action: 'recent', region })).error, 'bad-request', region);
  }
});

test('hotspots: a place\'s eBird hotspots as short rows, the most-birded first, for the search box', () => {
  const HS = [
    { locId: 'L22', locName: 'Dunwich Heath', lat: 52.25, lng: 1.62, numSpeciesAllTime: 180, countryCode: 'GB', subnational1Code: 'GB-ENG', subnational2Code: 'GB-ENG-SFK' },
    { locId: 'L11', locName: 'Minsmere RSPB', lat: 52.2471834, lng: 1.6203912, numSpeciesAllTime: 270, countryCode: 'GB', subnational1Code: 'GB-ENG', subnational2Code: 'GB-ENG-SFK' },
    { locId: 'L33', locName: 'Nowhere', lat: 'x', lng: 1 },                   // no position: left out
    { locId: '<b>', locName: 'Odd id', lat: 52, lng: 1 },                     // not a hotspot id: left out
    { locId: 'L44', locName: 'New hotspot', lat: 52.3, lng: 1.5, subnational1Code: 'GB-ENG' },   // no count yet: 0; no county: its state
  ];
  const { post, calls } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, HS] });
  const r = post(JSON.stringify({ action: 'hotspots', region: 'GB-ENG-SFK' }));
  assert.deepEqual(r, { ok: true, region: 'GB-ENG-SFK', more: false, hotspots: [
    ['L11', 'Minsmere RSPB', 52.2472, 1.6204, 270, 'GB-ENG-SFK'], ['L22', 'Dunwich Heath', 52.25, 1.62, 180, 'GB-ENG-SFK'], ['L44', 'New hotspot', 52.3, 1.5, 0, 'GB-ENG']] });
  assert.equal(calls[0].url, 'https://api.ebird.org/v2/ref/hotspot/GB-ENG-SFK?fmt=json');
  assert.equal(calls[0].opts.headers['X-eBirdApiToken'], EBIRD_KEY);
  post(JSON.stringify({ action: 'hotspots', region: 'GB-ENG-SFK' }));
  assert.equal(calls.length, 1);                                             // remembered
  post(JSON.stringify({ action: 'hotspots', near: { lat: 52.2472, lng: 1.6204, km: 25 } }));
  assert.equal(calls[1].url, 'https://api.ebird.org/v2/ref/hotspot/geo?lat=52.247&lng=1.62&dist=25&fmt=json');
  assert.equal(post(JSON.stringify({ action: 'hotspots', region: 'L11' })).error, 'bad-request');   // a hotspot has no hotspots
  assert.equal(post(JSON.stringify({ action: 'hotspots', region: 'nowhere' })).error, 'bad-request');
});

test('recent: a place asked about again within the hour comes from memory, not eBird', () => {
  const { post, calls, store } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [200, OBS] });
  post(JSON.stringify({ action: 'recent', region: 'GB' }));
  post(JSON.stringify({ action: 'recent', region: 'GB' }));
  assert.equal(calls.length, 1);
  assert.equal(store.get('RECENT_' + new Date().toISOString().slice(0, 10)), '1');  // counted once, separately from the AI
});

test('recent: bad region codes, no eBird key, and eBird errors', () => {
  const { post } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY } });
  for (const region of ['', 'gb', 'GB-ENG-SUF-X', 'GB; DROP', 42]) {
    assert.equal(post(JSON.stringify({ action: 'recent', region })).error, 'bad-request', String(region));
  }
  assert.equal(setup().post(JSON.stringify({ action: 'recent', region: 'GB' })).error, 'not-configured');
  assert.equal(setup({ props: { EBIRD_API_KEY: EBIRD_KEY }, ebirdReply: [403, {}] }).post(JSON.stringify({ action: 'recent', region: 'GB' })).error, 'ebird-unavailable');
});

test('a new day\'s tidy-up removes only old counters, never the keys', () => {
  // The first version deleted every setting starting EBIRD_, including EBIRD_API_KEY
  const { post, store } = setup({ props: { EBIRD_API_KEY: EBIRD_KEY, GROQ_API_KEY: 'groq-key',
    'RECENT_2026-01-01': '9', 'USED_2026-01-01': '9', RECENT_NOTES: 'keep me' }, ebirdReply: [200, OBS] });
  assert.equal(post(JSON.stringify({ action: 'recent', region: 'GB' })).ok, true);
  assert.equal(post(JSON.stringify({ action: 'recent', region: 'FR' })).ok, true);   // the key is still there for the next request
  assert.equal(store.get('EBIRD_API_KEY'), EBIRD_KEY);
  assert.equal(store.get('GROQ_API_KEY'), 'groq-key');
  assert.equal(store.has('RECENT_2026-01-01'), false);          // yesterday's counter, tidied away
  assert.equal(store.get('RECENT_NOTES'), 'keep me');            // not a counter: left alone
  assert.equal(store.get('USED_2026-01-01'), '9');               // the AI's counters are the AI's business
});

// ---------- story: a few sentences about a day out, checked before they're used ----------
const OUTING = { when: 'Saturday 9 May 2026', places: ['Greater Bendigo', 'Melbourne'], species: 91, stops: 18, days: 1,
  liferCount: 15, lifers: ['Red-capped Robin', 'Australian Boobook'], birds: [], kmOnFoot: 16.13, kmBetween: 353.4,
  best: { place: 'Crusoe Reservoir', species: 46 } };

test('story: only the summary goes to the AI, with distances rounded, and a write-up that keeps to the facts is passed on', () => {
  const story = 'You started in Greater Bendigo and finished in Melbourne with 91 species from 18 stops, 15 of them lifers, among them a Red-capped Robin.';
  const { post, calls } = setup({ geminiReply: [200, { story }] });
  const r = post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.deepEqual(r, { ok: true, model: r.model, backup: false, status: 'story', story });
  const sent = JSON.stringify(calls[0].opts.payload);
  assert.ok(sent.includes('Walked on travelling counts: 16 km'));          // 16.13 rounded
  assert.ok(sent.includes('about 350 km'));                                   // 353.4 to the nearest 10
  assert.ok(sent.includes('Never add birds'));
  post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(calls.length, 1);                                              // the same day again: from memory
});

test('story: a write-up with a number or a name that is not in the data is not used', () => {
  const { post } = setup({ geminiReply: [200, { story: 'You saw 91 species and walked 23 km.' }] });
  const r = post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /\(23\)/);
  // A misspelt (or invented) name: "Crusade Reservoir" for Crusoe Reservoir
  const misnamed = setup({ geminiReply: [200, { story: 'Your best stop was Crusade Reservoir, with 46 species.' }] }).post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(misnamed.status, 'invalid');
  assert.match(misnamed.reason, /"Crusade"/);
  // Names from the facts, sentence openers, a possessive and a non-breaking hyphen are all fine
  const fine = setup({ geminiReply: [200, { story: 'Together with Crusoe Reservoir’s 46 species, you found a Red\u2011capped Robin in Melbourne.' }] }).post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(fine.status, 'story', fine.reason);
  // Thousands written with a space ("6 800", or a narrow no-break space) are one number, not 6 and 800
  const spaced = setup({ geminiReply: [200, { story: 'You travelled about 6 800 km, or 6 800 km.' }] })
    .post(JSON.stringify({ action: 'story', outing: { ...OUTING, kmBetween: 6797 } }));
  assert.equal(spaced.status, 'story', spaced.reason);
  const empty = setup({ geminiReply: [200, { story: '  ' }] }).post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(empty.status, 'invalid');
});

test('story: distances are rounded as a person would say them, the total is included, and an "about" figure may be rounded a little more', () => {
  const { run } = setup();
  assert.deepEqual([7.43, 46.6, 353.4, 23412, 56252].map(k => run('aboutKm_(' + k + ')')), [7.4, 47, 350, 23400, 56300]);
  const trip = { ...OUTING, kmBetween: 23412, kmTravelled: 23655 };
  const ask = story => setup({ geminiReply: [200, { story }] }).post(JSON.stringify({ action: 'story', outing: trip }));
  // What the AI is told: both distances, rounded and marked "about"
  const { post, calls } = setup({ geminiReply: [200, { story: 'You saw 91 species.' }] });
  post(JSON.stringify({ action: 'story', outing: trip }));
  const sent = JSON.stringify(calls[0].opts.payload);
  assert.ok(sent.includes('Distance travelled in all: about 23700 km'), sent.slice(0, 400));
  assert.ok(sent.includes('Travelled between stops: about 23400 km'));
  // The figure as given, or rounded within 2%, is fine (the reported error: "23400" for a trip of 23,412 km)
  for (const story of ['You covered about 23,400 km between stops.', 'In all you travelled some 23,700 km.', 'You covered roughly 23,000 km between stops.']) {
    assert.equal(ask(story).status, 'story', story);
  }
  // Further off than that, or a count that isn't exact, is still refused
  assert.match(ask('You covered about 25,000 km.').reason, /\(25000\)/);
  assert.match(ask('You saw 92 species.').reason, /\(92\)/);
  // A hotspot joined to its area with dashes: its parts are names too ("Kaeng Krachan NP's" from "Kaeng Krachan NP--stream crossings")
  const hotspot = { ...OUTING, best: { place: 'Kaeng Krachan NP--stream crossings 1–3', species: 48 } };
  assert.equal(setup({ geminiReply: [200, { story: 'Kaeng Krachan NP’s stream crossings gave you 48 species.' }] }).post(JSON.stringify({ action: 'story', outing: hotspot })).status, 'story');
  // Numbers in words are checked too: 18 stops may be "eighteen", not "seventeen"; "one of" is just English
  const say = story => setup({ geminiReplies: [[200, { story }]] }).post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(say('You logged eighteen stops and saw ninety-one species, one of them a Red-capped Robin.').status, 'story');
  assert.match(say('You logged seventeen stops.').reason, /\(17\)/);
  const creek = setup({ geminiReplies: [[200, { story: 'Nine Mile Creek gave you 46 species.' }]] })
    .post(JSON.stringify({ action: 'story', outing: { ...OUTING, best: { place: 'Nine Mile Creek', species: 46 } } }));
  assert.equal(creek.status, 'story', creek.reason);
  // Small distances get no allowance: walked 16 km, never 17
  assert.equal(setup({ geminiReply: [200, { story: 'You walked 17 km.' }] }).post(JSON.stringify({ action: 'story', outing: OUTING })).status, 'invalid');
});

test('story: a refused write-up gets one more try, told what was wrong; the note for it never reaches the website', () => {
  const crusade = [200, { story: 'Your best stop was Crusade Reservoir, with 46 species.' }];
  const right = [200, { story: 'Your best stop was Crusoe Reservoir, with 46 species.' }];
  // Wrong, then right: the second is used, and it was told which name was wrong
  const fixed = setup({ geminiReplies: [crusade, right] });
  const r = fixed.post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(r.status, 'story');
  assert.equal(r.story, 'Your best stop was Crusoe Reservoir, with 46 species.');
  assert.equal(fixed.calls.length, 2);
  assert.match(JSON.stringify(fixed.calls[1].opts.payload), /Your last attempt was refused because it wrote \W{1,6}Crusade\W{1,6}, which is not in the facts/);
  assert.equal(fixed.store.get(fixed.today), '2');                         // both count towards the day's allowance
  // Wrong twice: refused after the second, never a third, and without the note for the AI
  const twice = setup({ geminiReplies: [crusade, crusade] });
  const r2 = twice.post(JSON.stringify({ action: 'story', outing: OUTING }));
  assert.equal(r2.status, 'invalid');
  assert.equal(twice.calls.length, 2);
  assert.ok(!('problem' in r2));
  // The day's allowance has room for one call only: no second try
  const full = setup({ geminiReplies: [crusade, right], props: { ['USED_' + new Date().toISOString().slice(0, 10)]: '199' } });
  assert.equal(full.post(JSON.stringify({ action: 'story', outing: OUTING })).status, 'invalid');
  assert.equal(full.calls.length, 1);
});

test('story: a missing or oversized summary is refused before the AI is asked', () => {
  const { post, calls } = setup();
  for (const outing of [null, [], { ...OUTING, when: '' }, { ...OUTING, places: [] }, { ...OUTING, species: -1 }, { ...OUTING, species: 2.5 },
    { ...OUTING, lifers: Array(21).fill('Robin') }, { ...OUTING, places: ['x'.repeat(81)] }, { ...OUTING, kmOnFoot: 'far' }, { ...OUTING, best: { place: 'A' } }]) {
    assert.equal(post(JSON.stringify({ action: 'story', outing })).error, 'bad-request', JSON.stringify(outing).slice(0, 60));
  }
  assert.equal(calls.length, 0);
});

// ---------- share: a life list shared with friends under a code (stored by the Worker only) ----------
const SHARED = { name: '  Milo  ', made: '2026-11-28', totals: { species: 3, families: 2, countries: 1 },
  birds: [['eurrob1', '2025-01-02', 'GB'], ['Corvus cornix', '2025-03-04', 'GB'], ['eurrob1', '2025-05-05', 'GB'], ['mutswa', '', '']] };

test('share: a shared list is checked and tidied to just names, dates and countries', () => {
  const { run } = setup();
  const ok = run('checkShareSummary_(' + JSON.stringify(SHARED) + ')');
  assert.equal(ok.problem, '');
  assert.deepEqual(JSON.parse(JSON.stringify(ok.summary)), { v: 1, name: 'Milo', made: '2026-11-28', totals: { species: 3, families: 2, countries: 1 },
    birds: [['eurrob1', '2025-01-02', 'GB'], ['Corvus cornix', '2025-03-04', 'GB'], ['mutswa', '', '']] });   // a repeat dropped; species counted
  const bad = s => run('checkShareSummary_(' + JSON.stringify(s) + ')').problem;
  assert.ok(bad(null));
  assert.ok(bad({ ...SHARED, name: '' }));
  assert.ok(bad({ ...SHARED, name: 'x'.repeat(41) }));
  assert.ok(bad({ ...SHARED, birds: [] }));
  assert.ok(bad({ ...SHARED, birds: [['<script>', '', '']] }));
  assert.ok(bad({ ...SHARED, birds: [['eurrob1', 'yesterday', 'GB']] }));
  assert.ok(bad({ ...SHARED, birds: [['eurrob1', '', 'Great Britain']] }));
  assert.ok(bad({ ...SHARED, birds: [['eurrob1', '', 'GB', { home: '12 Acacia Avenue' }]] }) === '');   // extra fields simply aren't kept
  assert.ok(!JSON.stringify(run('checkShareSummary_(' + JSON.stringify({ ...SHARED, birds: [['eurrob1', '', 'GB', 'Acacia']] }) + ')').summary).includes('Acacia'));
  // Birding together: only scrambled fingerprints (10 hex characters), at most 5,000, repeats dropped
  assert.deepEqual(JSON.parse(JSON.stringify(run('checkShareSummary_(' + JSON.stringify({ ...SHARED, together: ['0123456789', 'abcdef0123', '0123456789'] }) + ')').summary.together)), ['0123456789', 'abcdef0123']);
  assert.ok(bad({ ...SHARED, together: ['2026-05-09|2612|81'] }));                  // never a day and place in the clear
  assert.ok(bad({ ...SHARED, together: Array(5001).fill('0123456789') }));
  assert.ok(bad({ ...SHARED, together: 'abcdef0123' }));
  assert.equal(run('checkShareSummary_(' + JSON.stringify({ ...SHARED, name: '<b>Milo</b>' }) + ')').summary.name, 'bMilo/b');   // no markup in names
  // The latest trip: dates, countries and species only
  const trip = { from: '2026-04-10', to: '2026-04-14', countries: ['ES', 'ES'], birds: ['hoopoe', 'Merops apiaster', 'hoopoe'] };
  assert.deepEqual(JSON.parse(JSON.stringify(run('checkShareSummary_(' + JSON.stringify({ ...SHARED, trip: { ...trip, place: 'Doñana' } }) + ')').summary.trip)),
    { from: '2026-04-10', to: '2026-04-14', countries: ['ES'], birds: ['hoopoe', 'Merops apiaster'] });   // repeats dropped, places not kept
  assert.ok(bad({ ...SHARED, trip: { ...trip, from: '2026-04-15' } }));       // ends before it starts
  assert.ok(bad({ ...SHARED, trip: { ...trip, countries: ['Spain'] } }));
  assert.ok(bad({ ...SHARED, trip: { ...trip, birds: [] } }));
  assert.ok(bad({ ...SHARED, trip: 'Spain' }));
  // A look: a palette colour and a bird
  assert.deepEqual(JSON.parse(JSON.stringify(run('checkShareSummary_(' + JSON.stringify({ ...SHARED, look: { colour: 'plum', bird: 'eurrob1', extra: 1 } }) + ')').summary.look)), { colour: 'plum', bird: 'eurrob1' });
  assert.ok(bad({ ...SHARED, look: { colour: '#ff0000' } }));
  assert.ok(bad({ ...SHARED, look: { bird: '<img>' } }));
  // Bests: counts, dates and areas
  const bests = { day: { date: '2025-04-12', species: 88, cc: 'ES' }, trip: { from: '2025-04-10', to: '2025-04-14', species: 140, countries: ['ES'] },
    place: { species: 210, cc: 'GB', state: 'GB-ENG', county: 'Suffolk', name: 'Minsmere <RSPB>', extra: 'x' }, logged: { key: 'eurrob1', lists: 312 },
    checklist: { date: '2025-05-10', species: 94, cc: 'GB', state: 'GB-ENG', county: 'Norfolk' } };
  assert.deepEqual(JSON.parse(JSON.stringify(run('checkShareSummary_(' + JSON.stringify({ ...SHARED, bests }) + ')').summary.bests)),
    { day: bests.day, trip: bests.trip, place: { species: 210, cc: 'GB', state: 'GB-ENG', county: 'Suffolk', name: 'Minsmere RSPB' }, logged: bests.logged,
      checklist: { date: '2025-05-10', species: 94, cc: 'GB', state: 'GB-ENG', county: 'Norfolk' } });   // a name only if given, without markup
  assert.ok(bad({ ...SHARED, bests: { day: { date: 'today', species: 5 } } }));
  assert.ok(bad({ ...SHARED, bests: { logged: { key: '<b>', lists: 3 } } }));
  assert.ok(bad({ ...SHARED, bests: { place: { species: -1 } } }));
  assert.ok(bad({ ...SHARED, bests: [] }));
});

test('share: what\'s new since a list\'s update before', () => {
  const { run } = setup();
  const now = { birds: [['eurrob1', '', ''], ['hoopoe', '', ''], ['mutswa', '', '']] };
  const since = p => JSON.parse(JSON.stringify(run('sharedSince_(' + JSON.stringify(now) + ', ' + JSON.stringify(p) + ')')));
  assert.deepEqual(since(JSON.stringify({ updated: 5, keys: ['eurrob1'] })), { updated: 5, added: ['hoopoe', 'mutswa'] });
  assert.deepEqual(since(JSON.stringify({ birds: [['eurrob1', '', ''], ['mutswa', '', '']] })), { updated: null, added: ['hoopoe'] });   // an older kept copy
  assert.equal(since(null), null);
  assert.equal(since('not json'), null);
});

test('share: codes are a bird and eight characters; the Apps Script copy has nowhere to keep lists, and says so', () => {
  const { run, post } = setup();
  const code = run('shareCode_([3, 0, 1, 2, 31, 30, 10, 20, 9, 0], "OWL")');
  assert.equal(code, 'OWL-012Z-YAM9');                                                    // a chosen bird
  assert.ok(run('SHARE_WORDS_.includes(shareCode_([3, 0, 1, 2, 31, 30, 10, 20, 9, 77]).split("-")[0])'));   // or one at random
  assert.ok(run('SHARE_CODE_.test("KINGFISHER-012Z-YAM9") && SHARE_CODE_.test("HUMMINGBIRD-012Z-YAM9")'));
  assert.ok(run('SHARE_CODE_.test("' + code + '")'));
  for (const c of ['owl-012Z-YAM9', 'OWL-012Z-YAMI', 'OWL012ZYAM9', 'X-0000-0000']) assert.ok(!run('SHARE_CODE_.test("' + c + '")'), c);
  // Request checks: a get needs a code; a delete or an update needs its edit key too
  assert.equal(post(JSON.stringify({ action: 'share', op: 'get', code: 'nope' })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'share', op: 'delete', code: code })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'share', op: 'put', code: code, summary: SHARED })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'share', op: 'steal', code: code })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'share', op: 'many', codes: ['nope'] })).error, 'bad-request');
  // A chosen bird must end a real bird's English name
  assert.equal(post(JSON.stringify({ action: 'share', op: 'put', word: 'BADGER', summary: SHARED })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'share', op: 'put', word: 'robin', summary: SHARED })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'share', op: 'recode', code: code })).error, 'bad-request');                 // needs the edit key
  assert.equal(post(JSON.stringify({ action: 'share', op: 'follow', code: code, from: code, editKey: '0'.repeat(32) })).error, 'bad-request');   // not yourself
  assert.equal(post(JSON.stringify({ action: 'share', op: 'follow', code: code, editKey: '0'.repeat(32) })).error, 'bad-request');               // whose
  assert.equal(post(JSON.stringify({ action: 'share', op: 'followers', code: code })).error, 'bad-request');                                     // needs the key
  assert.equal(post(JSON.stringify({ action: 'share', op: 'mine', code: code })).error, 'bad-request');                                          // needs the key
  assert.equal(post(JSON.stringify({ action: 'share', op: 'keep', code: code, editKey: '0'.repeat(32), mine: { friends: Array(201).fill({ code }) } })).error, 'bad-request');
  // A good request reaches Apps Script, which can't store it
  assert.equal(post(JSON.stringify({ action: 'share', op: 'get', code })).error, 'not-available');
});


test('share: the birds a code may start with are up to date with AviList (else run: node tools/build-share-words.js)', () => {
  const { run } = setup();
  const { shareWords } = require('../tools/build-share-words.js');
  const avilist = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs', 'data', 'avilist.json'), 'utf8'));
  assert.deepEqual(JSON.parse(run('JSON.stringify(SHARE_WORDS_)')), shareWords(avilist));
  for (const w of ['ROBIN', 'KINGFISHER', 'BEEEATER', 'HUMMINGBIRD', 'SWIFT', 'OWL']) assert.ok(run('SHARE_WORD_SET_.has("' + w + '")'), w);
});

test('query: a follow-up sends the question before and its checked query, and is remembered apart from the same words alone', () => {
  const { post, calls } = setup({ geminiReply: [200, { status: 'query', reason: 'Woodpeckers seen in Spain', table: 'species',
    filters: [{ field: 'family', op: 'contains', value: 'Woodpeckers' }, { field: 'countries', op: 'has', value: 'Spain' }], sortField: '', sortDir: 'desc' }] });
  const before = { question: 'Which woodpeckers have I seen?', query: { table: 'species', region: '', filters: [{ field: 'family', op: 'contains', value: 'Woodpeckers' }, { field: 'seen', op: 'eq', value: true }],
    sortField: '', sortDir: 'desc', limit: 25, columns: [] } };
  const r = post(JSON.stringify({ action: 'query', question: 'and which of those were in Spain?', previous: before }));
  assert.equal(r.status, 'query');
  const prompt = JSON.parse(calls[0].opts.payload).contents[0].parts[0].text;
  assert.match(prompt, /Earlier question: "Which woodpeckers have I seen\?"/);
  assert.match(prompt, /Its query: \{"table":"species"/);
  assert.match(prompt, /Question: "and which of those were in Spain\?"$/);
  // The earlier query is checked again: one that isn't allowed is turned away
  const bad = post(JSON.stringify({ action: 'query', question: 'and in Spain?', previous: { question: 'x', query: { table: 'secrets' } } }));
  assert.equal(bad.error, 'bad-request');
});

test('plan: places and distances checked, only they go to the AI, and the AI\'s stops kept only if they\'re given places', () => {
  const trip = { travel: 'car', hours: 4, places: [{ id: 'P1', name: 'Rainham Marshes', km: 6.04, birds: ['Bearded Reedling', 'Water Pipit'] },
    { id: 'P2', name: 'Wanstead Flats', km: 3, birds: ['Common Redstart'] }], between: [[0, 9.17], [9.17, 0]] };
  const { post, calls } = setup({ geminiReply: [200, { stops: [{ id: 'P2', minutes: 45, why: 'Common Redstart on the flats.' }, { id: 'P9', minutes: 60, why: 'Made up.' },
    { id: 'P1', minutes: 999, why: 'Bearded Reedling in the reeds.' }, { id: 'P2', minutes: 30, why: 'Again.' }], summary: 'Flats first, then the marshes.' }] });
  const r = post(JSON.stringify({ action: 'plan', trip: Object.assign({ start: { lat: 51.5, lng: 0 } }, trip) }));
  assert.equal(r.status, 'plan');
  assert.deepEqual(r.stops.map(s => [s.id, s.minutes]), [['P2', 45], ['P1', 60]]);     // made-up and repeated stops dropped; 999 minutes isn't believed
  const prompt = JSON.parse(calls[0].opts.payload).contents[0].parts[0].text;
  assert.match(prompt, /P1: Rainham Marshes \(6 km from the start\): Bearded Reedling, Water Pipit/);
  assert.ok(!/51\.5/.test(prompt), 'never the birder\'s position');
  const bad = t => post(JSON.stringify({ action: 'plan', trip: t })).error;
  assert.equal(bad(Object.assign({}, trip, { travel: 'jet' })), 'bad-request');
  assert.equal(bad(Object.assign({}, trip, { places: [Object.assign({}, trip.places[0], { id: 'X' }), trip.places[1]] })), 'bad-request');
  assert.equal(bad(Object.assign({}, trip, { between: [[0, 1]] })), 'bad-request');
});

test('plan by public transport: accepted, and the AI is told buses and trains, their speed and the waiting', () => {
  const trip = { travel: 'transit', hours: 4, places: [{ id: 'P1', name: 'Rainham Marshes', km: 6, birds: ['Bearded Reedling'] }], between: [[0]] };
  const { post, calls } = setup({ geminiReply: [200, { stops: [{ id: 'P1', minutes: 60, why: 'Bearded Reedling in the reeds.' }], summary: 'A trip to the marshes.' }] });
  const r = post(JSON.stringify({ action: 'plan', trip }));
  assert.equal(r.status, 'plan');
  const prompt = JSON.parse(calls[0].opts.payload).contents[0].parts[0].text;
  assert.match(prompt, /travelling by public transport, buses and trains \(about 20 km\/h on average, with about 10 minutes waiting for each\)/);
});

test('quizzes: a mixed one (some by picture, some by ear) is kept with a recording for each bird by ear', () => {
  const { run } = setup();
  const q = { by: 'mixed', mode: 'choice', level: 'hard', score: 2, birds: ['eurrob1', 'blkbir', 'sonthr1', 'eurwre1'],
    options: [['eurrob1', 'blkbir'], ['blkbir', 'eurrob1'], ['sonthr1', 'eurwre1'], ['eurwre1', 'sonthr1']], sounds: ['', '123', '', '456'] };
  const ok = run('checkQuiz_(' + JSON.stringify(q) + ')');
  assert.equal(ok.problem, '');
  assert.deepEqual(JSON.parse(JSON.stringify(ok.quiz.sounds)), ['', '123', '', '456']);
  const bad = x => run('checkQuiz_(' + JSON.stringify(Object.assign({}, q, x)) + ')').problem;
  assert.ok(bad({ sounds: ['', '', '', ''] }));                 // mixed needs a bird by ear…
  assert.ok(bad({ sounds: ['1', '2', '3', '4'] }));             // …and one by picture
  assert.ok(bad({ sounds: ['', 'x', '', '4'] }));
  assert.ok(bad({ by: 'smell' }));
});

test('species: every species eBird has recorded in a region, codes only, remembered', () => {
  const { post, calls } = setup({ props: { EBIRD_API_KEY: 'k' }, ebirdReply: [200, ['emu1', 'kookab1', '<script>', 42]] });
  const r = post(JSON.stringify({ action: 'species', region: 'AU-VIC' }));
  assert.deepEqual([r.ok, r.region, JSON.parse(JSON.stringify(r.species))], [true, 'AU-VIC', ['emu1', 'kookab1']]);
  assert.match(calls[0].url, /\/v2\/product\/spplist\/AU-VIC$/);
  post(JSON.stringify({ action: 'species', region: 'AU-VIC' }));
  assert.equal(calls.length, 1);                                       // the second time, from memory
  assert.equal(post(JSON.stringify({ action: 'species', region: 'Victoria' })).error, 'bad-request');
  assert.equal(post(JSON.stringify({ action: 'species', near: { lat: 1, lng: 1, km: 5 } })).error, 'bad-request');
});

test('share: the states each bird was seen in are kept, region codes only, and follow the list when a repeat is dropped', () => {
  const { run } = setup();
  const s = { name: 'Milo', birds: [['eurrob1', '', 'GB'], ['eurrob1', '', 'GB'], ['blkbir', '', 'GB']], states: { 'GB-ENG': [0, 2], 'GB-SCT': [1] } };
  const ok = run('checkShareSummary_(' + JSON.stringify(s) + ')');
  assert.equal(ok.problem, '');
  assert.deepEqual(JSON.parse(JSON.stringify(ok.summary.states)), { 'GB-ENG': [0, 1] });        // the repeat (place 1) dropped; blkbir is now place 1
  const bad = x => run('checkShareSummary_(' + JSON.stringify(Object.assign({}, s, x)) + ')').problem;
  assert.ok(bad({ states: { 'Victoria': [0] } }));
  assert.ok(bad({ states: { 'GB-ENG': [7] } }));
  assert.ok(bad({ states: { 'GB-ENG': ['Hyde Park'] } }));
  assert.ok(bad({ states: [] }));
});
