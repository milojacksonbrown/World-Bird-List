/**
 * ============================================================================
 *  LYREBIRD  —  the Life List AI middleman: lets the public website use Gemini safely
 * ============================================================================
 *
 *  Named after the lyrebird, famous for passing on sounds it has heard: it
 *  passes the website's questions to Gemini and the answers back.
 *
 *  The website is public, so it can't contain the Gemini API key: anyone could
 *  copy it from the page. Instead, the website sends bird names here, and this
 *  small Apps Script web app adds the key, asks Gemini, checks the answer and
 *  replies. See DASHBOARD-DESIGN.md ("AI design").
 *
 *  It's a separate Apps Script project from the spreadsheet, so its public web
 *  address can never touch the spreadsheet. It needs three files:
 *    - Lyrebird.gs (this file)
 *    - NameFixesAssistant.gs (shared: the name-fix prompt, the Gemini call, the checks)
 *    - AskYourList.gs (shared: the question prompt and the query checker)
 *  and the GEMINI_API_KEY in Project Settings ▸ Script Properties (plus GROQ_API_KEY
 *  if a Groq model is used, and EBIRD_API_KEY for Explore).
 *
 *  It does three jobs ("actions"):
 *    - nameFix: pick the AviList species an unmatched eBird name belongs to
 *    - query:   turn a question about your list into a checked query. Only the
 *               question is sent; the website runs the query on your data.
 *    - recent:  for Explore, the species eBird has had reported in a country, state or
 *               county in the last 30 days (no AI; remembered for an hour per place).
 *
 *  Deploy ▸ New deployment ▸ Web app, Execute as: Me, Who has access: Anyone.
 *
 *  Safety:
 *    - Only known actions, with size limits on everything (checkRequest_).
 *    - A daily cap on Gemini calls, shared by everyone (DAILY_CAP), and another on
 *      eBird requests for Explore (RECENT_CAP).
 *    - Gemini's answer is checked here (against the shortlist, or against the
 *      list of allowed tables and fields), and again by the website.
 *    - Nothing is stored except today's counts, for an hour each place's eBird answer, and
 *      for up to 6 hours (that day only) the checked search a question was turned into.
 *      Only the question's wording and the search are kept: never anyone's data.
 *
 *  Models: Gemini 3 Flash first; if it's out of free quota or busy, the
 *  backup Gemma 4 model answers instead. Script Property AI_MODELS can set
 *  another order, including Groq models (askAi_ in NameFixesAssistant.gs).
 *  A request counts once towards the daily cap, whichever model answers.
 */

const LYREBIRD = {
  // Shown when the web address is opened, so you can tell which code is live.
  // Change it whenever you publish a new version.
  VERSION: '2026-12-24c (shared with the Worker)',
  DAILY_CAP: 200,          // Gemini calls per day, for everyone together
  MAX_TEXT: 120,           // longest name accepted, in characters
  MAX_SHORTLIST: 20,       // most candidates accepted
  ACTIONS: ['nameFix', 'query', 'recent', 'story', 'hotspots', 'share', 'plan', 'species'],
  RECENT_CAP: 500,         // eBird requests per day for Explore, for everyone together
  RECENT_DAYS: 30,         // "recent" = reported in the last 30 days
  RECENT_CACHE_S: 3600,    // each place's answer is remembered for an hour
  HOTSPOT_CACHE_S: 86400,
  SPECIES_LIST_CACHE_S: 604800,  // every species ever recorded in a place changes slowly: remembered for a week (Apps Script keeps 6 hours at most)  // a place's list of hotspots changes slowly: remembered for a day
  MAX_HOTSPOTS: 20000,     // most hotspots passed on for one place (the most-birded first)
  SHARE_CAP: 300,
  FILE_MAX: 580000,        // your own eBird file for your other devices, sealed: up to about 3 MB before it's squeezed          // shared lists saved per day, for everyone together (reading them isn't counted)
  SHARE_MAX_BIRDS: 12000,  // most species in a shared list (every living bird is about 11,000)
  SHARE_DAYS: 365,         // a shared list not updated for a year is deleted
  SHARE_TRIP_BIRDS: 2000,
  SHARE_TOGETHER: 5000,
  PLAN_PLACES: 12,
  SHARE_STATES: 400,       // most states and provinces in a shared list         // most places offered to the AI for a plan    // most outing fingerprints shared (for "birded together")
  SHARE_MANY: 50,
  FOLLOW_CAP: 1000,
  SHARE_FRIENDS: 200,      // most friends kept for one code
  QUIZ_KEEP: 20,           // recent quizzes kept for each code
  QUIZ_CAP: 2000,          // quizzes saved per day, for everyone together        // "added you" notes per day, for everyone together          // most lists read in one request  // most species on a shared latest trip
  QUERY_CACHE_S: 21600,    // a question's checked answer is remembered for 6 hours (that day only)
};

/** Opening the web address in a browser shows that Lyrebird is running. */
function doGet() {
  return json_({ ok: true, service: 'Lyrebird (Life List AI middleman)', version: LYREBIRD.VERSION, actions: LYREBIRD.ACTIONS, usedToday: usedToday_(), dailyCap: LYREBIRD.DAILY_CAP });
}

/**
 * The website sends a JSON request here, e.g.
 *   { "action": "nameFix", "ebird": {"sci": "Corvus cornix", "common": "Hooded Crow"},
 *     "shortlist": [{"sci": "Corvus corone", "common": "Carrion Crow"}, …] }
 * Reply: { "ok": true, "status": "pick" | "none" | "invalid", "choice": 1, "reason": "…",
 *          "model": "gemini-3-flash-preview", "backup": false }
 *
 * or a question:
 *   { "action": "query", "question": "Which families have I seen less than 10% of?" }
 * Reply: { "ok": true, "status": "query", "query": {…}, "reason": "…" }
 *    or: { "ok": true, "status": "cannot" | "invalid", "reason": "…" }
 *
 * or the birds reported recently in a place (for Explore; no AI involved):
 *   { "action": "recent", "region": "GB-ENG-SUF" }
 * Reply: { "ok": true, "region": "GB-ENG-SUF", "days": 30, "species": [{ "code": "eurrob1", "date": "2026-11-17", "loc": "Minsmere RSPB" }, …] }
 *   (a birder's own place, which eBird calls a personal location, is marked "personal": true)
 * or one species' places in that region (Explore's "See other places"):
 *   { "action": "recent", "region": "GB-ENG-SUF", "species": "bewswa1" }
 * Reply: { "ok": true, "region": "GB-ENG-SUF", "species": "bewswa1", "days": 30,
 *          "places": [{ "loc": "Minsmere RSPB", "date": "2026-11-17", "lat": 52.2472, "lng": 1.6204, "hotspot": "L123" }, …] }
 * or the birds reported at one hotspot (its id as the region):
 *   { "action": "recent", "region": "L123456" }
 * or the eBird hotspots in a place, or around a point (for Explore's search box):
 *   { "action": "hotspots", "region": "GB-ENG" }   or   { "action": "hotspots", "near": { "lat": 52.2, "lng": 1.6, "km": 25 } }
 * Reply: { "ok": true, "region": "GB-ENG", "hotspots": [["L123", "Minsmere RSPB", 52.2472, 1.6204, 270, "GB-ENG-SFK"], …], "more": false }
 *   (id, name, position, species ever recorded, county or state; the most-birded first; "more" if some were left out)
 * or, instead of a region, around a point (for an area eBird files no sightings under; up to 50 km):
 *   { "action": "recent", "near": { "lat": 55.95, "lng": -2.75, "km": 25 } }   (and "species" too, if wanted)
 *
 * or a life list shared with friends, under a code (Cloudflare Worker only: see shareSummary_ and the Worker):
 *   { "action": "share", "op": "put", "summary": { … } }                      a new code: { ok, code, editKey }
 *   { "action": "share", "op": "put", "code": "…", "editKey": "…", "summary": { … } }   an update
 *   { "action": "share", "op": "get", "code": "…" }                           { ok, code, summary, updated }
 *   { "action": "share", "op": "delete", "code": "…", "editKey": "…" }
 *
 * or a few sentences about a day out (or a trip), from its summary (for "A day out"; see storyFacts_):
 *   { "action": "story", "outing": { "when": "9 May 2026", "places": ["Greater Bendigo", "Melbourne"], "species": 91,
 *     "stops": 18, "days": 1, "liferCount": 15, "lifers": ["Red-capped Robin", …], "birds": [], "kmOnFoot": 16.1,
 *     "kmBetween": 353, "best": { "place": "Crusoe Reservoir", "species": 46 } } }
 * Reply: { "ok": true, "status": "story", "story": "…" }  or  { "ok": true, "status": "invalid", "reason": "…" }
 *
 * or every species eBird has recorded in a country, state or county (for comparing lists with friends there):
 *   { "action": "species", "region": "AU-VIC" }        Reply: { "ok": true, "region": "AU-VIC", "species": ["emu1", …] }
 *
 * or a plan for an outing: places near the birder with the new-for-them birds reported at each, and how far
 * apart they are (never the birder's position); the AI chooses an order, and the page checks it (checkPlan_):
 *   { "action": "plan", "trip": { "travel": "car" (or "foot", "transit"), "hours": 4, "places": [{ "id": "P1", "name": "Rainham Marshes", "km": 6,
 *     "birds": ["Bearded Reedling", …] }, …], "between": [[0, 4.1, …], …] } }
 * Reply: { "ok": true, "status": "plan", "stops": [{ "id": "P1", "minutes": 60, "why": "…" }], "summary": "…" }
 *
 * Any may fail with: { "ok": false, "error": "bad-request" | "limit" | "not-configured" | "ai-unavailable" | "ebird-unavailable", "message": "…" }
 */
function doPost(e) {
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return json_({ ok: false, error: 'bad-request', message: 'The request was not valid JSON.' });
  }
  const req = checkRequest_(body);
  if (req.problem) return json_({ ok: false, error: 'bad-request', message: req.problem });
  if (req.action === 'recent') return json_(recentSightings_(req.region, req.species, req.near, req.notable));
  if (req.action === 'hotspots') return json_(hotspotList_(req.region, req.near));
  if (req.action === 'species') return json_(askEbird_(speciesListMemoKey_(req.region), speciesListUrl_(req.region), Math.min(LYREBIRD.SPECIES_LIST_CACHE_S, 21600), list => speciesListReply_(req.region, list)));
  // Shared lists need a database to live in, which only the Cloudflare Worker has
  if (req.action === 'share') return json_({ ok: false, error: 'not-available', message: 'Sharing works through the main Lyrebird only. Please try again later.' });

  // A question asked already today (the example questions, say): the same checked search,
  // straight from memory, without asking the AI again or using up the daily allowance
  const memoText = memoTextOf_(req);
  const remembered = memoText ? rememberedQuery_(memoText, new Date()) : null;
  if (remembered) return json_(remembered);

  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GEMINI_API_KEY') || '';
  if (!key && !props.getProperty('GROQ_API_KEY')) return json_({ ok: false, error: 'not-configured', message: 'The AI is not set up yet.' });
  if (!takeFromDailyAllowance_()) {
    return json_({ ok: false, error: 'limit', message: 'The AI limit for today has been reached. Please try again tomorrow.' });
  }

  try {
    // Both jobs say which model answered: the main one, or the backup (Gemma)
    // if the main one was out of quota or busy. See askAi_.
    if (req.action === 'query') {
      const reply = queryReply_(askAi_(buildQueryPrompt_(req.question, new Date(), req.previous), key, queryResponseSchema_()));
      if (reply.status === 'query') rememberQuery_(memoText, new Date(), reply);
      return json_(reply);
    }
    if (req.action === 'story') {
      let reply = storyReply_(askAi_(buildStoryPrompt_(req.outing), key, storyResponseSchema_()), req.outing);
      // Refused (a misspelt name, a number not in the facts)? One more try, told what was wrong, if the
      // day's allowance has room: it counts as an AI call like any other
      if (reply.status === 'invalid' && takeFromDailyAllowance_()) {
        reply = storyReply_(askAi_(storyRetryPrompt_(req.outing, reply.problem), key, storyResponseSchema_()), req.outing);
      }
      reply = storyOut_(reply);
      if (reply.status === 'story') rememberQuery_(memoText, new Date(), reply);
      return json_(reply);
    }
    if (req.action === 'plan') {
      const reply = planReply_(askAi_(buildPlanPrompt_(req.trip), key, planResponseSchema_()), req.trip);
      if (reply.status === 'plan') rememberQuery_(memoText, new Date(), reply);
      return json_(reply);
    }
    return json_(nameFixReply_(askAi_(buildAiPrompt_(req.ebird, req.shortlist), key), req));
  } catch (err) {
    return json_({ ok: false, error: 'ai-unavailable', message: String(err.message || err).slice(0, 200) });
  }
}

/**
 * Checks a request and keeps only what's needed. Pure: plain values in and out.
 * @return {{problem:string}|{problem:'', action:'nameFix', ebird:Object, shortlist:Array}|{problem:'', action:'query', question:string}}
 */
function checkRequest_(b) {
  const text = (v, required) => (typeof v === 'string' || (!required && v == null)) &&
    String(v == null ? '' : v).length <= LYREBIRD.MAX_TEXT && (!required || String(v).trim() !== '');
  const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

  if (!b || typeof b !== 'object' || Array.isArray(b)) return { problem: 'Missing request.' };
  if (!LYREBIRD.ACTIONS.includes(b.action)) return { problem: 'Unknown action.' };

  // Where, for Explore: around a point (lat, lng, and up to 50 km: eBird's limit), or an eBird region
  // code: a country (GB), a state (GB-ENG) or a county (GB-ENG-SUF), or (for recent) a hotspot (L123)
  const where = hotspotsToo => {
    if (b.near != null) {
      const n = b.near, num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi;
      if (!n || typeof n !== 'object' || !num(n.lat, -90, 90) || !num(n.lng, -180, 180) || !num(n.km, 1, 50)) return { problem: 'near must be { lat, lng, km } with km from 1 to 50.' };
      return { near: { lat: Math.round(n.lat * 1e3) / 1e3, lng: Math.round(n.lng * 1e3) / 1e3, km: Math.round(n.km) }, region: 'near' };
    }
    const ok = typeof b.region === 'string' && (/^[A-Z]{2}(-[A-Z0-9]{1,4}){0,2}$/.test(b.region) || (hotspotsToo && /^L\d{1,12}$/.test(b.region)));
    return ok ? { near: null, region: b.region } : { problem: 'The region must be an eBird region code, e.g. GB or GB-ENG-SUF' + (hotspotsToo ? ', or a hotspot, e.g. L123456.' : '.') };
  };

  if (b.action === 'share') {
    const op = b.op, codeOk = typeof b.code === 'string' && SHARE_CODE_.test(b.code), keyOk = typeof b.editKey === 'string' && /^[0-9a-f]{32}$/.test(b.editKey);
    // patch: change just your look or wants on your shared list, without sending the list again
    if (op === 'patch') {
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      const w = b.wants == null ? { problem: '' } : checkWants_(b.wants);
      if (w.problem) return { problem: w.problem };
      const l = b.look == null ? { problem: '' } : checkShareSummary_({ name: 'x', birds: [['eurrob1', '', '']], look: b.look });
      if (l.problem) return { problem: l.problem };
      return { problem: '', action: 'share', op, code: b.code, editKey: b.editKey, ...(b.wants != null ? { wants: w.wants } : {}), ...(b.look != null ? { look: l.summary.look } : {}) };
    }
    if (!['put', 'get', 'many', 'delete', 'recode', 'follow', 'followers', 'mine', 'keep', 'file', 'quiz', 'quizzes', 'flyway', 'flyways', 'score', 'scores', 'totals'].includes(op)) return { problem: 'That isn\'t a sharing job Lyrebird knows.' };
    // file: your own eBird file, sealed on your device (Lyrebird can't read it), for your other devices: kept with data,
    // fetched without. mark is its newest date and its size ("2026-11-27|00004321"), so an older file never replaces a newer one
    if (op === 'file') {
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      if (b.data == null) return { problem: '', action: 'share', op, code: b.code, editKey: b.editKey };
      if (typeof b.data !== 'string' || b.data.length < 40 || b.data.length > LYREBIRD.FILE_MAX || !/^[A-Za-z0-9+/]+=*$/.test(b.data)) return { problem: 'Your list is too big to keep for your other devices, or isn\'t in the expected form.' };
      if (typeof b.mark !== 'string' || !/^\d{4}-\d{2}-\d{2}\|\d{8}$/.test(b.mark)) return { problem: 'The list\'s date and size aren\'t in the expected form.' };
      return { problem: '', action: 'share', op, code: b.code, editKey: b.editKey, data: b.data, mark: b.mark };
    }
    // flyway: your result on a day's Flyway board (only the first finish counts); flyways: your friends' results that day
    const dayOk = typeof b.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.day);
    if (op === 'flyway') {
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      // hints are counted in halves (a word's first letter is half a hint), so up to 40 is 20 whole hints
      if (!dayOk || !Number.isInteger(b.seconds) || b.seconds < 1 || b.seconds > 86400 || !Number.isInteger(b.hints) || b.hints < 0 || b.hints > 40 ||
        !(typeof b.board === 'string' && /^[A-Z]{3,11}$/.test(b.board))) return { problem: 'The Flyway result isn\'t in the expected form.' };
      return { problem: '', action: 'share', op, code: b.code, editKey: b.editKey, day: b.day, seconds: b.seconds, hints: b.hints, board: b.board };
    }
    // score: your result in Field notes (a day's mystery bird: clues needed, and letters of its name shown after them; seconds) or Pecking Order (your best
    // streak, kept if it beats the last, and, with a day, your best that day); scores: your friends' results in one of them (Pecking Order: with a day,
    // that day's best streaks; without, the best ever)
    const gameOk = b.game === 'notes' || b.game === 'sizes' || b.game === 'giss' || b.game === 'hide';
    if (op === 'score') {
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      if (!gameOk) return { problem: 'That isn\'t a game Lyrebird keeps scores for.' };
      // The Hide: only numbers, never which birds (so friends can't spoil what's still to find). today: how many named on that
      // day's watch, how many of them scarce and rare, and whether its vagrant was found; book: the different birds in your
      // notebook, how many of them scarce, rare and vagrants, and how many watches. Each replaces the last.
      if (b.game === 'hide') {
        const h = checkHideScore_(b);
        return h.problem ? h : { problem: '', action: 'share', op, game: 'hide', code: b.code, editKey: b.editKey, day: b.day, today: h.today, book: h.book };
      }
      if (b.game === 'notes') {
        if (!dayOk || !Number.isInteger(b.clues) || b.clues < 1 || b.clues > 40 || !Number.isInteger(b.seconds) || b.seconds < 1 || b.seconds > 86400 ||
          !(typeof b.bird === 'string' && /^[A-Z][a-z]+ [a-z-]+$/.test(b.bird))) return { problem: 'The Field notes result isn\'t in the expected form.' };
        return { problem: '', action: 'share', op, game: 'notes', code: b.code, editKey: b.editKey, day: b.day, clues: b.clues, seconds: b.seconds, bird: b.bird };
      }
      // GISS: a day's ten silhouettes (points out of 30, seconds); only the first finish counts
      if (b.game === 'giss') {
        if (!dayOk || !Number.isInteger(b.points) || b.points < 0 || b.points > 30 || !Number.isInteger(b.seconds) || b.seconds < 1 || b.seconds > 86400) return { problem: 'The GISS result isn\'t in the expected form.' };
        return { problem: '', action: 'share', op, game: 'giss', code: b.code, editKey: b.editKey, day: b.day, points: b.points, seconds: b.seconds };
      }
      if (!Number.isInteger(b.best) || b.best < 1 || b.best > 10000) return { problem: 'The streak isn\'t in the expected form.' };
      const daily = b.day != null || b.today != null;
      if (daily && (!dayOk || !Number.isInteger(b.today) || b.today < 1 || b.today > b.best)) return { problem: 'Today\'s streak isn\'t in the expected form.' };
      return { problem: '', action: 'share', op, game: 'sizes', code: b.code, editKey: b.editKey, best: b.best, ...(daily ? { day: b.day, today: b.today } : {}) };
    }
    if (op === 'scores') {
      const ok = gameOk && (b.game === 'sizes' ? b.day == null || dayOk : dayOk) && Array.isArray(b.codes) && b.codes.length >= 1 && b.codes.length <= LYREBIRD.SHARE_MANY &&
        b.codes.every(c => typeof c === 'string' && SHARE_CODE_.test(c));
      return ok ? { problem: '', action: 'share', op, game: b.game, ...(b.day != null ? { day: b.day } : {}), codes: [...new Set(b.codes)] }
        : { problem: 'Give a game (and, for Field notes and GISS, a day) and 1 to ' + LYREBIRD.SHARE_MANY + ' sharing codes.' };
    }
    // totals: you and your friends at one game, all time (every quiz or day added up). day: today where you are, so a day
    // still being played isn't won yet
    if (op === 'totals') {
      const ok = dayOk && (gameOk || b.game === 'quiz' || b.game === 'flyway') && Array.isArray(b.codes) && b.codes.length >= 1 && b.codes.length <= LYREBIRD.SHARE_MANY &&
        b.codes.every(c => typeof c === 'string' && SHARE_CODE_.test(c));
      return ok ? { problem: '', action: 'share', op, game: b.game, day: b.day, codes: [...new Set(b.codes)] } : { problem: 'Give a game, today\'s date and 1 to ' + LYREBIRD.SHARE_MANY + ' sharing codes.' };
    }
    if (op === 'flyways') {
      const ok = dayOk && Array.isArray(b.codes) && b.codes.length >= 1 && b.codes.length <= LYREBIRD.SHARE_MANY && b.codes.every(c => typeof c === 'string' && SHARE_CODE_.test(c));
      return ok ? { problem: '', action: 'share', op, day: b.day, codes: [...new Set(b.codes)] } : { problem: 'Give a day and 1 to ' + LYREBIRD.SHARE_MANY + ' sharing codes.' };
    }
    // quiz: a quiz you've played, saved so friends can play exactly the same one (or, with id, who it challenges);
    // quizzes: your friends' recent quizzes, by their codes
    if (op === 'quiz') {
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      const q = checkQuiz_(b.quiz);
      if (q.problem) return { problem: q.problem };
      if (b.id != null && !(typeof b.id === 'string' && /^[0-9A-Z]{8}$/.test(b.id))) return { problem: 'That isn\'t a quiz.' };
      return { problem: '', action: 'share', op, code: b.code, editKey: b.editKey, id: b.id || '', quiz: q.quiz };
    }
    if (op === 'quizzes') {
      const ok = Array.isArray(b.codes) && b.codes.length >= 1 && b.codes.length <= LYREBIRD.SHARE_MANY && b.codes.every(c => typeof c === 'string' && SHARE_CODE_.test(c));
      return ok ? { problem: '', action: 'share', op, codes: [...new Set(b.codes)] } : { problem: 'Give 1 to ' + LYREBIRD.SHARE_MANY + ' sharing codes.' };
    }
    // mine: your own friends and settings, for another device (proved by your edit key); keep: save them
    if (op === 'mine') return codeOk && keyOk ? { problem: '', action: 'share', op, code: b.code, editKey: b.editKey } : { problem: 'A code and its edit key are needed.' };
    if (op === 'keep') {
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      const kept = checkKept_(b.mine);
      return kept.problem ? { problem: kept.problem } : { problem: '', action: 'share', op, code: b.code, editKey: b.editKey, mine: kept.mine };
    }
    // follow: "I (from, proved by my edit key) have added you (code)", so you can add me back;
    // followers: who has added me (proved by my edit key), each told once
    if (op === 'follow') {
      const fromOk = typeof b.from === 'string' && SHARE_CODE_.test(b.from);
      return codeOk && fromOk && keyOk && b.code !== b.from ? { problem: '', action: 'share', op, code: b.code, from: b.from, editKey: b.editKey }
        : { problem: 'A friend\'s code, your own code and your edit key are needed.' };
    }
    if (op === 'followers') return codeOk && keyOk ? { problem: '', action: 'share', op, code: b.code, editKey: b.editKey } : { problem: 'A code and its edit key are needed.' };
    if (op === 'many') {   // several friends' lists in one request, for the leaderboard
      const ok = Array.isArray(b.codes) && b.codes.length >= 1 && b.codes.length <= LYREBIRD.SHARE_MANY && b.codes.every(c => typeof c === 'string' && SHARE_CODE_.test(c));
      return ok ? { problem: '', action: 'share', op, codes: [...new Set(b.codes)] } : { problem: 'Give 1 to ' + LYREBIRD.SHARE_MANY + ' sharing codes.' };
    }
    if (op === 'get') return codeOk ? { problem: '', action: 'share', op, code: b.code } : { problem: 'That isn\'t a sharing code.' };
    if (op === 'delete') return codeOk && keyOk ? { problem: '', action: 'share', op, code: b.code, editKey: b.editKey } : { problem: 'A code and its edit key are needed.' };
    if (op === 'recode') {   // the same list under a new code (a new bird, or another surprise); the old code stops working
      if (!(codeOk && keyOk)) return { problem: 'A code and its edit key are needed.' };
      if (b.word != null && b.word !== '' && !(typeof b.word === 'string' && SHARE_WORD_SET_.has(b.word))) return { problem: 'That bird can\'t start a code.' };
      return { problem: '', action: 'share', op, code: b.code, editKey: b.editKey, word: b.word || '' };
    }
    if (b.code != null && !(codeOk && keyOk)) return { problem: 'To update a shared list, give its code and edit key.' };
    // A chosen bird for a new code: a word that ends a real bird's English name
    if (b.word != null && b.word !== '' && !(typeof b.word === 'string' && SHARE_WORD_SET_.has(b.word))) return { problem: 'That bird can\'t start a code.' };
    const checked = checkShareSummary_(b.summary);
    if (checked.problem) return { problem: checked.problem };
    return { problem: '', action: 'share', op, code: b.code || '', editKey: b.editKey || '', word: b.code ? '' : b.word || '', summary: checked.summary };
  }

  if (b.action === 'species') {
    if (b.near != null) return { problem: 'A species list is for a region, not a point.' };
    const w = where(false);
    return w.problem ? { problem: w.problem } : { problem: '', action: 'species', region: w.region };
  }

  if (b.action === 'hotspots') {
    const w = where(false);
    return w.problem ? { problem: w.problem } : { problem: '', action: 'hotspots', region: w.region, near: w.near };
  }

  if (b.action === 'recent') {
    const w = where(true);
    if (w.problem) return { problem: w.problem };
    const near = w.near;
    // Optional: one species (its eBird code, e.g. bewswa1), for the places it was reported
    if (b.species != null && (typeof b.species !== 'string' || !/^[a-z0-9]{3,12}$/.test(b.species))) return { problem: 'The species must be an eBird species code, e.g. eurrob1.' };
    // Optional: only the rarities (what eBird's reviewers flag as notable there), not for one species
    if (b.notable != null && typeof b.notable !== 'boolean') return { problem: 'notable must be true or false.' };
    if (b.notable && b.species) return { problem: 'Ask for rarities or for one species, not both.' };
    return { problem: '', action: 'recent', region: w.region, near, species: b.species || '', notable: !!b.notable };
  }

  if (b.action === 'story') {
    const o = b.outing;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { problem: 'The day out is missing.' };
    const str = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
    const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
    const names = (v, n) => v == null || (Array.isArray(v) && v.length <= n && v.every(x => str(x, 80)));
    const km = v => v == null || (typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100000);
    if (!str(o.when, 60) || !Array.isArray(o.places) || !o.places.length || !names(o.places, 8) || !int(o.species, 5000) ||
        !int(o.stops, 2000) || !int(o.days, 366) || !int(o.liferCount || 0, 5000) || !names(o.lifers, 20) || !names(o.birds, 12) ||
        !km(o.kmOnFoot) || !km(o.kmBetween) || !km(o.kmTravelled) || (o.best != null && !(typeof o.best === 'object' && str(o.best.place, 80) && int(o.best.species, 5000)))) {
      return { problem: 'The day out has missing, wrong or too-long details.' };
    }
    // Only these go on, tidied, and distances rounded (so the AI is never given false precision)
    return { problem: '', action: 'story', outing: {
      when: clean(o.when), places: o.places.map(clean), species: o.species, stops: o.stops, days: o.days,
      liferCount: o.liferCount || 0, lifers: (o.lifers || []).map(clean), birds: (o.birds || []).map(clean),
      kmOnFoot: o.kmOnFoot == null ? null : o.kmOnFoot < 10 ? Math.round(o.kmOnFoot * 10) / 10 : Math.round(o.kmOnFoot),
      kmBetween: o.kmBetween == null ? null : aboutKm_(o.kmBetween),
      kmTravelled: o.kmTravelled == null ? null : aboutKm_(o.kmTravelled),
      best: o.best == null ? null : { place: clean(o.best.place), species: o.best.species } } };
  }

  if (b.action === 'query') {
    if (typeof b.question !== 'string' || !b.question.trim()) return { problem: 'The question is missing.' };
    if (b.question.length > ASK.MAX_QUESTION) return { problem: 'The question is too long (at most ' + ASK.MAX_QUESTION + ' characters).' };
    // A follow-up: the question before and the query it became, checked again here like any query
    let previous = null;
    if (b.previous != null) {
      const p = b.previous;
      if (typeof p !== 'object' || Array.isArray(p) || typeof p.question !== 'string' || !p.question.trim() || p.question.length > ASK.MAX_QUESTION) {
        return { problem: 'The earlier question is missing or too long.' };
      }
      const q = checkQuery_(p.query);
      if (q.problem) return { problem: 'The earlier query isn\'t valid: ' + q.problem };
      previous = { question: clean(p.question), query: q.query };
    }
    return Object.assign({ problem: '', action: 'query', question: clean(b.question) }, previous ? { previous } : {});      // only the questions go on
  }

  if (b.action === 'plan') {
    const t = b.trip;
    if (!t || typeof t !== 'object' || Array.isArray(t)) return { problem: 'The trip is missing.' };
    const str = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
    const km = v => typeof v === 'number' && isFinite(v) && v >= 0 && v <= 300;
    const places = Array.isArray(t.places) ? t.places : [];
    if (!['foot', 'car', 'transit'].includes(t.travel) || !(typeof t.hours === 'number' && t.hours >= 1 && t.hours <= 12) ||
        !places.length || places.length > LYREBIRD.PLAN_PLACES ||
        !places.every((p, k) => p && p.id === 'P' + (k + 1) && str(p.name, 80) && km(p.km) && Array.isArray(p.birds) && p.birds.length >= 1 && p.birds.length <= 15 && p.birds.every(n => str(n, 60))) ||
        !Array.isArray(t.between) || t.between.length !== places.length || !t.between.every(r => Array.isArray(r) && r.length === places.length && r.every(km))) {
      return { problem: 'The trip has missing, wrong or too-long details.' };
    }
    const one = v => Math.round(v * 10) / 10;
    return { problem: '', action: 'plan', trip: { travel: t.travel, hours: t.hours,
      places: places.map(p => ({ id: p.id, name: clean(p.name), km: one(p.km), birds: p.birds.map(clean) })), between: t.between.map(r => r.map(one)) } };
  }

  // nameFix
  const e = b.ebird;
  if (!e || typeof e !== 'object' || !text(e.sci, true) || !text(e.common, false)) {
    return { problem: 'The eBird name is missing or too long.' };
  }
  if (!Array.isArray(b.shortlist) || !b.shortlist.length || b.shortlist.length > LYREBIRD.MAX_SHORTLIST) {
    return { problem: 'The shortlist must have 1 to ' + LYREBIRD.MAX_SHORTLIST + ' candidates.' };
  }
  if (!b.shortlist.every(c => c && typeof c === 'object' && text(c.sci, true) && text(c.common, false))) {
    return { problem: 'A shortlist name is missing or too long.' };
  }
  return {
    problem: '',
    action: b.action,
    ebird: { sci: clean(e.sci), common: clean(e.common) },                      // only the names go on
    shortlist: b.shortlist.map(c => ({ sci: clean(c.sci), common: clean(c.common) })),
  };
}

/**
 * The species reported in a region in the last RECENT_DAYS days, from eBird, for Explore.
 * Uses the eBird key in Script Properties (EBIRD_API_KEY); remembers each region's answer
 * for an hour, so repeated clicks don't call eBird again; and has its own daily cap.
 * Only what the website needs is passed on: species code, last date, and the place.
 */
function recentSightings_(region, species, near, notable) {
  return askEbird_(recentMemoKey_(region, species, near, notable), recentUrl_(region, species, near, notable), LYREBIRD.RECENT_CACHE_S,
    sightings => species ? placesReply_(region, species, sightings) : recentReply_(region, sightings, notable));
}

/** Explore's search box: the eBird hotspots in a place or around a point (see hotspotsReply_). */
function hotspotList_(region, near) {
  return askEbird_(hotspotsMemoKey_(region, near), hotspotsUrl_(region, near), LYREBIRD.HOTSPOT_CACHE_S, list => hotspotsReply_(region, list));
}

/**
 * Asks eBird (key from Script Properties, in a header), within Explore's daily cap, and passes on
 * only what shape() keeps; remembered for cacheS seconds, so repeated asks don't call eBird again.
 */
function askEbird_(memo, url, cacheS, shape) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get(memo);
  if (cached) return JSON.parse(cached);
  const key = PropertiesService.getScriptProperties().getProperty('EBIRD_API_KEY') || '';
  if (!key) return { ok: false, error: 'not-configured', message: 'Explore is not set up yet (no eBird key).' };
  if (!takeFromDailyAllowance_('RECENT_', LYREBIRD.RECENT_CAP)) {
    return { ok: false, error: 'limit', message: 'Explore has reached its limit for today. Please try again tomorrow.' };
  }
  const res = UrlFetchApp.fetch(url, { headers: { 'X-eBirdApiToken': key }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'ebird-unavailable', message: 'eBird answered ' + res.getResponseCode() + '.' };
  const out = shape(JSON.parse(res.getContentText()));
  try { cache.put(memo, JSON.stringify(out), cacheS); } catch (e) { /* too big to remember (over 100 KB): fine */ }
  return out;
}

// ---------------------------------------------------------------------------
//  Replies, shared with the Cloudflare Worker version of Lyrebird (worker/),
//  so both answer in exactly the same way. Pure: plain values in and out.
// ---------------------------------------------------------------------------

/** The reply to a question, from the AI's answer ({text, model, backup}), checked by readQueryAnswer_. */
function queryReply_(ai) {
  const ans = readQueryAnswer_(ai.text);
  return ans.status === 'query'
    ? { ok: true, status: 'query', query: ans.query, reason: ans.reason, model: ai.model, backup: ai.backup }
    : { ok: true, status: ans.status, reason: ans.reason, model: ai.model, backup: ai.backup };
}

/** The reply to a name fix, from the AI's answer, checked against the shortlist by parseAiAnswer_. */
function nameFixReply_(ai, req) {
  const ans = parseAiAnswer_(ai.text, req.shortlist);
  // The candidate's number (1 = first). Worked out here too, so an older copy of
  // NameFixesAssistant.gs (whose answers don't include it) still gives the right number.
  const choice = ans.status !== 'pick' ? 0
    : (ans.choice || req.shortlist.findIndex(c => c.sci === ans.pick.sci) + 1);
  return { ok: true, status: ans.status, choice, reason: ans.reason, model: ai.model, backup: ai.backup };
}

// ---------- A day out: a few sentences about it, from its summary only ----------

/**
 * A distance rounded the way a person would say it, so the AI is given no false precision and its
 * own "about" matches: to 0.1 km under 10, the km under 100, then the nearest 10, and 100 from 1,000.
 */
function aboutKm_(k) {
  return k < 10 ? Math.round(k * 10) / 10 : k < 100 ? Math.round(k) : k < 1000 ? Math.round(k / 10) * 10 : Math.round(k / 100) * 100;
}

/** The facts the AI is given, one per line (and the only numbers its answer may use). */
function storyFacts_(o) {
  const lines = ['When: ' + o.when + (o.days > 1 ? ' (' + o.days + ' days)' : ''),
    'Where: ' + o.places.join(', '),
    'Species seen: ' + o.species + ', across ' + o.stops + ' checklist' + (o.stops === 1 ? '' : 's') + ' (stops)'];
  if (o.liferCount) lines.push('Lifers (species seen for the first time ever): ' + o.liferCount + (o.lifers.length ? ', including ' + o.lifers.join(', ') : ''));
  else lines.push('Lifers: none');
  if (o.birds.length) lines.push('Other notable birds: ' + o.birds.join(', '));
  if (o.best) lines.push('Best stop: ' + o.best.place + ', with ' + o.best.species + ' species');
  if (o.kmOnFoot != null) lines.push('Walked on travelling counts: ' + o.kmOnFoot + ' km');
  if (o.kmTravelled) lines.push('Distance travelled in all: about ' + o.kmTravelled + ' km (between stops, plus walked or driven on the checklists)');
  if (o.kmBetween) lines.push('Travelled between stops: about ' + o.kmBetween + ' km, as the crow flies');
  return lines.join('\n');
}

/** The prompt for a day out's write-up. */
function buildStoryPrompt_(o) {
  return 'You write the opening lines of a birdwatcher\'s trip report, from the facts below.\n\n' + storyFacts_(o) + '\n\n' +
    'Rules:\n' +
    '- Use only these facts. Never add birds, places, weather, times, behaviour or numbers that are not listed.\n' +
    '- Copy the names of places and birds exactly as they are written here.\n' +
    '- Write 2 or 3 sentences, at most 70 words, addressed to the birder as "you".\n' +
    '- Warm and plain, in British English. No emoji, hashtags or exclamation marks.\n' +
    '- Mention a lifer or two by name if there are any.\n' +
    '- Write every number in digits exactly as given (7 checklists, never "seven"; 6800 or 6,800, never "6.8 thousand").\n' +
    'Reply as JSON: {"story": "..."}';
}

/**
 * A second try at a write-up the checks refused: the same prompt, plus what was wrong with the first
 * ("it wrote \"Crusade\", which is not in the facts"), so the AI can put it right. Only ever once.
 */
function storyRetryPrompt_(o, problem) {
  return buildStoryPrompt_(o).replace(/\nReply as JSON/, '\n- Your last attempt was refused because ' + problem +
    '. Write it again, copying every name and number exactly as it is written in the facts.\nReply as JSON');
}

/** The reply as the website gets it: the note for a second try stays here. */
/** What a request is remembered by (a question, with the one before if it's a follow-up; a day out; a plan), or '' for none. */
function memoTextOf_(req) {
  if (req.action === 'query') return req.previous ? 'follow ' + JSON.stringify(req.previous) + ' ' + req.question : req.question;
  if (req.action === 'story') return storyMemoText_(req.outing);
  if (req.action === 'plan') return 'plan ' + JSON.stringify(req.trip);
  return '';
}

/**
 * Plan my trip: the AI chooses which places to visit, in what order and for how long, from the places it's given.
 * The page checks the answer against the same places (checkPlan_ in dashboard-data.js): the time it takes, the birds,
 * and that every place is one of these.
 */
// How each way of getting around is put to the AI (the same speeds as PLAN_SPEED_ in the website's dashboard-data.js)
const PLAN_TRAVEL_WORDS_ = {
  foot: 'on foot (about 4 km/h)',
  car: 'by car (about 40 km/h on average, with parking)',
  transit: 'by public transport, buses and trains (about 20 km/h on average, with about 10 minutes waiting for each)',
};
function buildPlanPrompt_(t) {
  return [
    'You plan a birdwatching outing for a birder who wants to see birds new to their life list (lifers).',
    'They have ' + t.hours + ' hours, travelling ' + PLAN_TRAVEL_WORDS_[t.travel] + '.',
    'Below are places near them, with the lifers reported at each in the last 30 days, and distances in km',
    '(straight lines: real routes are about a third longer).',
    '',
    t.places.map(p => p.id + ': ' + p.name + ' (' + p.km + ' km from the start): ' + p.birds.join(', ')).join('\n'),
    '',
    'Distances between places, in the order above:',
    t.between.map((r, k) => t.places[k].id + ': ' + r.join(', ')).join('\n'),
    '',
    'Choose the stops (one or more of these places, each once) and their order, to give the best chance of the most',
    'lifers in the time, counting travel. Allow 30 to 120 minutes at a stop: more where there are more birds.',
    'Use only these places, by their ids. For each stop write "why": one short sentence that names only birds',
    'listed at that place. "summary": one or two sentences about the plan, with no numbers.',
    'Reply as JSON: {"stops": [{"id": "P1", "minutes": 60, "why": "..."}], "summary": "..."}',
  ].join('\n');
}
function planResponseSchema_() {
  return { type: 'OBJECT', properties: {
    stops: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, minutes: { type: 'INTEGER' }, why: { type: 'STRING' } }, required: ['id', 'minutes', 'why'] } },
    summary: { type: 'STRING' } }, required: ['stops', 'summary'] };
}
/** Reads the AI's plan: its stops must be places it was given, each once; the rest is checked by the page. */
function planReply_(ai, t) {
  let raw = null;
  try { raw = JSON.parse(ai.text); } catch (e) { raw = null; }
  const ids = new Set(t.places.map(p => p.id)), seen = new Set(), stops = [];
  (raw && Array.isArray(raw.stops) ? raw.stops : []).forEach(s => {
    if (!s || !ids.has(s.id) || seen.has(s.id)) return;
    seen.add(s.id);
    const minutes = Math.round(Number(s.minutes));
    stops.push({ id: s.id, minutes: minutes >= 15 && minutes <= 240 ? minutes : 60, why: String(s.why || '').replace(/\s+/g, ' ').trim().slice(0, 240) });
  });
  const out = { ok: true, model: ai.model || '', backup: !!ai.backup };
  if (!stops.length) return Object.assign(out, { status: 'invalid', reason: 'The AI didn\'t choose any of the places.' });
  return Object.assign(out, { status: 'plan', stops: stops.slice(0, t.places.length), summary: String((raw && raw.summary) || '').replace(/\s+/g, ' ').trim().slice(0, 400) });
}

const storyOut_ = reply => { const out = Object.assign({}, reply); delete out.problem; return out; };

function storyResponseSchema_() {
  return { type: 'OBJECT', properties: { story: { type: 'STRING' } }, required: ['story'] };
}

/** What's remembered for the day (so asking again about the same day out doesn't call the AI again). */
function storyMemoText_(o) {
  return 'story ' + JSON.stringify(o);
}

// Words that may start a sentence without being a name from the facts
const STORY_WORDS_ = ('A An And As At Across After Along Among All Before Between Both But By During Each Every For From Here ' +
  'Highlights In Including It Its Later Meanwhile Nearly Of On Over Some That The Their Then There This Throughout To ' +
  'Together Walking While With You Your').split(' ');

/**
 * The reply to a write-up, checked against the facts it was written from: every number in it must
 * be one of theirs, and every capitalised word (a name) must appear in them, so a made-up count,
 * or a misspelt or invented place or bird ("Crusade Reservoir" for Crusoe), never reaches the page.
 */
function storyReply_(ai, o) {
  let story = '';
  try { story = String(JSON.parse(ai.text).story || ''); } catch (e) { story = ''; }
  story = story.replace(/\s+/g, ' ').trim().slice(0, 700);
  const out = { ok: true, model: ai.model, backup: ai.backup };
  if (!story) return Object.assign(out, { status: 'invalid', reason: 'The AI didn\'t write anything usable. Try again.', problem: 'it wrote nothing usable' });
  // "6,800" and "6 800" (any kind of space between the thousands) are one number, 6800
  const numbers = t => (t.replace(/(\d)[,\s\u00a0\u2009\u202f](?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) || []);
  // Numbers written as words are numbers too ("seven checklists" is checked as 7). Not "one", which
  // is as often a word as a count ("one of your lifers")
  const UNITS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const inDigits = t => t.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\u2010\u2011 ](one|two|three|four|five|six|seven|eight|nine))?\b/gi,
    (m, ten, unit) => String(TENS[ten.toLowerCase()] + (unit ? UNITS.indexOf(unit.toLowerCase()) : 0)))
    .replace(/\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/gi,
      m => String(UNITS.indexOf(m.toLowerCase())));
  const facts = storyFacts_(o);
  const allowed = new Set(numbers(facts).concat(numbers(inDigits(facts))));   // "Nine Mile Creek" in the facts allows its 9
  // A figure the facts give as "about" (the distances) may be rounded a little more, as people do:
  // "about 23,000 km" for about 23,400 is fine, within 2%. Counts (species, lifers, stops) stay exact.
  const rough = facts.split('\n').filter(line => /\babout\b/.test(line)).flatMap(numbers).map(Number).filter(n => n >= 100);
  const near = n => rough.some(a => Math.abs(Number(n) - a) <= a * 0.02);
  const strange = numbers(inDigits(story)).filter(n => !allowed.has(n) && !near(n));
  if (strange.length) {
    return Object.assign(out, { status: 'invalid', reason: 'The write-up gave a number that isn\'t in your data (' + strange[0] + '), so it wasn\'t used. Try again.',
      problem: 'it gave the number ' + strange[0] + ', which is not in the facts' });
  }
  const words = t => t.replace(/[\u2010\u2011\u2012\u2013]/g, '-').match(/[A-Z][A-Za-z'’-]*/g) || [];
  // Each name from the facts, and its parts too: eBird joins a hotspot's name to its area with dashes
  // ("Kaeng Krachan NP--stream crossings"), and "Kaeng Krachan NP's" is a fair way to write it
  const known = new Set(words(facts).flatMap(w => [w].concat(w.split(/-+/).filter(Boolean))).map(w => w.toLowerCase())
    .concat(STORY_WORDS_.map(w => w.toLowerCase())));
  const unknown = words(story).filter(w => !known.has(w.toLowerCase()) && !known.has(w.toLowerCase().replace(/['’]s$/, '')));
  if (unknown.length) {
    return Object.assign(out, { status: 'invalid', reason: 'The write-up named something that isn\'t in your data ("' + unknown[0] + '"), so it wasn\'t used. Try again.',
      problem: 'it wrote "' + unknown[0] + '", which is not in the facts' });
  }
  return Object.assign(out, { status: 'story', story });
}

// ---------- Lists shared with friends ----------

// A sharing code: a bird's name and eight letters or digits (no I, L, O or U, which look like others),
// e.g. SWIFT-K7Q4-M2XD. The bird is chosen by its sharer (from their own birds) or at random; the eight
// characters are always random: 40 bits, unguessable at Lyrebird's rate limits, and readable aloud
const SHARE_CODE_ = /^[A-Z]{3,12}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;
// ---- SHARE_WORDS_: written by tools/build-share-words.js from AviList; not edited by hand ----
const SHARE_WORDS_ = (
  'ACCENTOR,ADJUTANT,AKALAT,AKEKEE,AKEPA,AKIAPOLAAU,AKIKIKI,AKOHEKOHE,ALAUAHIO,ALBATROSS,ALETHE,AMAKIHI,AMAZON,ANHINGA,ANI,ANIANIAU,ANTBIRD,' +
  'ANTPECKER,ANTPIPIT,ANTPITTA,ANTSHRIKE,ANTTHRUSH,ANTVIREO,ANTWREN,APALIS,APAPANE,APOSTLEBIRD,ARACARI,ARGUS,ASITY,ASTRAPIA,ATTILA,AUK,' +
  'AUKLET,AVADAVAT,AVOCET,AVOCETBILL,AWLBILL,BABAX,BABBLER,BALICASSIAO,BAMBOOWREN,BANANAQUIT,BARBET,BARBTAIL,BARBTHROAT,BAREEYE,BARWING,' +
  'BATELEUR,BATIS,BAYWING,BAZA,BECARD,BEEEATER,BELLBIRD,BENTBILL,BERNIERIA,BERRYEATER,BERRYHUNTER,BERRYPECKER,BESRA,BISHOP,BITTERN,BLACKBIRD,' +
  'BLACKCAP,BLACKEYE,BLACKSTART,BLACKTHROAT,BLOSSOMCROWN,BLUEBILL,BLUEBIRD,BLUEBONNET,BLUETAIL,BLUETHROAT,BOATBILL,BOBOLINK,BOBWHITE,BOKIKOKIKO,' +
  'BOKMAKIERIE,BOOBOOK,BOOBY,BOUBOU,BOWERBIRD,BRAMBLING,BRILLIANT,BRISTLEBILL,BRISTLEBIRD,BRISTLEFRONT,BRISTLEHEAD,BROADBILL,BROLGA,BRONZEWING,' +
  'BROWNBUL,BROWNLET,BRUBRU,BRUSHFINCH,BRUSHRUNNER,BRUSHTURKEY,BUDGERIGAR,BUFFLEHEAD,BULBUL,BULLFINCH,BUNTING,BUSHBIRD,BUSHCROW,BUSHHEN,' +
  'BUSHSHRIKE,BUSHTIT,BUSTARD,BUTCHERBIRD,BUTTONQUAIL,BUZZARD,BUZZARDEAGLE,CACHOLOTE,CACIQUE,CALYPTURA,CAMAROPTERA,CANARY,CANASTERO,CANVASBACK,' +
  'CAPERCAILLIE,CAPUCHINBIRD,CARACARA,CARDINAL,CARIB,CASIORNIS,CASSOWARY,CATBIRD,CHACHALACA,CHAFFINCH,CHAT,CHATTANAGER,CHATTERER,CHATTYRANT,' +
  'CHICKADEE,CHICKEN,CHIFFCHAFF,CHILIA,CHLOROPHONIA,CHOUGH,CHOWCHILLA,CICADABIRD,CINCLODES,CISTICOLA,CITRIL,CNEMOSCOPUS,COCHOA,COCKATIEL,' +
  'COCKATOO,COLETO,COMET,CONDOR,CONEBILL,COOT,COQUETTE,CORDONBLEU,CORELLA,CORMORANT,CORONET,COTINGA,COUA,COUCAL,COURSER,COWBIRD,CRABPLOVER,' +
  'CRAKE,CRANE,CREEPER,CRIMSONWING,CROCIAS,CROMBEC,CROSSBILL,CROW,CUCKOO,CUCKOODOVE,CUCKOOFINCH,CUCKOOHAWK,CUCKOOROLLER,CUCKOOSHRIKE,CUPWING,' +
  'CURASSOW,CURLEW,CURRAWONG,CUTIA,DACNIS,DAGGERBILL,DAPPLETHROAT,DARKEYE,DARTER,DICKCISSEL,DIPPER,DIUCON,DOLLARBIRD,DONACOBIUS,DORADITO,' +
  'DOTTEREL,DOVE,DOWITCHER,DRONGO,DRONGOCUCKOO,DUCK,DUNLIN,DUNNOCK,EAGLE,EAGLEOWL,EARTHCREEPER,ECLECTUS,EGRET,EIDER,ELACHURA,ELAENIA,ELEPAIO,' +
  'EMERALD,EMU,EMUTAIL,EMUWREN,EREMOMELA,ERPORNIS,EUPHONIA,FAIRY,FAIRYWREN,FALCON,FALCONET,FANTAIL,FERNBIRD,FERNWREN,FIELDFARE,FIELDWREN,' +
  'FIGBIRD,FINCH,FINCHBILL,FINFOOT,FIREBACK,FIRECREST,FIRECROWN,FIREEYE,FIREFINCH,FIRETAIL,FIRETHROAT,FISCAL,FLAMEBACK,FLAMECREST,FLAMINGO,' +
  'FLATBILL,FLICKER,FLORICAN,FLOWERPECKER,FLUFFTAIL,FLYCATCHER,FLYROBIN,FODY,FORKTAIL,FRANCOLIN,FRIARBIRD,FRIGATEBIRD,FROGMOUTH,FRUITCROW,' +
  'FRUITEATER,FRUITHUNTER,FULMAR,FULVETTA,GADWALL,GALAH,GALLINULE,GALLITO,GANNET,GARGANEY,GEOMALIA,GERYGONE,GIBBERBIRD,GNATCATCHER,GNATEATER,' +
  'GNATWREN,GOAWAYBIRD,GODWIT,GOLDCREST,GOLDENEYE,GOLDENFACE,GOLDENTHROAT,GOLDFINCH,GONOLEK,GOOSE,GOSHAWK,GRACKLE,GRANDALA,GRASSBIRD,GRASSQUIT,' +
  'GRASSWREN,GRAVETEIRO,GREBE,GREENBUL,GREENFINCH,GREENLET,GREENSHANK,GRENADIER,GREYTAIL,GROSBEAK,GROUSE,GUAIABERO,GUAN,GUILLEMOT,GUINEAFOWL,' +
  'GULL,GYRFALCON,HAMERKOP,HARDHEAD,HARRIER,HARRIERHAWK,HAWFINCH,HAWK,HAWKCUCKOO,HAWKEAGLE,HAWKOWL,HEATHWREN,HELEIA,HELMETCREST,HELMETSHRIKE,' +
  'HEMISPINGUS,HERMIT,HERON,HILLSTAR,HOATZIN,HOBBY,HONEYBIRD,HONEYCREEPER,HONEYEATER,HONEYGUIDE,HOOKBILL,HOOPOE,HOOPOELARK,HORNBILL,HORNERO,' +
  'HOUBARA,HUETHUET,HUMMINGBIRD,HWAMEI,HYLIA,HYLIOTA,HYLOCITREA,HYPOCOLIUS,IBIS,IBISBILL,IBON,IFRIT,IIWI,ILLADOPSIS,INCA,INDIGOBIRD,INEZIA,' +
  'IORA,JABIRU,JACAMAR,JACANA,JACKDAW,JACOBIN,JAEGER,JAY,JAYSHRIKE,JERY,JEWELBABBLER,JEWELFRONT,JUNCO,JUNGLEFOWL,KAGU,KAKA,KAKAPO,KAKARIKI,' +
  'KEA,KESTREL,KIKAU,KILLDEER,KINGBIRD,KINGFISHER,KINGLET,KISKADEE,KITE,KITTIWAKE,KIWI,KNOT,KOEL,KOKAKO,KOOKABURRA,KORHAAN,LANCEBILL,LANIISOMA,' +
  'LAPWING,LARK,LEAFBIRD,LEAFLOVE,LEAFTOSSER,LEIOTHRIX,LIMPKIN,LINNET,LIOCICHLA,LOGRUNNER,LONGBILL,LONGCLAW,LONGSPUR,LONGTAIL,LOON,LOPHORINA,' +
  'LORIKEET,LORY,LOVEBIRD,LYREBIRD,MACAW,MADANGA,MAGPIE,MAGPIEJAY,MAGPIELARK,MAGPIEROBIN,MALEO,MALIA,MALIMBE,MALKOHA,MALLARD,MALLEEFOWL,' +
  'MANAKIN,MANGO,MANNIKIN,MANUCODE,MAO,MARSHBIRD,MARTIN,MEADOWLARK,MEGAPODE,MELAMPITTA,MELIDECTES,MERGANSER,MERLIN,MESIA,MESITE,METALTAIL,' +
  'MILLERBIRD,MINER,MINIVET,MINLA,MOCKINGBIRD,MONAL,MONARCH,MONJITA,MONKLET,MOORHEN,MOREPORK,MORNINGBIRD,MOTMOT,MOUNTAINEER,MOUNTAINGEM,' +
  'MOURNER,MOUSEBIRD,MOUSEWARBLER,MUNIA,MURRE,MURRELET,MYIOBIUS,MYNA,MYZA,MYZOMELA,MYZORNIS,NATIVEHEN,NEDDICKY,NEEDLETAIL,NEGRITO,NENE,' +
  'NEOPIPO,NEWTONIA,NICATOR,NIGHTHAWK,NIGHTINGALE,NIGHTJAR,NIGRITA,NILTAVA,NODDY,NOTHURA,NUNBIRD,NUNLET,NUTCRACKER,NUTHATCH,OILBIRD,OLIVEBACK,' +
  'OLOMAO,OMAO,OPENBILL,ORANGEQUIT,ORIOLE,OROPENDOLA,OSPREY,OSTRICH,OUZEL,OVENBIRD,OWL,OWLET,OXPECKER,OXYLABES,PAINTEDSNIPE,PALILA,PALMCHAT,' +
  'PALMCREEPER,PALMTANAGER,PARADIGALLA,PARADISECROW,PARAKEET,PARDALOTE,PARDUSCO,PARISOMA,PAROTIA,PARROT,PARROTBILL,PARROTFINCH,PARROTLET,' +
  'PARTRIDGE,PARULA,PAURAQUE,PEAFOWL,PELICAN,PELTOPS,PENGUIN,PEPPERSHRIKE,PETREL,PEWEE,PHAINOPEPLA,PHAINOPTILA,PHALAROPE,PHEASANT,PHILENTOMA,' +
  'PHOEBE,PIAPIAC,PICULET,PIEDTAIL,PIGEON,PIHA,PILOTBIRD,PINTAIL,PIPIPI,PIPIT,PIPRITES,PITOHUI,PITTA,PLANTCUTTER,PLOUGHBILL,PLOVER,PLOVERCREST,' +
  'PLUMELETEER,PLUSHCAP,PLUSHCROWN,POCHARD,POORWILL,POTOO,PRATINCOLE,PRICKLETAIL,PRINIA,PRION,PTARMIGAN,PUAIOHI,PUFFBACK,PUFFBIRD,PUFFIN,' +
  'PUFFLEG,PURPLETUFT,PYRRHULOXIA,PYTILIA,QUAIL,QUAILDOVE,QUAILFINCH,QUAILPLOVER,QUAILTHRUSH,QUELEA,QUETZAL,RACKETTAIL,RAIL,RAILBABBLER,' +
  'RAVEN,RAYADITO,RAZORBILL,RECURVEBILL,REDHEAD,REDPOLL,REDSHANK,REDSTART,REDTHROAT,REDWING,REEDHAUNTER,REEDLING,RHABDORNIS,RHEA,RIFLEBIRD,' +
  'RIFLEMAN,RINGNECK,ROADRUNNER,ROBIN,ROBINCHAT,ROCKFINCH,ROCKFOWL,ROCKJUMPER,ROCKRUNNER,ROCKWARBLER,ROCKWREN,ROLLER,ROOK,ROSEFINCH,ROSELLA,' +
  'RUBY,RUBYTHROAT,RUFF,RUSHBIRD,SABREWING,SADDLEBACK,SALTATOR,SANDERLING,SANDGROUSE,SANDPIPER,SAPAYOA,SAPPHIRE,SAPPHIREWING,SAPSUCKER,' +
  'SATINBIRD,SAWWING,SCAUP,SCHIFFORNIS,SCIMITARBILL,SCOTER,SCREAMER,SCRUBBIRD,SCRUBFOWL,SCRUBTIT,SCRUBWREN,SCYTHEBILL,SEEDCRACKER,SEEDEATER,' +
  'SEEDSNIPE,SERIEMA,SERIN,SHAG,SHAMA,SHARPBILL,SHEARTAIL,SHEARWATER,SHEATHBILL,SHELDUCK,SHIKRA,SHOEBILL,SHORTTAIL,SHORTWING,SHOVELER,SHRIKE,' +
  'SHRIKEBILL,SHRIKETHRUSH,SHRIKETIT,SHRIKETYRANT,SHRIKEVIREO,SIBIA,SICKLEBILL,SILKTAIL,SILVERBILL,SILVERBIRD,SILVEREYE,SIRYSTES,SISKIN,' +
  'SITTELLA,SKIMMER,SKUA,SKYLARK,SMEW,SNIPE,SNOWCAP,SNOWCOCK,SNOWFINCH,SOFTTAIL,SOLITAIRE,SONGLARK,SORA,SPADEBILL,SPARROW,SPARROWHAWK,SPARROWLARK,' +
  'SPATULETAIL,SPEIROPS,SPIDERHUNTER,SPINDALIS,SPINEBILL,SPINETAIL,SPINIFEXBIRD,SPOONBILL,SPOTTHROAT,SPURFOWL,STANDARDWING,STARFRONTLET,' +
  'STARLING,STARTHROAT,STILT,STINT,STITCHBIRD,STONECHAT,STONECURLEW,STORK,STRAIGHTBILL,STREAMERTAIL,STUBTAIL,SUGARBIRD,SUNANGEL,SUNBEAM,' +
  'SUNBIRD,SUNBIRDASITY,SUNBITTERN,SUNGEM,SUNGREBE,SURFBIRD,SWALLOW,SWAMPHEN,SWAN,SWIFT,SWIFTLET,SYLPH,TACHURI,TAILORBIRD,TAKAHE,TANAGER,' +
  'TAPACULO,TATTLER,TCHAGRA,TEAL,TERN,TESIA,TETRAKA,THAMNORNIS,THICKETBIRD,THICKKNEE,THISTLETAIL,THORNBILL,THORNBIRD,THORNTAIL,THRASHER,' +
  'THRUSH,TINAMOU,TINKERBIRD,TIT,TITBABBLER,TITMOUSE,TITSPINETAIL,TITTYRANT,TITWARBLER,TITYRA,TODY,TODYTYRANT,TOMTIT,TOPAZ,TORRENTLARK,' +
  'TOUCAN,TOUCANET,TOWHEE,TRAGOPAN,TRAINBEARER,TREECREEPER,TREEHUNTER,TREEPIE,TREERUNNER,TREESWIFT,TREMBLER,TRILLER,TROGON,TROPICBIRD,TROUPIAL,' +
  'TRUMPETER,TUFTEDCHEEK,TUI,TURACO,TURCA,TURKEY,TURNSTONE,TWINSPOT,TWISTWING,TWITE,TYRANNULET,TYRANT,UMBRELLABIRD,VANGA,VEERY,VELVETBREAST,' +
  'VERDIN,VIOLETEAR,VIREO,VISORBEARER,VULTURE,WAGTAIL,WALLCREEPER,WARBLER,WARBLERFINCH,WATERCOCK,WATERHEN,WATERTHRUSH,WATTLEBIRD,WATTLEEYE,' +
  'WAXBILL,WAXWING,WEAVER,WEDGEBILL,WEEBILL,WEKA,WHEATEAR,WHIMBREL,WHINCHAT,WHIPBIRD,WHIPPOORWILL,WHISTLER,WHITEEYE,WHITEFACE,WHITEHEAD,' +
  'WHITESTART,WHITETHROAT,WHITETIP,WHYDAH,WIDOWBIRD,WIGEON,WILLET,WINTER,WIRETAIL,WOODCOCK,WOODCREEPER,WOODHAUNTER,WOODHEN,WOODLARK,WOODNYMPH,' +
  'WOODPECKER,WOODSHRIKE,WOODSTAR,WOODSWALLOW,WREN,WRENBABBLER,WRENTHRUSH,WRENTIT,WRENWARBLER,WRYBILL,WRYNECK,XENOPS,XENOPSARIS,YELLOWBROW,' +
  'YELLOWHAMMER,YELLOWHEAD,YELLOWLEGS,YELLOWNAPE,YELLOWTHROAT,YUHINA'
).split(',');
// ---- end of the words ----
const SHARE_LETTERS_ = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
// The colours a sharer can choose (as SHARE_COLOURS_ in docs/js/dashboard-data.js)
const SHARE_COLOURS_ = ['green', 'teal', 'blue', 'plum', 'rose', 'rust', 'gold', 'slate'];

const SHARE_WORD_SET_ = new Set(SHARE_WORDS_);

/**
 * A new sharing code from 10 random bytes: the eight characters from bytes 1 to 8, and the word, if
 * none was chosen, from bytes 0 and 9 (two bytes, as there are more than 256 words).
 */
function shareCode_(bytes, word) {
  return (word || SHARE_WORDS_[(bytes[0] * 256 + (bytes[9] || 0)) % SHARE_WORDS_.length]) + '-' +
    [...bytes.slice(1, 9)].map(b => SHARE_LETTERS_[b % 32]).join('').replace(/^(.{4})/, '$1-');
}

/**
 * A shared life list, checked and tidied: a display name, when it was made, the totals, and each
 * species as [eBird code or scientific name, first date, first country]. Nothing else is kept, and
 * anything not of that shape is refused, so a shared list can't carry more than this.
 * @return {{problem:string}|{problem:'', summary:Object}}
 */
function checkShareSummary_(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return { problem: 'The list to share is missing.' };
  const name = typeof s.name === 'string' ? s.name.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim() : '';
  if (!name || name.length > 40) return { problem: 'A display name of up to 40 characters is needed.' };
  if (!Array.isArray(s.birds) || !s.birds.length || s.birds.length > LYREBIRD.SHARE_MAX_BIRDS) return { problem: 'The list has no species, or too many.' };
  const date = v => v === '' || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v));
  const key = v => typeof v === 'string' && (/^[a-z0-9]{3,12}$/.test(v) || /^[A-Z][a-z]+ [a-z][a-z-]{1,40}$/.test(v));
  const seen = new Set(), birds = [], moved = new Map();      // moved: a bird's place in the list sent -> in the list kept
  for (let k = 0; k < s.birds.length; k++) {
    const b = s.birds[k];
    if (!Array.isArray(b) || !key(b[0]) || !date(b[1] == null ? '' : b[1]) || !(b[2] == null || b[2] === '' || /^[A-Z]{2}$/.test(b[2]))) {
      return { problem: 'A species in the list isn\'t in the expected form.' };
    }
    if (seen.has(b[0])) continue;
    seen.add(b[0]);
    moved.set(k, birds.length);
    birds.push([b[0], b[1] || '', b[2] || '']);
  }
  const int = v => (Number.isInteger(v) && v >= 0 && v <= 20000 ? v : 0);
  const t = s.totals && typeof s.totals === 'object' ? s.totals : {};
  const summary = { v: 1, name, made: date(s.made) && s.made ? s.made : '',
    totals: { species: birds.length, families: int(t.families), countries: int(t.countries) }, birds };
  // The latest trip, if shared: its dates, countries and species only (no places, times or counts)
  if (s.trip != null) {
    const tr = s.trip, day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (typeof tr !== 'object' || Array.isArray(tr) || !day(tr.from) || !day(tr.to) || tr.from > tr.to ||
      !Array.isArray(tr.countries) || tr.countries.length > 10 || !tr.countries.every(c => typeof c === 'string' && /^[A-Z]{2}$/.test(c)) ||
      !Array.isArray(tr.birds) || !tr.birds.length || tr.birds.length > LYREBIRD.SHARE_TRIP_BIRDS || !tr.birds.every(key)) {
      return { problem: 'The latest trip isn\'t in the expected form.' };
    }
    summary.trip = { from: tr.from, to: tr.to, countries: [...new Set(tr.countries)], birds: [...new Set(tr.birds)] };
  }
  // How its sharer appears to friends: a colour from the palette, and their picture (their code's bird)
  if (s.look != null) {
    const l = s.look;
    if (typeof l !== 'object' || Array.isArray(l) || (l.colour != null && !SHARE_COLOURS_.includes(l.colour)) || (l.bird != null && !key(l.bird))) {
      return { problem: 'The look isn\'t in the expected form.' };
    }
    summary.look = Object.assign({}, l.colour ? { colour: l.colour } : {}, l.bird ? { bird: l.bird } : {});
  }
  // If its sharer ticked it: the states and provinces each bird was seen in, as { "AU-VIC": [places in birds], … },
  // so friends can compare lists for a state. Just eBird's region codes; never a place within one
  if (s.states != null) {
    const st = s.states;
    if (!st || typeof st !== 'object' || Array.isArray(st) || Object.keys(st).length > LYREBIRD.SHARE_STATES) return { problem: 'The states aren\'t in the expected form.' };
    const out = {};
    for (const code of Object.keys(st)) {
      const list = st[code];
      if (!/^[A-Z]{2}-[A-Z0-9]{1,4}$/.test(code) || !Array.isArray(list) || list.length > LYREBIRD.SHARE_MAX_BIRDS || !list.every(n => Number.isInteger(n) && n >= 0 && n < s.birds.length)) {
        return { problem: 'The states aren\'t in the expected form.' };
      }
      const kept = [...new Set(list.map(n => moved.get(n)).filter(n => n !== undefined))].sort((a, b) => a - b);
      if (kept.length) out[code] = kept;
    }
    summary.states = out;
  }
  // The birds you most want to see: your bogey bird, and a few more
  if (s.wants != null) {
    const w = checkWants_(s.wants);
    if (w.problem) return { problem: w.problem };
    summary.wants = w.wants;
  }
  // Birding together, if its sharer ticked it: a scrambled fingerprint of each outing (its day and a square about
  // 2 km across, hashed), so two lists can find the days they were at the same place. No dates or places in the clear
  if (s.together != null) {
    if (!Array.isArray(s.together) || s.together.length > LYREBIRD.SHARE_TOGETHER || !s.together.every(h => typeof h === 'string' && /^[0-9a-f]{10}$/.test(h))) {
      return { problem: 'The outings to match aren\'t in the expected form.' };
    }
    summary.together = [...new Set(s.together)];
  }
  // Bests, for the leaderboard: counts, dates and areas (a place's name only if its sharer chose)
  if (s.bests != null) {
    const b = s.bests, n = v => Number.isInteger(v) && v > 0 && v <= 20000, cc = v => v === '' || (typeof v === 'string' && /^[A-Z]{2}$/.test(v));
    const obj = v => v != null && typeof v === 'object' && !Array.isArray(v), day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const bad = () => ({ problem: 'The bests aren\'t in the expected form.' });
    if (!obj(b)) return bad();
    const out = {};
    if (b.day != null) { if (!obj(b.day) || !day(b.day.date) || !n(b.day.species) || !cc(b.day.cc || '')) return bad(); out.day = { date: b.day.date, species: b.day.species, cc: b.day.cc || '' }; }
    if (b.trip != null) {
      const t = b.trip;
      if (!obj(t) || !day(t.from) || !day(t.to) || t.from > t.to || !n(t.species) || !Array.isArray(t.countries) || t.countries.length > 10 || !t.countries.every(c => c && cc(c))) return bad();
      out.trip = { from: t.from, to: t.to, species: t.species, countries: [...new Set(t.countries)] };
    }
    // A place or a checklist: its count and area, and its location's name if its sharer chose to share it
    const text = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) : '');
    const area = x => ({ cc: x.cc || '', state: typeof x.state === 'string' && /^[A-Z]{2}-[A-Z0-9]{1,4}$/.test(x.state) ? x.state : '', county: text(x.county), ...(text(x.name) ? { name: text(x.name) } : {}) });
    if (b.place != null) { if (!obj(b.place) || !n(b.place.species) || !cc(b.place.cc || '')) return bad(); out.place = Object.assign({ species: b.place.species }, area(b.place)); }
    if (b.checklist != null) {
      if (!obj(b.checklist) || !day(b.checklist.date) || !n(b.checklist.species) || !cc(b.checklist.cc || '')) return bad();
      out.checklist = Object.assign({ date: b.checklist.date, species: b.checklist.species }, area(b.checklist));
    }
    if (b.logged != null) { if (!obj(b.logged) || !key(b.logged.key) || !n(b.logged.lists)) return bad(); out.logged = { key: b.logged.key, lists: b.logged.lists }; }
    summary.bests = out;
  }
  return { problem: '', summary };
}

/** The birds you most want to see: a bogey bird (the one that keeps getting away) and up to five more. */
function checkWants_(w) {
  const key = v => typeof v === 'string' && (/^[a-z0-9]{3,12}$/.test(v) || /^[A-Z][a-z]+ [a-z][a-z-]{1,40}$/.test(v));
  if (!w || typeof w !== 'object' || Array.isArray(w) || (w.bogey != null && w.bogey !== '' && !key(w.bogey)) ||
    !(w.list == null || (Array.isArray(w.list) && w.list.length <= 5 && w.list.every(key)))) return { problem: 'The birds you want aren\'t in the expected form.' };
  const list = [...new Set(w.list || [])].filter(k => k !== w.bogey);
  return { problem: '', wants: Object.assign({}, w.bogey ? { bogey: w.bogey } : {}, { list }) };
}

/**
 * A quiz, as friends can replay it exactly: how it was asked (picture or sound, four names or typed, easy or
 * hard, and what it was about), its birds in order, the four names offered for each, the xeno-canto recording
 * of each (by ear), and the score. It may challenge some friends (their codes), or answer a friend's quiz.
 */
function checkQuiz_(q) {
  const bad = { problem: 'The quiz isn\'t in the expected form.' };
  if (!q || typeof q !== 'object' || Array.isArray(q)) return bad;
  const key = v => typeof v === 'string' && (/^[a-z0-9]{3,12}$/.test(v) || /^[A-Z][a-z]+ [a-z][a-z-]{1,40}$/.test(v));
  const n = q.birds && q.birds.length;
  if (!['picture', 'sound', 'mixed'].includes(q.by) || !['choice', 'typed'].includes(q.mode) || !['easy', 'hard'].includes(q.level)) return bad;
  if (!Array.isArray(q.birds) || n < 4 || n > 20 || !q.birds.every(key)) return bad;
  if (q.mode === 'choice' && !(Array.isArray(q.options) && q.options.length === n && q.options.every(o => Array.isArray(o) && o.length >= 2 && o.length <= 6 && o.every(key)))) return bad;
  if (q.by === 'sound' && !(Array.isArray(q.sounds) && q.sounds.length === n && q.sounds.every(s => typeof s === 'string' && /^\d{1,9}$/.test(s)))) return bad;
  // Mixed (today's quiz): a recording for each bird asked by ear, '' for each asked by picture, and at least one of each
  if (q.by === 'mixed' && !(Array.isArray(q.sounds) && q.sounds.length === n && q.sounds.every(s => typeof s === 'string' && /^(\d{1,9})?$/.test(s)) &&
    q.sounds.some(s => s) && q.sounds.some(s => !s))) return bad;
  if (!Number.isInteger(q.score) || q.score < 0 || q.score > n) return bad;
  if (q.to != null && !(Array.isArray(q.to) && q.to.length <= LYREBIRD.SHARE_MANY && q.to.every(c => typeof c === 'string' && SHARE_CODE_.test(c)))) return bad;
  if (q.reply != null && !(q.reply && typeof q.reply.code === 'string' && SHARE_CODE_.test(q.reply.code) && typeof q.reply.id === 'string' && /^[0-9A-Z]{8}$/.test(q.reply.id))) return bad;
  const about = typeof q.about === 'string' ? q.about.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return { problem: '', quiz: { by: q.by, mode: q.mode, level: q.level, about, birds: q.birds, score: q.score,
    ...(q.mode === 'choice' ? { options: q.options } : {}), ...(q.by === 'sound' || q.by === 'mixed' ? { sounds: q.sounds } : {}),
    ...(q.to && q.to.length ? { to: [...new Set(q.to)] } : {}), ...(q.reply ? { reply: { code: q.reply.code, id: q.reply.id } } : {}) } };
}

/**
 * Your own friends list and sharing settings, kept so every device with your code has them (only ever
 * read back with your edit key): each friend's code, name and the update you last looked at, and your
 * display name, colour, picture and tick boxes. Anything else is dropped.
 */
function checkKept_(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { problem: 'Your friends and settings are missing.' };
  const text = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) : '');
  const stamp = v => (Number.isFinite(v) && v >= 0 && v < 1e14 ? Math.floor(v) : 0);
  if (!Array.isArray(m.friends) || m.friends.length > LYREBIRD.SHARE_FRIENDS) return { problem: 'Up to ' + LYREBIRD.SHARE_FRIENDS + ' friends can be kept.' };
  const seen = new Set(), friends = [];
  for (const f of m.friends) {
    if (!f || typeof f.code !== 'string' || !SHARE_CODE_.test(f.code)) return { problem: 'A friend\'s code isn\'t in the expected form.' };
    if (seen.has(f.code)) continue;
    seen.add(f.code);
    // tripSeen: the friend's latest trip you've already looked at ("2026-10-20|2026-10-25"), so it's no longer flagged as new
    const tripSeen = typeof f.tripSeen === 'string' && /^\d{4}-\d{2}-\d{2}\|\d{4}-\d{2}-\d{2}$/.test(f.tripSeen) ? { tripSeen: f.tripSeen } : {};
    friends.push(Object.assign({ code: f.code, name: text(f.name) || 'A friend', seen: stamp(f.seen) }, tripSeen));
  }
  const s = m.settings && typeof m.settings === 'object' && !Array.isArray(m.settings) ? m.settings : {};
  const settings = { name: text(s.name), trip: s.trip === true, names: s.names === true, ...(s.together === true ? { together: true } : {}),
    ...(s.autoUpdate === true ? { autoUpdate: true } : {}), ...(s.states === true ? { states: true } : {}) };
  if (SHARE_COLOURS_.includes(s.colour)) settings.colour = s.colour;
  if (typeof s.bird === 'string' && (/^[a-z0-9]{3,12}$/.test(s.bird) || /^[A-Z][a-z]+ [a-z][a-z-]{1,40}$/.test(s.bird))) settings.bird = s.bird;
  if (s.wants != null && !checkWants_(s.wants).problem) settings.wants = checkWants_(s.wants).wants;
  const games = checkGames_(m.games), fixes = checkFixes_(m.fixes);
  return { problem: '', mine: Object.assign({ friends, settings, changed: stamp(m.changed) }, games ? { games } : {}, fixes ? { fixes } : {}) };
}

/**
 * Your name fixes from Names to check, so every device of yours reads your list the same way: when they last changed,
 * and each eBird name (as the page keeps it, in lower case) with the AviList name it's counted as, or IGNORE.
 * Up to 1,000; anything not in that form is dropped.
 */
function checkFixes_(f) {
  if (!f || typeof f !== 'object' || !Array.isArray(f.list) || !(Number.isFinite(f.at) && f.at > 0 && f.at < 1e14)) return null;
  const ok = v => typeof v === 'string' && v.length >= 3 && v.length <= 120 && !/[\u0000-\u001f<>]/.test(v);
  const seen = new Set(), list = [];
  f.list.slice(0, 1000).forEach(p => {
    if (!Array.isArray(p) || p.length !== 2 || !ok(p[0]) || !ok(p[1]) || seen.has(p[0])) return;
    seen.add(p[0]); list.push([p[0], p[1]]);
  });
  return { at: Math.floor(f.at), list };
}

/** The Hide's score (see share's score): whole numbers in range, the parts no more than the whole, and a day since the Hide opened. */
function checkHideScore_(b) {
  const whole = (n, most) => Number.isInteger(n) && n >= 0 && n <= most;
  const t = b.today == null ? null : b.today, k = b.book;                                         // (no watch yet that day: the notebook alone)
  if (!(typeof b.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.day) && b.day >= '2026-12-24')) return { problem: 'The Hide\'s day isn\'t in the expected form.' };
  if (!((t === null || (typeof t === 'object' && whole(t.named, 16) && whole(t.scarce, t.named) && whole(t.rare, t.named) && whole(t.vagrant, 1) && t.vagrant <= t.named)) &&
    k && typeof k === 'object' && whole(k.species, 1000) && whole(k.scarce, k.species) && whole(k.rare, k.species) && whole(k.vagrants, k.species) && whole(k.watches, 10000) &&
    k.species >= (t ? t.named : 0) && k.watches >= 1)) return { problem: 'The Hide\'s score isn\'t in the expected form.' };
  return { problem: '', today: t && { named: t.named, scarce: t.scarce, rare: t.rare, vagrant: t.vagrant }, book: { species: k.species, scarce: k.scarce, rare: k.rare, vagrants: k.vagrants, watches: k.watches } };
}

/**
 * The day's games you've finished, kept so your other devices show them done too (only ever read back with your
 * edit key): today's quiz record, and for Flyway, Field notes and GISS each finished day (the latest 7) and the
 * streak; and The Hide's notebook. A day is kept as the page saved it, within a size limit; anything else is dropped.
 */
function checkGames_(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
  const DAY = /^\d{4}-\d{2}-\d{2}$/, int = v => Number.isInteger(v) && v >= 0 && v <= 100000;
  const streak = r => {
    if (!r || typeof r !== 'object' || !DAY.test(r.last) || !int(r.streak) || !int(r.best || 0)) return null;
    const scores = {};
    Object.keys(r.scores && typeof r.scores === 'object' ? r.scores : {}).filter(d => DAY.test(d) && int(r.scores[d])).sort().slice(-14).forEach(d => { scores[d] = r.scores[d]; });
    return { last: r.last, streak: r.streak, best: r.best || 0, scores };
  };
  const out = {};
  if (streak(g.quiz)) out.quiz = streak(g.quiz);
  ['flyway', 'notes', 'giss'].forEach(name => {
    const x = g[name];
    if (!x || typeof x !== 'object') return;
    const days = {};
    const all = x.days && typeof x.days === 'object' ? x.days : {};
    const ok = d => { const rec = all[d]; return DAY.test(d) && rec && typeof rec === 'object' && !Array.isArray(rec) && rec.done === true && JSON.stringify(rec).length <= 6000; };
    Object.keys(all).filter(ok).sort().slice(-7).forEach(d => { days[d] = all[d]; });
    const st = streak(x.streak);
    if (Object.keys(days).length || st) out[name] = Object.assign({ days }, st ? { streak: st } : {});
  });
  // The Hide's notebook: each day since it opened (24 Dec 2026) with its habitat, the birds named and how many tries each took,
  // up to 1,000 days; and your seat, which deals your birds, so every device of yours has the same ones
  const h = g.hide;
  if (h && typeof h === 'object' && !Array.isArray(h)) {
    const ID = /^[a-z]{2,24}$/, book = {}, all = h.days && typeof h.days === 'object' && !Array.isArray(h.days) ? h.days : {};
    Object.keys(all).filter(d => DAY.test(d) && d >= '2026-12-24').sort().slice(-1000).forEach(d => {
      const r = all[d];
      if (!r || typeof r !== 'object' || typeof r.place !== 'string' || !ID.test(r.place)) return;
      const birds = (Array.isArray(r.birds) ? r.birds : []).filter((b, k, list) => typeof b === 'string' && ID.test(b) && list.indexOf(b) === k).slice(0, 20), tries = {};
      const had = r.tries && typeof r.tries === 'object' && !Array.isArray(r.tries) ? r.tries : {};
      birds.filter(b => Number.isInteger(had[b]) && had[b] >= 1 && had[b] <= 99).forEach(b => { tries[b] = had[b]; });
      book[d] = { place: r.place, birds, tries };
    });
    const seat = typeof h.seat === 'string' && /^[a-z0-9]{4,16}$/.test(h.seat) ? h.seat : '';
    if (Object.keys(book).length || seat) out.hide = Object.assign({ days: book }, seat ? { seat } : {});
  }
  return Object.keys(out).length ? out : null;
}

/**
 * What's new on a shared list since its previous update: the species it has now that it didn't then.
 * prev is what was kept at that update ({updated, keys}); an older kept copy (a whole summary) still works.
 */
function sharedSince_(summary, prevText) {
  if (!prevText) return null;
  let prev;
  try { prev = JSON.parse(prevText); } catch (e) { return null; }
  const keys = Array.isArray(prev.keys) ? prev.keys : Array.isArray(prev.birds) ? prev.birds.map(b => b[0]) : null;
  if (!keys) return null;
  const had = new Set(keys);
  return { updated: Number.isFinite(prev.updated) ? prev.updated : null, added: summary.birds.filter(b => !had.has(b[0])).map(b => b[0]) };
}

/**
 * eBird's address for a region's recent sightings, or one species' (the key goes in a header,
 * never here). With near, the sightings within near.km of a point instead of in a region.
 * With notable, only the rarities: eBird's "notable" list, birds unusual for that place or season.
 */
function recentUrl_(region, species, near, notable) {
  const base = near ? 'https://api.ebird.org/v2/data/obs/geo/recent' : 'https://api.ebird.org/v2/data/obs/' + encodeURIComponent(region) + '/recent';
  const where = near ? '&lat=' + near.lat + '&lng=' + near.lng + '&dist=' + near.km : '';
  if (notable) return base + '/notable?back=' + LYREBIRD.RECENT_DAYS + where;
  return species ? base + '/' + encodeURIComponent(species) + '?back=' + LYREBIRD.RECENT_DAYS + where
    : base + '?back=' + LYREBIRD.RECENT_DAYS + '&cat=species' + where;
}

/** eBird's list of every species recorded in a region ("AU-VIC"), as eBird codes: only codes are passed on. */
function speciesListUrl_(region) { return 'https://api.ebird.org/v2/product/spplist/' + encodeURIComponent(region); }
function speciesListMemoKey_(region) { return 'spplist:' + region; }
function speciesListReply_(region, list) {
  return { ok: true, region, species: (Array.isArray(list) ? list : []).filter(c => typeof c === 'string' && /^[a-z0-9]{3,12}$/.test(c)) };
}

/** eBird's address for the hotspots in a region, or within near.km of a point. */
function hotspotsUrl_(region, near) {
  return near ? 'https://api.ebird.org/v2/ref/hotspot/geo?lat=' + near.lat + '&lng=' + near.lng + '&dist=' + near.km + '&fmt=json'
    : 'https://api.ebird.org/v2/ref/hotspot/' + encodeURIComponent(region) + '?fmt=json';
}
function hotspotsMemoKey_(region, near) {
  return 'hotspots2:' + (near ? 'near:' + near.lat + ',' + near.lng + ',' + near.km : region);
}

/**
 * The hotspots for Explore's search box, as short rows: [id, name, lat, lng, species ever recorded,
 * its county (or state) code, so the search box can say where it is],
 * the most-birded first, at most MAX_HOTSPOTS (more: true if some were left out). A hotspot with a
 * bad id or position is left out.
 */
function hotspotsReply_(region, list) {
  const rows = [];
  (Array.isArray(list) ? list : []).forEach(h => {
    const pos = h && placeOf_(h);
    if (!pos || !pos.hotspot) return;
    const area = [h.subnational2Code, h.subnational1Code, h.countryCode].find(c => /^[A-Z]{2}(-[A-Z0-9]{1,4}){0,2}$/.test(String(c || ''))) || '';
    rows.push([pos.hotspot, String(h.locName || '').slice(0, 120), pos.lat, pos.lng, Math.max(0, Math.round(Number(h.numSpeciesAllTime) || 0)), area]);
  });
  rows.sort((a, b) => b[4] - a[4] || a[1].localeCompare(b[1]));
  return { ok: true, region, hotspots: rows.slice(0, LYREBIRD.MAX_HOTSPOTS), more: rows.length > LYREBIRD.MAX_HOTSPOTS };
}

/** Where a region's answer (or one species' places in it) is remembered for the hour. */
function recentMemoKey_(region, species, near, notable) {
  return 'recent3:' + (near ? 'near:' + near.lat + ',' + near.lng + ',' + near.km : region) + (species ? ':' + species : '') + (notable ? ':notable' : '');
}

/**
 * A place's map position, to 4 decimal places (about 10 m), or null for a bad position.
 * A hotspot also gets its id, for a link to its eBird page. A personal location (a birder's own
 * place, which eBird marks locationPrivate) is shown as eBird shows it on the checklist, with its
 * name and position, but marked personal: it has no hotspot page. eBird itself hides the places
 * of sensitive species before anything reaches its API, so those never come through.
 */
function placeOf_(o) {
  const coord = (x, max) => { const n = Number(x); return x !== null && x !== '' && isFinite(n) && Math.abs(n) <= max ? Math.round(n * 1e4) / 1e4 : null; };
  if (!o) return null;
  const lat = coord(o.lat, 90), lng = coord(o.lng, 180);
  if (lat === null || lng === null) return null;
  const out = { lat, lng };
  if (o.locationPrivate) out.personal = true;
  else if (/^L\d{1,12}$/.test(String(o.locId || ''))) out.hotspot = String(o.locId);
  return out;
}

/**
 * "See other places": one species' sightings in a region, as one entry per place (its latest
 * date there), newest first: hotspots and birders' own places alike.
 */
function placesReply_(region, species, sightings) {
  const byPlace = new Map();
  (sightings || []).forEach(o => {
    const pos = placeOf_(o);
    if (!pos) return;
    const id = pos.hotspot || pos.lat + ',' + pos.lng, date = String(o.obsDt || '').slice(0, 10);
    const had = byPlace.get(id);
    if (had && had.date >= date) return;
    byPlace.set(id, Object.assign({ loc: String(o.locName || '').slice(0, 120), date }, pos));
  });
  const places = [...byPlace.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 100);
  return { ok: true, region, species, days: LYREBIRD.RECENT_DAYS, places };
}

/**
 * Explore's reply from eBird's list of sightings: one entry per species (code, last date, and the
 * place, with its position for a pin; see placeOf_), so only what the website needs is passed on.
 */
function recentReply_(region, sightings, notable) {
  const at = new Map(), species = [];      // each species' place in the list
  (sightings || []).forEach(o => {
    if (!o || !o.speciesCode) return;
    const out = { code: String(o.speciesCode), date: String(o.obsDt || '').slice(0, 10), loc: String(o.locName || '').slice(0, 120) };
    Object.assign(out, placeOf_(o));
    // One entry per species, its latest sighting (the rarities list has every report, not just the latest)
    if (!at.has(out.code)) { at.set(out.code, species.length); species.push(out); }
    else if (out.date > species[at.get(out.code)].date) species[at.get(out.code)] = out;
  });
  const out = { ok: true, region, days: LYREBIRD.RECENT_DAYS, species };
  if (notable) out.notable = true;
  return out;
}

/** Today's date as the key for the daily count, e.g. "2026-11-11" (UTC). */
/**
 * Where a question's answer is remembered: the question as typed, ignoring capitals and spacing,
 * on that day (the AI is told today's date, for questions like "this year"). Two different hashes
 * of the wording together, so two questions sharing one is never a worry.
 */
function queryCacheKey_(question, date) {
  const text = String(question).toLowerCase().replace(/\s+/g, ' ').trim();
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619) >>> 0;
    b = (Math.imul(b, 33) + c) >>> 0;
  }
  return 'ask:' + dayKey_(date) + ':' + a.toString(36) + b.toString(36) + ':' + text.length;
}

/** A checked answer to this question from earlier today, marked as remembered; null if none. */
function rememberedQuery_(question, date) {
  const hit = CacheService.getScriptCache().get(queryCacheKey_(question, date));
  if (!hit) return null;
  try { return Object.assign(JSON.parse(hit), { cached: true }); } catch (e) { return null; }
}

/** Remembers a checked answer (only a good one: a refusal or failure is asked again next time). */
function rememberQuery_(question, date, reply) {
  try { CacheService.getScriptCache().put(queryCacheKey_(question, date), JSON.stringify(reply), LYREBIRD.QUERY_CACHE_S); } catch (e) { /* too big to remember: fine */ }
}

function dayKey_(date) {
  return date.toISOString().slice(0, 10);
}

/** How many Gemini calls have been made today. */
function usedToday_() {
  return Number(PropertiesService.getScriptProperties().getProperty('USED_' + dayKey_(new Date())) || 0);
}

/**
 * Takes one Gemini call from today's allowance. Returns false if none are left.
 * The lock stops two requests arriving together from both taking the last one.
 */
function takeFromDailyAllowance_(prefix, cap) {
  prefix = prefix || 'USED_';                          // USED_ for the AI; RECENT_ for Explore
  cap = cap || LYREBIRD.DAILY_CAP;
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const props = PropertiesService.getScriptProperties();
    const key = prefix + dayKey_(new Date());
    const used = Number(props.getProperty(key) || 0);
    if (used >= cap) return false;
    if (used === 0) {                                    // a new day: tidy away old counts
      // Only counters: the prefix followed by a date. (A looser match once deleted EBIRD_API_KEY.)
      const counter = new RegExp('^' + prefix + '\\d{4}-\\d{2}-\\d{2}$');
      props.getKeys().filter(k => counter.test(k) && k !== key).forEach(k => props.deleteProperty(k));
    }
    props.setProperty(key, String(used + 1));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
