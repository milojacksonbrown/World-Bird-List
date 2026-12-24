/**
 * ============================================================================
 *  DASHBOARD DATA  —  turns an eBird export into the dashboard's numbers
 * ============================================================================
 *  Pure functions: plain values in, plain values out, no page or Google code,
 *  so they can be tested with `node --test`. They reuse the eBird functions
 *  from LifeList.gs (loaded before this file), so the website and the
 *  spreadsheet match names in exactly the same way.
 */

// Regions that "Worldwide" species count towards (not seas or Antarctica)
const LAND_REGIONS_ = ['Europe', 'Asia', 'Africa', 'N America', 'Middle America', 'S America', 'Australasia', 'Pacific Is.'];
const THREATENED_ = /^(VU|EN|CR)\b/;    // includes "CR (PE)" and "CR (PEW)"

/**
 * Unpacks the compact avilist.json into species records and a matching index.
 * @param {Object} data  the parsed avilist.json
 */
function loadChecklist_(data) {
  const F = data.fields.reduce((o, f, i) => (o[f] = i, o), {});
  const species = data.species.map((r, i) => {
    const fam = data.families[r[F.family]];
    return {
      i, sci: r[F.sci], common: r[F.common], alt: r[F.alt],
      family: fam[0], familyEn: fam[1], order: data.orders[fam[2]],
      iucn: r[F.iucn], code: r[F.code], extinct: !!r[F.extinct], ssp: F.ssp === undefined ? '' : r[F.ssp] || '',
      regions: data.regions.filter((_, b) => r[F.regions] & (1 << b)),                          // breeds in
      visits: F.visits === undefined ? [] : data.regions.filter((_, b) => r[F.visits] & (1 << b)),  // winters in or passes through
    };
  });
  // Same index as applyEbird_ in LifeList.gs: scientific name, then common and other names
  const bySci = new Map(), byCommon = new Map();
  species.forEach(s => {
    bySci.set(s.sci.toLowerCase(), s.i);
    [s.common].concat(String(s.alt || '').split(';')).forEach(nm => {
      const k = normCommon_(nm);
      if (k && !byCommon.has(k)) byCommon.set(k, s.i);
    });
  });
  return { version: data.version, citation: data.citation, licence: data.licence, regions: data.regions, species, bySci, byCommon };
}

// ---------------------------------------------------------------------------
//  Countries on the map -> AviList regions
// ---------------------------------------------------------------------------
// Follows the range summariser in LifeList.gs (REGION_TABLE), so a country's
// colour agrees with the species counts: New Guinea and Wallacea are
// Australasia; the Solomons, Vanuatu, New Caledonia and Fiji are Pacific Is.
const COUNTRY_REGION_OVERRIDES_ = {
  PG: 'Australasia', TL: 'Australasia',
  SB: 'Pacific Is.', VU: 'Pacific Is.', NC: 'Pacific Is.', FJ: 'Pacific Is.',
  TF: 'Antarctic',
};

/** Two-letter country code from Natural Earth properties (a few have "-99" in ISO_A2). */
function countryCode_(p) {
  const c = p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2;
  return c && c !== '-99' ? c : '';
}

/**
 * Which AviList region a country on the map belongs to.
 * One region per country: countries spanning two (Russia, Egypt, Indonesia)
 * go by Natural Earth's continent.
 * @param {{ISO_A2:string, ISO_A2_EH:string, CONTINENT:string, SUBREGION:string}} p  Natural Earth properties
 */
function regionForCountry_(p) {
  const override = COUNTRY_REGION_OVERRIDES_[countryCode_(p)];
  if (override) return override;
  switch (p.CONTINENT) {
    case 'Europe': return 'Europe';
    case 'Asia': return 'Asia';
    case 'Africa': return 'Africa';
    case 'South America': return 'S America';
    case 'Antarctica': return 'Antarctic';
    case 'North America': return /Central America|Caribbean/.test(p.SUBREGION) ? 'Middle America' : 'N America';
    case 'Oceania': return /Micronesia|Polynesia/.test(p.SUBREGION) ? 'Pacific Is.' : 'Australasia';
    default: return '';
  }
}

/**
 * Every species recorded (lifer or not) and every checklist, by year and by
 * month of the year (all years together). Checklists show how much birding
 * was done, so busy months can be told apart from birdy months.
 * Checklists count any dated record, even "sp." or unmatched names.
 */
function activityByDate_(rows, index) {
  const out = { speciesPerYear: {}, speciesPerMonth: Array(12).fill(0), checklistsPerYear: {}, checklistsPerMonth: Array(12).fill(0) };
  if (!rows || rows.length < 2) return out;
  const H = rows[0].map(h => String(h).trim().toLowerCase());
  const col = { sci: H.indexOf('scientific name'), common: H.indexOf('common name'), date: H.indexOf('date'), sub: H.indexOf('submission id') };
  if (col.sci < 0 || col.date < 0) return out;
  const yearSp = {}, yearCl = {};
  const monthSp = Array.from({ length: 12 }, () => new Set()), monthCl = Array.from({ length: 12 }, () => new Set());
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const date = parseEbirdDate_(r[col.date]);
    if (!date) continue;
    const y = date.getFullYear(), m = date.getMonth();
    const sub = col.sub >= 0 ? String(r[col.sub] || '').trim() : '';
    if (sub) { (yearCl[y] = yearCl[y] || new Set()).add(sub); monthCl[m].add(sub); }
    const sci = String(r[col.sci] || '').trim();
    if (!sci) continue;
    const res = resolveEbirdName_(sci, col.common >= 0 ? String(r[col.common] || '').trim() : '', index);
    if (res.skip || res.target === undefined || res.target === null) continue;
    (yearSp[y] = yearSp[y] || new Set()).add(res.target);
    monthSp[m].add(res.target);
  }
  Object.keys(yearSp).forEach(y => { out.speciesPerYear[y] = yearSp[y].size; });
  Object.keys(yearCl).forEach(y => { out.checklistsPerYear[y] = yearCl[y].size; });
  out.speciesPerMonth = monthSp.map(s => s.size);
  out.checklistsPerMonth = monthCl.map(s => s.size);
  return out;
}

/**
 * How often each species was recorded, and the firsts in each country, for
 * "Ask your list". One pass over the eBird rows, matching names exactly as
 * the lifer list does (resolveEbirdName_), and ordering by date and time as
 * summariseEbird_ does, so the "first" here agrees with the lifer list.
 * @return {{species: Object<number,{checklists:number, firstCountry:string, states:string[], counties:string[]}>,
 *           countries: Object<string,{firstVisit:Date, firstSpecies:number, lifers:number, firstLifer:?number, firstLiferDate:?Date}>,
 *           states: Object<string,Place>,     states: eBird's State/Province codes, e.g. AU-VIC
 *           counties: Object<string,Place>}}  counties: "GB-ENG|North Yorkshire" (state code | County column)
 *   Place = {species, lifers, firstVisit, firstSpecies, firstLifer, firstLiferDate}, as for countries.
 *   Keyed by species number and two-letter country code. (Counts of individual
 *   birds aren't used: most records are eBird's "X", seen but not counted.)
 */
function speciesStats_(rows, index) {
  const out = { species: {}, countries: {}, states: {}, counties: {} };
  if (!rows || rows.length < 2) return out;
  const H = rows[0].map(h => String(h).trim().toLowerCase());
  const col = {
    sci: H.indexOf('scientific name'), common: H.indexOf('common name'), date: H.indexOf('date'),
    time: H.indexOf('time'), state: H.indexOf('state/province'), sub: H.indexOf('submission id'), county: H.indexOf('county'),
    lat: H.indexOf('latitude'), lng: H.indexOf('longitude'),
  };
  if (col.sci < 0) return out;
  const subs = {}, firstOf = {};       // species -> Set of checklists; species -> earliest {key, date, cc, state}
  const stateSp = {};                  // state code (e.g. AU-VIC) -> Set of species
  const countySp = {};                 // "GB-ENG|North Yorkshire" -> Set of species
  const states = out.states;
  const firstIn = {};                  // state code or county key -> earliest {key, date, species}
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const sci = String(r[col.sci] || '').trim();
    if (!sci) continue;
    const res = resolveEbirdName_(sci, col.common >= 0 ? String(r[col.common] || '').trim() : '', index);
    if (res.skip || res.target === undefined || res.target === null) continue;
    const t = res.target;
    const st = out.species[t] || (out.species[t] = { checklists: 0, firstCountry: '', states: new Set(), counties: new Set(), points: new Map() });
    // Where it was seen, rounded to 0.1° (about 10 km), for the fact file's map
    const lat = col.lat >= 0 ? parseFloat(r[col.lat]) : NaN, lng = col.lng >= 0 ? parseFloat(r[col.lng]) : NaN;
    if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      const p = [Math.round(lat * 10) / 10, Math.round(lng * 10) / 10];
      st.points.set(p.join(','), p);
    }
    const sub = col.sub >= 0 ? String(r[col.sub] || '').trim() : '';
    (subs[t] = subs[t] || new Set()).add(sub || 'row' + i);
    const state = String(col.state >= 0 ? r[col.state] : '').trim().toUpperCase();
    const county = col.county >= 0 ? String(r[col.county] || '').trim() : '';
    const isState = /^[A-Z]{2}-[A-Z0-9]+$/.test(state);
    if (isState) {
      (stateSp[state] = stateSp[state] || new Set()).add(t);
      st.states.add(state);
      if (county) { (countySp[state + '|' + county] = countySp[state + '|' + county] || new Set()).add(t); st.counties.add(state + '|' + county); }
    }
    const date = col.date >= 0 ? parseEbirdDate_(r[col.date]) : null;
    if (!date) continue;
    const key = date.getTime() + parseEbirdTime_(col.time >= 0 ? r[col.time] : '') * 60000;
    if (isState) {                                   // the first record in each state and county
      if (!firstIn[state] || key < firstIn[state].key) firstIn[state] = { key, date, species: t };
      const ck = state + '|' + county;
      if (county && (!firstIn[ck] || key < firstIn[ck].key)) firstIn[ck] = { key, date, species: t };
    }
    const cc = state.split('-')[0];
    if (!firstOf[t] || key < firstOf[t].key) firstOf[t] = { key, date, cc, state, county };
    if (/^[A-Z]{2}$/.test(cc)) {
      const c = out.countries[cc] || (out.countries[cc] = { key: Infinity, firstVisit: null, firstSpecies: null, lifers: 0, firstLifer: null, firstLiferDate: null, liferKey: Infinity });
      if (key < c.key) { c.key = key; c.firstVisit = date; c.firstSpecies = t; }
    }
  }
  // Each state and county: species, lifers gained there, first record and first lifer
  const place = (k, n) => ({ species: n, lifers: 0, firstVisit: firstIn[k] ? firstIn[k].date : null,
    firstSpecies: firstIn[k] ? Number(firstIn[k].species) : null, firstLifer: null, firstLiferDate: null, liferKey: Infinity });
  Object.keys(stateSp).forEach(code => { states[code] = place(code, stateSp[code].size); });
  Object.keys(countySp).forEach(k => { out.counties[k] = place(k, countySp[k].size); });
  const liferIn = (p, f, t) => {
    if (!p) return;
    p.lifers++;
    if (f.key < p.liferKey) { p.liferKey = f.key; p.firstLifer = Number(t); p.firstLiferDate = f.date; }
  };
  Object.keys(out.species).forEach(t => {
    const sp = out.species[t];
    sp.checklists = subs[t].size;
    sp.states = [...sp.states];                      // codes, e.g. "AU-VIC"
    sp.counties = [...sp.counties];                  // "AU-VIC|Melbourne"
    const f = firstOf[t];
    if (!f) return;
    sp.firstCountry = /^[A-Z]{2}$/.test(f.cc) ? f.cc : '';
    liferIn(out.states[f.state], f, t);                    // and in this state or province
    if (f.county) liferIn(out.counties[f.state + '|' + f.county], f, t);
    const c = out.countries[f.cc];                   // the lifer was gained in this country
    if (!c) return;
    c.lifers++;
    if (f.key < c.liferKey) { c.liferKey = f.key; c.firstLifer = Number(t); c.firstLiferDate = f.date; }
  });
  Object.values(out.countries).forEach(c => { delete c.key; delete c.liferKey; });
  Object.values(out.states).concat(Object.values(out.counties)).forEach(p => { delete p.liferKey; });
  return out;
}

/**
 * What to draw when the map zooms into one country, at the finest level the
 * visitor's data and the outlines both support:
 *   - counties, where eBird's State/Province codes are groups (the UK's
 *     nations, France's regions, Ireland's provinces, Indonesia's island
 *     groups) and the file has the parts: eBird's County column is matched to
 *     the parts by name, within each group (so "London" is London, England)
 *   - otherwise states or provinces, by code (AU-VIC, TH-50)
 * Each row carries the region's species total from eBird, when known.
 * @param {Object} file      a docs/data/regions/<CC>.json, or null if it didn't load
 * @param {Object} stats     from speciesStats_: {states, counties}
 * @param {string} cc        the country's two-letter code
 * @param {Object} [totals]  docs/data/region-totals.json: {regions: {code: n}, counties: {"GB-ENG|North Yorkshire": n}}
 * @return {{level: 'counties'|'regions', shapes: Array<{code, name, polys, group, species, lifers, total}>,
 *           unmapped: Array<{code, name, species, lifers, total}>}}  unmapped: birded places with no outline
 */
function countryRegions_(file, stats, cc, totals) {
  const regions = (file && file.regions) || {};
  const states = (stats && stats.states) || {}, counties = (stats && stats.counties) || {};
  const T = totals || {}, regionTotal = code => (T.regions && T.regions[code]) || null;
  const countyTotal = key => (T.counties && T.counties[key]) || null;
  const mine = Object.keys(states).filter(code => code.slice(0, 3) === cc + '-');
  const useGroups = mine.some(code => regions[code] && regions[code].group);
  const tidy = n => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
  const myCounties = Object.keys(counties).filter(k => k.slice(0, 3) === cc + '-');
  const parts = Object.keys(regions).filter(code => regions[code].in);

  if (useGroups && parts.length && myCounties.length) {
    const byName = new Map(parts.map(code => [regions[code].in + '|' + tidy(regions[code].name), code]));
    const used = new Set();
    const shapes = parts.map(code => {
      const r = regions[code], key = Object.keys(counties).find(k => k.split('|')[0] === r.in && tidy(k.split('|')[1]) === tidy(r.name));
      if (key) used.add(key);
      const c = key ? counties[key] : null;
      return { code, name: r.name, polys: r.polys, group: !!r.whole, species: c ? c.species : 0, lifers: c ? c.lifers : 0,
               total: key ? countyTotal(key) : null };
    });
    const unmapped = myCounties.filter(k => !used.has(k) && !byName.has(k.split('|')[0] + '|' + tidy(k.split('|')[1])))
      .map(k => ({ code: k, name: k.split('|')[1], species: counties[k].species, lifers: counties[k].lifers, total: countyTotal(k) }));
    // Birding recorded only at the State/Province level (no County) is listed too
    mine.forEach(code => {
      const inCounties = myCounties.filter(k => k.split('|')[0] === code).length;
      if (!inCounties) unmapped.push({ code, name: regions[code] ? regions[code].name : code, species: states[code].species, lifers: states[code].lifers, total: regionTotal(code) });
    });
    return { level: 'counties', shapes, unmapped };
  }

  const shapes = Object.keys(regions).filter(code => !!regions[code].group === useGroups).map(code => ({
      code, name: regions[code].name, polys: regions[code].polys, group: !!regions[code].group,
      species: states[code] ? states[code].species : 0, lifers: states[code] ? states[code].lifers : 0, total: regionTotal(code),
    }));
  const drawn = new Set(shapes.map(s => s.code));
  const unmapped = mine.filter(code => !drawn.has(code))
    .map(code => ({ code, name: code, species: states[code].species, lifers: states[code].lifers, total: regionTotal(code) }));
  return { level: 'regions', shapes, unmapped };
}

// ---------------------------------------------------------------------------
//  Name Fixes on the website (uses NameFixesAssistant.js, loaded before this)
// ---------------------------------------------------------------------------

/** AviList species in the shape the string-matching functions expect. */
function speciesForMatching_(checklist) {
  return checklist.species.map(s => ({ row: s.i, sci: s.sci, common: s.common, alt: s.alt, ssp: s.ssp }));
}

/**
 * Turns Lyrebird's reply into the answer suggestionFromAnswer_ expects.
 * A "pick" is checked again here against the browser's own shortlist, so a
 * faulty or tampered Lyrebird still can't suggest something not on it.
 * @param {Object} reply  Lyrebird's JSON reply
 * @param {Array} shortlist  from prepareSuggestion_
 */
function answerFromLyrebird_(reply, shortlist) {
  if (!reply || !reply.ok) return { status: 'error', reason: (reply && reply.message) || 'no answer from the AI' };
  if (reply.status === 'none') return { status: 'none', reason: String(reply.reason || 'no reason given').slice(0, 200) };
  if (reply.status !== 'pick') return { status: 'invalid', reason: 'the AI\'s answer was not on the shortlist' };
  // A "pick" must name a candidate (1 or more); anything else is a broken reply, not "no match"
  if (!(Number(reply.choice) >= 1)) return { status: 'invalid', reason: 'Lyrebird\'s reply did not say which candidate' };
  return parseAiAnswer_(JSON.stringify({ choice: reply.choice, reason: reply.reason }), shortlist);
}

/** How a species appears in the search box's suggestions, e.g. "Carrion Crow (Corvus corone)". */
function searchLabel_(s) {
  return (s.common ? s.common + ' (' + s.sci + ')' : s.sci);
}

/**
 * Finds the AviList species someone typed in the search box: the
 * "Common Name (Scientific name)" form from the suggestions, a scientific
 * name, or a common or other name. Returns null rather than guessing.
 * @return {Object|null}  a species from loadChecklist_
 */
function findSpecies_(checklist, text) {
  const t = String(text || '').trim();
  if (!t) return null;
  const inBrackets = t.match(/\(([^()]+)\)\s*$/);
  const tries = inBrackets ? [inBrackets[1], t.replace(/\s*\([^()]*\)\s*$/, '')] : [t];
  for (const x of tries) {
    let i = checklist.bySci.get(x.trim().toLowerCase());
    if (i === undefined) i = checklist.byCommon.get(normCommon_(x));
    if (i !== undefined) return checklist.species[i];
  }
  return null;
}

/**
 * Lifers matching a search: common name, scientific name or family, ignoring
 * capitals, accents and punctuation (so "ruppell" finds "Rüppell's Vulture").
 * An empty search returns every lifer. Keeps the newest-first order.
 */
function filterLifers_(lifers, text) {
  // apostrophes removed (Rüppell's -> ruppells), other punctuation becomes a space
  const tidy = s => normalise_(s).replace(/'/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const q = tidy(text);
  if (!q) return lifers;
  return lifers.filter(l => [l.common, l.sci, l.family].some(f => tidy(f).includes(q)));
}

/**
 * Does this species count towards this region? Yes if it breeds there or
 * regularly visits (winters or passes through on migration), as AviList's
 * range text describes. Vagrants aren't counted: the range text rarely lists them.
 */
function inRegion_(s, region) {
  const has = r => s.regions.includes(r) || (s.visits || []).includes(r);
  return has(region) || (has('Worldwide') && LAND_REGIONS_.includes(region));
}

/**
 * Works out everything the dashboard shows.
 * @param {Array[]} rows  the eBird CSV as rows (header first), e.g. from parseCsvText_
 * @param {Object} checklist  from loadChecklist_
 * @param {Map<string,string>} [fixes]  eBird scientific name (lower case) -> AviList scientific name or 'IGNORE'
 */
function buildDashboard_(rows, checklist, fixes) {
  const index = { bySci: checklist.bySci, byCommon: checklist.byCommon, fixes: fixes || new Map() };
  const ebird = summariseEbird_(rows, index);                       // first sightings + unmatched names
  const familyOf = checklist.species.map(s => s.family);
  const places = summariseLocations_(rows, index, familyOf);        // countries and places

  const seen = [...ebird.bySpecies.keys()].map(i => checklist.species[i]);
  const living = checklist.species.filter(s => !s.extinct);
  const count = (list, key) => new Set(list.map(s => s[key])).size;

  // Lifers: every species seen, with its first sighting, newest first
  const lifers = [...ebird.bySpecies.entries()].map(([i, x]) => {
    const s = checklist.species[i];
    return { i, sci: s.sci, common: s.common, family: s.familyEn || s.family, familyLatin: s.family, order: s.order,
             date: x.date || null, place: x.loc || '', checklist: x.sub || '' };
  }).sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));

  // Lifers per year, and per month of the year (all Januaries together…) for seasonality
  const perYear = {};
  const perMonth = Array(12).fill(0);
  lifers.forEach(l => {
    if (!l.date) return;
    const y = l.date.getFullYear();
    perYear[y] = (perYear[y] || 0) + 1;
    perMonth[l.date.getMonth()]++;
  });

  const activity = activityByDate_(rows, index);
  const stats = speciesStats_(rows, index);          // for "Ask your list"

  const regions = checklist.regions.filter(r => r !== 'Worldwide').map(r => {
    const total = living.filter(s => inRegion_(s, r)).length;
    const n = seen.filter(s => !s.extinct && inRegion_(s, r)).length;
    return { name: r, seen: n, total, pct: total ? n / total : 0 };
  });

  return {
    totals: {
      species: seen.length,
      worldSpecies: living.length,
      worldPct: living.length ? seen.filter(s => !s.extinct).length / living.length : 0,
      families: count(seen, 'family'), worldFamilies: count(living, 'family'),
      orders: count(seen, 'order'), worldOrders: count(living, 'order'),
      countries: places.countries.size,
      threatened: seen.filter(s => THREATENED_.test(s.iucn)).length,
      records: Math.max(rows.length - 1, 0),
      skipped: ebird.skipped,
    },
    lifers,
    perYear,
    perMonth,
    speciesPerYear: activity.speciesPerYear,
    speciesPerMonth: activity.speciesPerMonth,
    checklistsPerYear: activity.checklistsPerYear,
    checklistsPerMonth: activity.checklistsPerMonth,
    regions,
    unmatched: [...ebird.unmatched.values()].sort((a, b) => b.n - a.n),
    countries: [...places.countries.values()].map(c => ({ code: c.code, species: c.species.size }))
      .sort((a, b) => b.species - a.species),
    // For "A day out": every day with a checklist, and the trips they make
    outings: outings_(rows, index),
    // For "Ask your list": checklist counts per species, and firsts per country
    stats,
    // For "Ask your list": the countries each species was recorded in (species number -> codes)
    speciesCountries: [...places.countries.values()].reduce((m, c) => {
      c.species.forEach(i => { (m[i] = m[i] || []).push(c.code); });
      return m;
    }, {}),
  };
}

// ---------------------------------------------------------------------------
//  A day out: one day's checklists (or a trip's) put back together
// ---------------------------------------------------------------------------
// eBird keeps each stop's birds on its own checklist, so a big day is split
// across many lists. These gather them: the stops in order, what each one
// added, and a few totals, for a picture of the day rather than a table.

// Faster than this (in km/h) and a travelling count was driven, not walked: birding on foot is slow
// (1.3 km/h is typical: stopping, looking, listening), and even a brisk walk is about 5
const BY_CAR_KMH_ = 6;
// Lists this close together (in km), one after another and no more than VISIT_GAP_MIN_ minutes apart,
// are one visit to one place (a night list and a morning list at the same spot stay two visits)
const VISIT_KM_ = 0.2, VISIT_GAP_MIN_ = 60;

/** The columns a day out reads (any that are missing are just left blank). */
function outingColumns_(header) {
  const H = header.map(h => String(h).trim().toLowerCase());
  const c = name => H.indexOf(name);
  return { sub: c('submission id'), sci: c('scientific name'), common: c('common name'), date: c('date'), time: c('time'),
    loc: c('location'), lat: c('latitude'), lng: c('longitude'), state: c('state/province'), county: c('county'),
    protocol: c('protocol'), duration: c('duration (min)'), km: c('distance traveled (km)') };
}

/** "2026-05-09" for a date (in local time, as eBird's dates are). */
function isoDay_(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** The distance between two points, in km, along the Earth's surface (the haversine formula). */
function kmBetween_(a, b) {
  const rad = x => x * Math.PI / 180, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Countries whose English names take "the" in a sentence ("a trip in the United Kingdom"), by code, since
// the map's short names vary ("Falkland Is.", "Dominican Rep."). Labels and menus keep the plain name.
const COUNTRIES_WITH_THE_ = new Set(['GB', 'US', 'NL', 'PH', 'BS', 'GM', 'AE', 'MV', 'SC', 'DO', 'CF', 'KM', 'CD', 'IM', 'VA',
  'FK', 'FO', 'KY', 'SB', 'MH', 'TC', 'VG', 'VI', 'MP', 'CK', 'IO', 'UM', 'BQ']);

/** A country's name as it reads in a sentence: "the United Kingdom", but "Thailand". */
function countryInSentence_(cc, name) {
  return COUNTRIES_WITH_THE_.has(cc) ? 'the ' + name : name;
}

/**
 * The one area a trip's stops all share, for its title ("A trip in Suffolk"): their county, or their
 * state or province where eBird has no counties (Thailand). null if they're in more than one, and then
 * the title names the country instead.
 * @return {?{state:string, county:string}}
 */
function tripArea_(stops) {
  const key = s => (s.state || '') + '|' + (s.county || '');
  if (!stops || !stops.length || stops.some(s => !s.state || s.state.length < 3)) return null;
  if (new Set(stops.map(key)).size !== 1) return null;
  return { state: stops[0].state, county: stops[0].county || '' };
}

/** The year, if a range is exactly one calendar year (1 January to 31 December), else null. */
function wholeYear_(from, to) {
  const m = /^(\d{4})-01-01$/.exec(String(from || ''));
  return m && to === m[1] + '-12-31' ? Number(m[1]) : null;
}

/**
 * Every day with a checklist, and the trips they make, for choosing a day out.
 * A trip: two or more days in a row (a day off in between is allowed) in the same country,
 * with at least three checklists.
 * @return {{days: Array<{date:string, lists:number, species:number, country:string, states:string[], counties:string[]}>,
 *           trips: Array<{from:string, to:string, days:number, lists:number, species:number, country:string}>,
 *           years: Array<{year:number, from:string, to:string, days:number, lists:number, species:number}>}}  newest first
 */
function outings_(rows, index) {
  if (!rows || rows.length < 2) return { days: [], trips: [], years: [] };
  const col = outingColumns_(rows[0]);
  if (col.date < 0 || col.sci < 0) return { days: [], trips: [], years: [] };
  const byDay = new Map();
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r], d = parseEbirdDate_(row[col.date]);
    if (!d) continue;
    const key = isoDay_(d);
    const day = byDay.get(key) || { date: key, subs: new Set(), sp: new Set(), countries: [], states: [], counties: [] };
    byDay.set(key, day);
    if (col.sub >= 0) day.subs.add(String(row[col.sub] || '').trim());
    const state = col.state >= 0 ? String(row[col.state] || '').trim() : '';
    const county = col.county >= 0 ? String(row[col.county] || '').trim() : '';
    if (state && !day.states.includes(state)) day.states.push(state);
    if (state && !day.countries.includes(state.slice(0, 2))) day.countries.push(state.slice(0, 2));
    if (county && !day.counties.includes(county)) day.counties.push(county);
    const res = resolveEbirdName_(String(row[col.sci] || '').trim(), col.common >= 0 ? String(row[col.common] || '').trim() : '', index);
    if (!res.skip && res.target !== undefined && res.target !== null) day.sp.add(res.target);
  }
  const sorted = [...byDay.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  // Trips: consecutive days (at most one day apart) in the same country
  const trips = [];
  let run = null;
  const dayGap = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const close = () => {
    if (run && run.days.length >= 2 && run.subs.size >= 3) {
      trips.push({ from: run.days[0].date, to: run.days[run.days.length - 1].date, days: dayGap(run.days[0].date, run.days[run.days.length - 1].date) + 1,
        lists: run.subs.size, species: run.sp.size, country: run.country });
    }
    run = null;
  };
  sorted.forEach(day => {
    const country = day.countries[0] || '';
    if (run && (country !== run.country || dayGap(run.days[run.days.length - 1].date, day.date) > 2)) close();
    if (!run) run = { days: [], subs: new Set(), sp: new Set(), country };
    run.days.push(day);
    day.subs.forEach(x => run.subs.add(x));
    day.sp.forEach(x => run.sp.add(x));
  });
  close();
  const days = sorted.map(d => ({ date: d.date, lists: d.subs.size, species: d.sp.size, country: d.countries[0] || '', states: d.states, counties: d.counties })).reverse();
  // Each calendar year with a checklist: for "A year in birds"
  const byYear = new Map();
  sorted.forEach(d => {
    const y = Number(d.date.slice(0, 4));
    const e = byYear.get(y) || { year: y, from: y + '-01-01', to: y + '-12-31', days: 0, subs: new Set(), sp: new Set(), curve: [] };
    e.days++;
    d.subs.forEach(x => e.subs.add(x));
    d.sp.forEach(x => e.sp.add(x));
    e.curve.push([d.date.slice(5), e.sp.size]);           // species so far that year, day by day ("11-29", 641)
    byYear.set(y, e);
  });
  const years = [...byYear.values()].map(e => ({ year: e.year, from: e.from, to: e.to, days: e.days, lists: e.subs.size, species: e.sp.size, curve: e.curve }))
    .sort((a, b) => b.year - a.year);
  return { days, trips: trips.reverse(), years };
}

/**
 * A day out (from = to) or a trip (a range of days): every checklist in it as a stop, in order,
 * with what each one added. Lists with no start time go last in their day.
 * @param {Map<number,string>} liferChecklist  species number -> the checklist of its first sighting (your lifers)
 * A stop is a visit: one list, or several in a row at the same place (Merlin saves each bird as its own list).
 * @return {{from, to, stops: Array<{sub, subs:string[], lists:number, date, time:?number, endTime:?number, loc, lat:?number, lng:?number,
 *            state, county, protocol ('' if a mix), minutes:?number, km:?number, byCar:boolean, species:number[], added:number[], lifers:number[]}>,
 *           species: Array<{i, stops:number[], lifer:boolean}>,   in the order first seen
 *           totals: {species, lifers, stops, lists, days, kmLogged:?number, kmByCar:number, kmOnFoot:?number, kmBetween:number, fieldMinutes:number, untimed:number},
 *   kmLogged: eBird's distance travelled, all lists together; kmByCar: the part from lists faster than
 *   anyone walks while birding (BY_CAR_KMH_), kmOnFoot: the rest. null where nothing was logged.
 *   kmTravelled: kmBetween (straight lines between stops) plus kmLogged: the whole journey, at least.
 *           highlights: {best:?number, firstLifer:?{i, stop}, onlyOnce:number, bestDay:?{date, species}, start:?number, end:?number}}}
 */
function dayReport_(rows, index, from, to, liferChecklist) {
  const empty = { from, to, stops: [], species: [], totals: { species: 0, lifers: 0, stops: 0, lists: 0, days: 0, kmLogged: null, kmByCar: 0, kmOnFoot: null, kmBetween: 0, kmTravelled: 0, fieldMinutes: 0, untimed: 0 },
    highlights: { best: null, firstLifer: null, onlyOnce: 0, bestDay: null, start: null, end: null } };
  if (!rows || rows.length < 2) return empty;
  const col = outingColumns_(rows[0]);
  if (col.date < 0 || col.sci < 0) return empty;
  const cell = (row, c) => (c >= 0 ? String(row[c] == null ? '' : row[c]).trim() : '');
  const numOrNull = v => (v === '' || !isFinite(Number(v)) ? null : Number(v));
  const byStop = new Map();
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r], d = parseEbirdDate_(row[col.date]);
    if (!d) continue;
    const day = isoDay_(d);
    if (day < from || day > to) continue;
    const sub = cell(row, col.sub) || 'row-' + r;
    let stop = byStop.get(sub);
    if (!stop) {
      const t = col.time >= 0 ? parseEbirdTime_(row[col.time]) : 1440;
      const lat = numOrNull(cell(row, col.lat)), lng = numOrNull(cell(row, col.lng));
      stop = { sub, date: day, time: t < 1440 ? t : null, loc: cell(row, col.loc), lat, lng, state: cell(row, col.state), county: cell(row, col.county),
        protocol: cell(row, col.protocol).replace(/^eBird( -)?\s*/i, ''), minutes: numOrNull(cell(row, col.duration)), km: numOrNull(cell(row, col.km)),
        species: [], order: byStop.size };
      byStop.set(sub, stop);
    }
    const res = resolveEbirdName_(cell(row, col.sci), cell(row, col.common), index);
    if (!res.skip && res.target !== undefined && res.target !== null && !stop.species.includes(res.target)) stop.species.push(res.target);
  }
  const lists = [...byStop.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
    (a.time === null ? 1440 : a.time) - (b.time === null ? 1440 : b.time) || a.order - b.order);
  // Distance, list by list (before they're grouped): eBird's distance travelled on each travelling count.
  // A list faster than anyone walks while birding was driven (a car, a boat, a safari bus)
  lists.forEach(s => { s.byCar = s.km !== null && !!s.minutes && s.km / (s.minutes / 60) > BY_CAR_KMH_; });
  const logged = lists.filter(s => s.km !== null);
  const kmLogged = logged.length ? logged.reduce((t, s) => t + s.km, 0) : null;
  const kmByCar = logged.filter(s => s.byCar).reduce((t, s) => t + s.km, 0);
  // Visits: lists one after another at the same place (within VISIT_KM_ and VISIT_GAP_MIN_) are one stop. Merlin saves each
  // bird as its own little checklist, so a morning in the garden can be fifteen lists in one spot.
  const stops = [];
  lists.forEach(l => {
    delete l.order;
    const v = stops[stops.length - 1];
    const samePlace = v && v.date === l.date && (v.time === null) === (l.time === null) &&
      v.lat !== null && v.lng !== null && l.lat !== null && l.lng !== null && kmBetween_(v, l) <= VISIT_KM_ &&
      (l.time === null || l.time - v.endTime <= VISIT_GAP_MIN_);
    if (!samePlace) {
      stops.push(Object.assign({}, l, { subs: [l.sub], lists: 1, species: l.species.slice(),
        endTime: l.time !== null ? l.time + (l.minutes || 0) : null }));
      return;
    }
    v.subs.push(l.sub);
    v.lists++;
    l.species.forEach(i => { if (!v.species.includes(i)) v.species.push(i); });
    if (l.time !== null) v.endTime = Math.max(v.endTime, l.time + (l.minutes || 0));
    if (l.minutes !== null) v.minutes = (v.minutes || 0) + l.minutes;
    if (l.km !== null) v.km = (v.km || 0) + l.km;
    v.byCar = v.byCar || l.byCar;
    if (v.protocol !== l.protocol) v.protocol = '';            // a mix: the popup says how many lists instead
  });
  const subs = new Set(lists.map(s => s.sub));
  const isLifer = i => !!liferChecklist && subs.has(liferChecklist.get(i));
  const where = new Map();                                   // species -> the stops it was at
  stops.forEach((s, n) => {
    s.added = s.species.filter(i => !where.has(i));
    s.lifers = s.added.filter(isLifer);
    s.species.forEach(i => { if (!where.has(i)) where.set(i, []); where.get(i).push(n); });
  });
  const species = [...where].map(([i, at]) => ({ i, stops: at, lifer: isLifer(i) }));
  // The straight lines between stops (visits), as the crow flies
  let between = 0;
  for (let n = 1; n < stops.length; n++) {
    const a = stops[n - 1], b = stops[n];
    if (a.lat !== null && a.lng !== null && b.lat !== null && b.lng !== null) between += kmBetween_(a, b);
  }
  const timed = stops.filter(s => s.time !== null);
  const days = [...new Set(stops.map(s => s.date))];
  const perDay = days.map(date => ({ date, species: new Set(stops.filter(s => s.date === date).flatMap(s => s.species)).size }));
  let best = null;
  stops.forEach((s, n) => { if (best === null || s.species.length > stops[best].species.length) best = n; });
  const firstLiferStop = stops.findIndex(s => s.lifers.length);
  return {
    from, to, stops, species,
    totals: {
      species: species.length, lifers: species.filter(x => x.lifer).length, stops: stops.length, lists: lists.length, days: days.length,
      kmLogged, kmByCar, kmOnFoot: kmLogged === null ? null : kmLogged - kmByCar, kmBetween: between,
      // All of it: getting from one checklist to the next (as the crow flies), and moving during them (eBird's
      // distance travelled). Added, never one or the other, so a single logged walk can't hide a 5,000 km trip
      kmTravelled: between + (kmLogged || 0),
      fieldMinutes: lists.reduce((t, s) => t + (s.minutes || 0), 0), untimed: stops.length - timed.length,
    },
    highlights: {
      best,
      firstLifer: firstLiferStop >= 0 ? { i: stops[firstLiferStop].lifers[0], stop: firstLiferStop } : null,
      onlyOnce: stops.length > 1 ? species.filter(x => x.stops.length === 1).length : 0,
      bestDay: days.length > 1 ? perDay.reduce((a, b) => (b.species > a.species ? b : a)) : null,
      start: days.length === 1 && timed.length ? timed[0].time : null,
      end: days.length === 1 && timed.length ? Math.max(...timed.map(s => s.endTime)) : null,
    },
  };
}

/**
 * The species-through-the-day line: after each stop, how many species so far. (Not on the page at the
 * moment: the chart was taken out to give the route map room. Kept, with its tests, for when it returns.)
 * x is minutes from the start of the first day (a trip's later days carry on from 1440, 2880…);
 * a list with no time sits at the end of its day's timed lists.
 */
function dayCurve_(report) {
  const days = [...new Set(report.stops.map(s => s.date))];
  let total = 0, lastX = 0;
  return report.stops.map((s, n) => {
    const base = days.indexOf(s.date) * 1440;
    const x = s.time !== null ? base + s.time : Math.max(lastX, base + 12 * 60);
    lastX = s.time !== null ? x + (s.minutes || 0) : x;
    total += s.added.length;
    return { x, y: total, stop: n, added: s.added.length, untimed: s.time === null };
  });
}

// ---------------------------------------------------------------------------
//  Ask your list (uses AskYourList.js, loaded before this)
// ---------------------------------------------------------------------------

/**
 * Unpacks countries.json (made by tools/build-countries.js).
 * @return {{byCode: Object<string,{name:string, region:string}>, names: Object<string,string>}}
 *   names: every name a country is known by (tidied) -> its usual name, e.g. "uk" -> "United Kingdom"
 */
function loadCountries_(data) {
  const byCode = {}, names = {};
  Object.keys((data && data.countries) || {}).forEach(code => {
    const [name, region, ...others] = data.countries[code];
    byCode[code] = { name, region };
    [name].concat(others).forEach(n => { names[askTidy_(n)] = name; });
  });
  return { byCode, names };
}

/** A date as YYYY-MM-DD, in the visitor's own time zone (as the lifers list shows it). */
function isoDay_(d) {
  return d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : null;
}

/**
 * The visitor's list as the tables questions are run on (see ASK_TABLES_).
 * Families and orders are worked out from the species rows by runQuery_.
 * @param {Object} d  from buildDashboard_
 * @param {Object} checklist  from loadChecklist_
 * @param {Object} [countries]  from loadCountries_; without it, countries show as codes
 * @param {Object} [totals]  docs/data/region-totals.json: state names and eBird's species totals;
 *   without it, states show as codes (AU-VIC) and "% seen" is empty
 */
function askData_(d, checklist, countries, totals, traits) {
  const TR = traits || new Map();
  const C = countries || { byCode: {}, names: {} };
  const countryName = code => (C.byCode[code] && C.byCode[code].name) || code;
  const T = totals || {};
  const stateName = code => (T.names && T.names[code]) || code;
  const placeName = k => k.includes('|') ? k.split('|')[1] : stateName(k);    // a county key, or a state code
  const pctOf = (n, of) => of ? Math.min(100, Math.round(1000 * n / of) / 10) : null;
  const firsts = new Map(d.lifers.map(l => [l.i, l]));
  const st = (d.stats && d.stats.species) || {}, cst = (d.stats && d.stats.countries) || {};
  const nameOf = i => (i === null || i === undefined) ? null : checklist.species[i].common || checklist.species[i].sci;
  const species = checklist.species.map(s => {
    const l = firsts.get(s.i);
    return {
      common: s.common, scientific: s.sci, family: s.familyEn || s.family, familyLatin: s.family, order: s.order,
      iucn: String(s.iucn || '').split(' ')[0], threatened: THREATENED_.test(s.iucn), extinct: s.extinct,
      seen: !!l,
      firstSeen: l ? isoDay_(l.date) : null,
      firstYear: l && l.date ? l.date.getFullYear() : null,
      firstMonth: l && l.date ? l.date.getMonth() + 1 : null,
      firstPlace: l ? l.place : null,
      firstCountry: st[s.i] && st[s.i].firstCountry ? countryName(st[s.i].firstCountry) : null,
      checklists: st[s.i] ? st[s.i].checklists : 0,
      countries: (d.speciesCountries[s.i] || []).map(countryName),
      places: st[s.i] ? [...new Set((st[s.i].states || []).concat(st[s.i].counties || []).map(placeName))] : [],
      // "Worldwide" species count towards every land region, as on the region bars
      regions: checklist.regions.filter(r => r !== 'Worldwide' && inRegion_(s, r)),
      ...traitFields_(TR.get(s.sci)),
    };
  });
  const years = [...new Set(Object.keys(d.perYear).concat(Object.keys(d.speciesPerYear), Object.keys(d.checklistsPerYear)))]
    .map(Number).sort((a, b) => a - b)
    .map(y => ({ year: y, lifers: d.perYear[y] || 0, species: d.speciesPerYear[y] || 0, checklists: d.checklistsPerYear[y] || 0 }));
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const months = MONTH_NAMES.map((name, m) => ({
    month: m + 1, name, lifers: d.perMonth[m], species: d.speciesPerMonth[m], checklists: d.checklistsPerMonth[m],
  }));
  return {
    species,
    countries: d.countries.map(c => {
      const f = cst[c.code] || {};
      return {
        country: countryName(c.code), region: (C.byCode[c.code] && C.byCode[c.code].region) || '', species: c.species,
        firstVisit: isoDay_(f.firstVisit), firstSpecies: nameOf(f.firstSpecies),
        lifers: f.lifers || 0, firstLifer: nameOf(f.firstLifer), firstLiferDate: isoDay_(f.firstLiferDate),
      };
    }),
    // States, provinces and counties: from eBird's State/Province and County columns
    places: Object.entries((d.stats && d.stats.states) || {}).map(([code, p]) => ({ key: code, p, level: 'state' }))
      .concat(Object.entries((d.stats && d.stats.counties) || {}).map(([k, p]) => ({ key: k, p, level: 'county' })))
      .map(({ key, p, level }) => {
        const state = key.split('|')[0], country = countryName(state.split('-')[0]);
        const recorded = (level === 'state' ? T.regions && T.regions[key] : T.counties && T.counties[key]) || null;
        return {
          place: placeName(key), level, country,
          within: level === 'state' ? country : stateName(state) + ', ' + country,
          species: p.species, lifers: p.lifers, recorded, pctSeen: pctOf(p.species, recorded),
          firstVisit: isoDay_(p.firstVisit), firstSpecies: nameOf(p.firstSpecies),
          firstLifer: nameOf(p.firstLifer), firstLiferDate: isoDay_(p.firstLiferDate),
        };
      }),
    years,
    months,
    countryNames: C.names,
  };
}

/**
 * Turns Lyrebird's reply to a question into something to show. The query is
 * checked again here, so a faulty or tampered Lyrebird still can't run
 * anything outside the allowed tables and fields.
 * @return {{status:'query', query:Object, reason:string}|{status:'cannot'|'invalid'|'error', reason:string}}
 */
function queryFromLyrebird_(reply) {
  if (!reply || !reply.ok) return { status: 'error', reason: (reply && reply.message) || 'no answer from the AI' };
  const reason = String(reply.reason || '').slice(0, 200);
  if (reply.status === 'cannot') return { status: 'cannot', reason: reason || 'That question can\'t be answered from your list.' };
  if (reply.status !== 'query') return { status: 'invalid', reason: reason || 'the AI\'s answer could not be used' };
  const checked = checkQuery_(reply.query);
  if (checked.problem) return { status: 'invalid', reason: checked.problem };
  return { status: 'query', query: checked.query, reason };
}

// ---------- Traits: size, range, habitat, diet… (docs/data/traits.json, from tools/build-traits.js) ----------
const TRAIT_FIELDS_ = ['mass', 'massSource', 'wing', 'tail', 'beak', 'rangeSize', 'lifestyle', 'migration',
  'habitat', 'diet', 'elevationMin', 'elevationMax', 'islandOnly', 'restrictedRange', 'flightless', 'clutchMax', 'nest', 'nestSite',
  'wingspan', 'wingspanMin', 'wingspanMax', 'wingspanEstimated'];
const TRAIT_YESNO_ = ['islandOnly', 'restrictedRange', 'flightless', 'wingspanEstimated'];

/**
 * Unpacks traits.json: words were stored as numbers (positions in "values"),
 * yes/no as 1/0, and empty fields at the end trimmed off.
 * @return {Map<string, Object>}  AviList scientific name -> { mass, habitat, … }
 */
function unpackTraits_(data) {
  const out = new Map();
  if (!data || !data.species || !Array.isArray(data.fields)) return out;
  const values = data.values || {};
  Object.keys(data.species).forEach(sci => {
    const row = data.species[sci], t = {};
    data.fields.forEach((f, i) => {
      const v = row[i];
      if (v === null || v === undefined) return;
      if (TRAIT_YESNO_.includes(f)) t[f] = v === 1;
      else if (values[f]) t[f] = Array.isArray(v) ? v.map(x => values[f][x]) : values[f][v];
      else t[f] = v;
    });
    out.set(sci, t);
  });
  return out;
}

/** One species' trait fields for "Ask your list", with null (unknown) where there's no value. */
function traitFields_(t) {
  const o = {};
  TRAIT_FIELDS_.forEach(f => { o[f] = t && t[f] !== undefined ? t[f] : (f === 'nest' || f === 'nestSite' ? [] : null); });
  return o;
}

// ---------- Fact files: everything known about one species, from every source ----------

const IUCN_NAMES_ = { LC: 'Least Concern', NT: 'Near Threatened', VU: 'Vulnerable', EN: 'Endangered', CR: 'Critically Endangered',
  EW: 'Extinct in the Wild', EX: 'Extinct', DD: 'Data Deficient', NE: 'Not Evaluated' };

/** "Alcedo atthis" -> "Alcedo_atthis": the stickers' file name. */
function stickerName_(sci) { return String(sci).replace(/ /g, '_'); }

/**
 * Where a species' sticker is: a small thumbnail kept with the site, and the
 * full-size one on the pinned CDN. null if the species has no sticker.
 * @param {Object} sp  a checklist species ({sci, family, order})
 * @param {Object} stickers  docs/data/stickers.json
 */
function stickerFor_(sp, stickers) {
  if (!stickers || !sp || (stickers.none || []).includes(sp.sci)) return null;
  const name = stickerName_(sp.sci);
  return { thumb: 'stickers/' + name + '.webp', full: stickers.cdn + 'stickers/' + sp.order + '/' + sp.family + '/' + name + '.webp' };
}

/** The species' page on Bird Album (the stickers' own guide), or '' if it has none. */
function birdAlbumUrl_(sp, stickers) {
  const pages = (stickers && stickers.pages) || {};
  const slug = sp.sci in pages ? pages[sp.sci]
    : String(sp.common).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug ? 'https://birdalbum.com/birds/' + slug + '/' : '';
}

/**
 * The fact file for one species, as plain values for the page to lay out.
 * Each fact says which dataset it came from, so the reader can judge it.
 * @param {Object} sp  the checklist species
 * @param {Object} row  its row in askData_'s species table (records and traits)
 * @param {Object} extra  { lifer, range, stickers }: its lifer record (if seen), AviList range text, stickers.json
 */
function factFile_(sp, row, extra) {
  const e = extra || {}, r = row || {};
  const n = (v, dp) => Number(v).toLocaleString('en-GB', { maximumFractionDigits: dp === undefined ? 1 : dp });
  const has = v => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length);
  const fact = (label, value, source) => (has(value) ? { label, value: String(value), source } : null);
  const weight = has(r.mass) ? (r.mass >= 1000 ? n(r.mass / 1000, 1) + ' kg' : n(r.mass) + ' g') : null;
  const elevation = has(r.elevationMin) && has(r.elevationMax)
    ? (r.elevationMin === r.elevationMax ? n(r.elevationMax, 0) + ' m' : n(r.elevationMin, 0) + '–' + n(r.elevationMax, 0) + ' m')
    : has(r.elevationMax) ? 'up to ' + n(r.elevationMax, 0) + ' m' : null;
  // Wingspan (cm in the data): metres from 1 m up; a measured range as "74–76 cm"; an estimate as "about 34 cm"
  const span = cm => (cm >= 100 ? n(cm / 100, 2) + ' m' : n(cm, 0) + ' cm');
  const spanText = !has(r.wingspan) ? null
    : r.wingspanEstimated ? 'about ' + span(r.wingspan) + ' (estimated from wing length)'
      : has(r.wingspanMin) && has(r.wingspanMax) && Math.round(r.wingspanMin) !== Math.round(r.wingspanMax)
        ? (r.wingspanMax >= 100 ? n(r.wingspanMin / 100, 2) + '–' + span(r.wingspanMax) : n(r.wingspanMin, 0) + '–' + span(r.wingspanMax))
        : span(r.wingspan);
  const range = has(r.rangeSize) ? (r.rangeSize >= 1e6 ? n(r.rangeSize / 1e6, 1) + ' million km²' : n(r.rangeSize, 0) + ' km²') : null;
  const iucn = String(sp.iucn || '').split(' ')[0];
  const tags = [
    r.islandOnly && 'Breeds only on islands',
    r.restrictedRange && 'Restricted range (under 50,000 km²)',
    r.flightless && 'Flightless',
    sp.extinct && 'Extinct',
  ].filter(Boolean);
  const lifer = e.lifer || null;
  const clean = list => list.filter(Boolean);
  return {
    i: sp.i, common: sp.common, sci: sp.sci,
    family: sp.familyEn || sp.family, familyLatin: sp.family, order: sp.order,
    iucn, iucnName: IUCN_NAMES_[iucn] || '', threatened: THREATENED_.test(sp.iucn || ''),
    sticker: stickerFor_(sp, e.stickers),
    tags,
    habitat: r.habitat || null,
    habits: habitsText_(r),
    range: e.range ? e.range.charAt(0).toUpperCase() + e.range.slice(1) : '',   // AviList's text starts in lower case
    regions: (sp.regions || []).filter(x => x !== 'Worldwide'),
    worldwide: (sp.regions || []).includes('Worldwide'),
    size: clean([
      fact('Weight', weight, r.massSource || ''),
      // Wingspan, tip to tip; where there's none (gamebirds, penguins…), the folded wing AVONET measures
      spanText ? fact('Wingspan', spanText, 'Fox et al. 2026') : fact('Folded wing', has(r.wing) ? n(r.wing) + ' mm' : null, 'AVONET'),
      fact('Tail', has(r.tail) ? n(r.tail) + ' mm' : null, 'AVONET'),
      fact('Beak', has(r.beak) ? n(r.beak) + ' mm' : null, 'AVONET'),
    ]),
    life: clean([
      fact('Main habitat', r.habitat, 'BIRDBASE'),
      fact('Main diet', r.diet, 'BIRDBASE'),
      fact('Lifestyle', r.lifestyle, 'AVONET'),
      fact('Migration', r.migration, 'AVONET'),
      fact('Usual altitude', elevation, 'BIRDBASE'),
      fact('Range size', range, 'AVONET'),
      fact('Clutch', has(r.clutchMax) ? 'up to ' + n(r.clutchMax) + ' egg' + (r.clutchMax === 1 ? '' : 's') : null, 'BIRDBASE'),
      // Nest: the type; or, where BIRDBASE doesn't record the type, where the nest is; or "Not recorded"
      has(r.nest) ? { label: 'Nest', value: r.nest.join(' or '), source: 'BIRDBASE', nest: r.nest }
        : has(r.nestSite) ? { label: 'Nest', value: r.nestSite.map((st, i) => nestSiteWords_(st, i > 0)).join(' or '), source: 'BIRDBASE', sites: r.nestSite }
          : { label: 'Nest', value: 'Not recorded', source: '', missing: true },
    ]),
    seen: !!r.seen,
    records: r.seen ? {
      firstSeen: r.firstSeen, firstPlace: r.firstPlace || '',
      checklist: lifer && /^S\d+$/.test(lifer.checklist) ? lifer.checklist : '',
      checklists: r.checklists || 0,
      countries: r.countries || [], places: r.places || [],
    } : null,
    links: clean([
      sp.code && { label: 'eBird', url: 'https://ebird.org/species/' + encodeURIComponent(sp.code) },
      e.stickers && birdAlbumUrl_(sp, e.stickers) && { label: 'Bird Album', url: birdAlbumUrl_(sp, e.stickers) },
    ]),
  };
}

/**
 * A trip's birds in the order seen: by the first stop each was seen at. eBird's export says which stop a
 * bird was on but not when on the checklist (its rows are in taxonomic order), so birds from the same
 * stop keep taxonomic order between them.
 * @param {Array<{i:number, stops:number[]}>} species  dayReport_'s species
 * @return {Array}  a new array, in that order
 */
function seenOrder_(species) {
  const first = x => (x.stops && x.stops.length ? Math.min(...x.stops) : Infinity);
  return (species || []).slice().sort((a, b) => first(a) - first(b) || a.i - b.i);
}

/**
 * Your latest outing, for the Trip generator to open on and the "Latest trip" card: your latest trip
 * (days in a row in one country), unless you've had a day out since, then that day. A day out is
 * one with two checklists or more if there is one (a single quick list isn't much of an outing).
 * @param {Object} outings  outings_: { days, trips } (newest first)
 * @return {{from:string, to:string, trip:Object|null, day:Object|null}|null}
 */
function latestOuting_(outings) {
  const days = (outings && outings.days) || [], trip = ((outings && outings.trips) || [])[0] || null;
  const day = days.find(x => x.lists >= 2) || days[0] || null;
  if (trip && (!day || trip.to >= day.date)) return { from: trip.from, to: trip.to, trip, day: null };
  return day ? { from: day.date, to: day.date, trip: null, day } : null;
}

// ---------- Friends: a life list shared under a code, and two lists compared ----------

/**
 * What's shared with friends: your display name, the totals, and each species as
 * [eBird code (or scientific name, where AviList has no eBird code), first date, first country].
 * No checklists, places, times, coordinates or comments.
 * @param {Object} d  buildDashboard_'s result
 * @param {Object} checklist  loadChecklist_'s result
 * @param {string} name  the display name
 * @param {Date} [today]
 */
function shareSummary_(d, checklist, name, today, trip, bests, look) {
  const ymd = x => (x && typeof x.getFullYear === 'function' && !isNaN(x) ? x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0') : '');
  const stats = (d.stats && d.stats.species) || {};
  const birds = (d.lifers || []).map(l => {
    const sp = checklist.species[l.i];
    return [sp.code || sp.sci, ymd(l.date), (stats[l.i] && stats[l.i].firstCountry) || ''];
  });
  return { v: 1, name: String(name || '').trim().slice(0, 40), made: ymd(today || new Date()),
    totals: { species: birds.length, families: d.totals.families, countries: d.totals.countries }, birds, ...(trip ? { trip } : {}),
    ...(look ? { look } : {}),
    ...(bests ? { bests: { day: bests.day, trip: bests.trip, place: sharedSpot_(bests.place, bests.names), checklist: sharedSpot_(bests.checklist, bests.names),
      logged: bests.logged && { key: bests.logged.key, lists: bests.logged.lists } } } : {}) };
}

/**
 * Lifers in a period, from first-sighting dates ("2026-11-03"): this year ("2026") or this month ("2026-11"),
 * with the newest of them. Works for your list and a friend's alike, since both have first dates.
 * @param {Array<{i:number, date:string}>} firsts
 * @return {{n:number, newest:?{i:number, date:string}}}
 */
function periodLifers_(firsts, period) {
  const inIt = firsts.filter(f => f.date && f.date.startsWith(period));
  return { n: inIt.length, newest: inIt.reduce((b, f) => (!b || f.date > b.date ? f : b), null) };
}

// How rare a bird is, worldwide: its IUCN Red List status first, then how few of AviList's world regions it lives in
const RARITY_RANK_ = { CR: 5, EN: 4, VU: 3, NT: 2 };
function rarity_(sp) {
  const status = String(sp.iucn || '').split(' ')[0], regions = (sp.regions || []).length + (sp.visits || []).length;
  return (RARITY_RANK_[status] || 1) * 100 + Math.max(0, 50 - regions);
}
/**
 * The rarest lifer in a period (by rarity_), from first-sighting dates: this year ("2026") or month ("2026-11").
 * @return {?{i:number, date:string, status:string, regions:number}}
 */
function rarestLifer_(firsts, period, checklist) {
  let best = null, score = -1;
  firsts.forEach(f => {
    if (!f.date || !f.date.startsWith(period)) return;
    const sp = checklist.species[f.i], r = rarity_(sp);
    if (r > score || (r === score && f.date > best.date)) { best = f; score = r; }
  });
  if (!best) return null;
  const sp = checklist.species[best.i];
  return { i: best.i, date: best.date, status: String(sp.iucn || '').split(' ')[0], regions: (sp.regions || []).length };
}

// ---------- Birding together ----------
// Each outing is a day and a square of the map about 2 km across (0.02 degrees of latitude and longitude).
// Two friends' lists from the same morning at the same reserve land in the same square, or one next to it,
// so each list shares a scrambled fingerprint of its own squares and checks a friend's against its own and the 8 around them.
const TOGETHER_GRID_ = 0.02, TOGETHER_MAX_ = 5000;
/** The fingerprint before scrambling: "2026-05-09|2575|-71". */
const togetherKey_ = (date, a, b) => date + '|' + a + '|' + b;

/**
 * Every outing in a file as a day and a square: the species you logged there that day and its first location's name.
 * Lists with no position are left out. Newest first, at most TOGETHER_MAX_.
 * @return {Array<{key:string, date:string, a:number, b:number, loc:string, species:number[]}>}
 */
function outingSpots_(rows, index) {
  if (!rows || rows.length < 2) return [];
  const col = outingColumns_(rows[0]);
  if (col.date < 0 || col.sci < 0 || col.lat < 0 || col.lng < 0) return [];
  const cell = (row, c) => (c >= 0 ? String(row[c] == null ? '' : row[c]).trim() : '');
  const spots = new Map();
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r], d = parseEbirdDate_(row[col.date]);
    const lat = parseFloat(cell(row, col.lat)), lng = parseFloat(cell(row, col.lng));
    if (!d || !isFinite(lat) || !isFinite(lng)) continue;
    const date = isoDay_(d), a = Math.floor(lat / TOGETHER_GRID_ + 1e-9), b = Math.floor(lng / TOGETHER_GRID_ + 1e-9), key = togetherKey_(date, a, b);
    let spot = spots.get(key);
    if (!spot) { spot = { key, date, a, b, loc: cell(row, col.loc), species: [] }; spots.set(key, spot); }
    const res = resolveEbirdName_(cell(row, col.sci), cell(row, col.common), index);
    if (!res.skip && res.target !== undefined && res.target !== null && !spot.species.includes(res.target)) spot.species.push(res.target);
  }
  return [...spots.values()].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0)).slice(0, TOGETHER_MAX_);
}

/** The keys to look for in a friend's fingerprints: this outing's square and the 8 around it, on the same day. */
function togetherNear_(spot) {
  const keys = [];
  for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) keys.push(togetherKey_(spot.date, spot.a + da, spot.b + db));
  return keys;
}

/**
 * The days you birded with a friend: your outings that match one of theirs (has(key) says if a key matches).
 * The species are yours, from your own lists on those outings; lifers are birds you first saw on one of them.
 * @param {Array<{i:number, date:string}>} lifers  your lifers, with their first dates ("2026-05-09")
 * @return {?{days:number, outings:number, species:number[], lifers:number[], first:{date, loc}, last:{date, loc}}}
 */
function togetherWith_(spots, has, lifers) {
  const met = spots.filter(s => togetherNear_(s).some(has));
  if (!met.length) return null;
  const species = new Set(), days = new Set();
  met.forEach(s => { days.add(s.date); s.species.forEach(i => species.add(i)); });
  const onDay = new Map();
  met.forEach(s => { const set = onDay.get(s.date) || new Set(); s.species.forEach(i => set.add(i)); onDay.set(s.date, set); });
  const together = (lifers || []).filter(l => l.date && onDay.has(l.date) && onDay.get(l.date).has(l.i)).map(l => l.i);
  const byDate = met.slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  const at = s => ({ date: s.date, loc: s.loc });
  return { days: days.size, outings: met.length, species: [...species], lifers: together, first: at(byDate[0]), last: at(byDate[byDate.length - 1]) };
}

// ---------- A year so far, on this day, families not yet seen, and the daily quiz ----------
/** Species seen in a year by a day of the year ("11-29"), from outings_'s year curve: for "by this date last year". */
function yearSoFar_(year, md) {
  let n = 0;
  (year && year.curve || []).forEach(([d, k]) => { if (d <= md) n = k; });
  return n;
}

/**
 * On this day in earlier years: your days out and lifers on today's date (month and day). If there are none, the
 * nearest ones in the coming week instead (soon: true).
 * @param {Array<{i, date:Date}>} lifers  @param {Array<{date:string, species:number, country:string}>} days  @param {Date} today
 * @return {{md:string, soon:boolean, days:Array, lifers:Array}}
 */
function onThisDay_(lifers, days, today) {
  const y = today.getFullYear(), mdOf = d => String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const pick = md => ({
    days: days.filter(d => d.date.slice(5) === md && Number(d.date.slice(0, 4)) < y).sort((a, b) => (a.date < b.date ? 1 : -1)),
    lifers: lifers.filter(l => l.date && mdOf(l.date) === md && l.date.getFullYear() < y),
  });
  const md = mdOf(today), now = pick(md);
  if (now.days.length || now.lifers.length) return Object.assign({ md, soon: false }, now);
  for (let k = 1; k <= 7; k++) {
    const t = new Date(y, today.getMonth(), today.getDate() + k), next = pick(mdOf(t));
    if (next.days.length || next.lifers.length) return Object.assign({ md: mdOf(t), soon: true }, next);
  }
  return { md, soon: false, days: [], lifers: [] };
}

/**
 * The bird families you haven't seen yet, with where they breed and an example bird (the most widespread).
 * A region counts for a family only if at least a tenth of its species breed there: AviList's regions come from
 * countries, so a handful of South American flycatchers in French Guiana (part of France) would otherwise make
 * tyrant flycatchers "European". Where they only pass through or stray doesn't count either. Families found in a region you've birded in come first.
 * @param {Set<string>} myRegions  the AviList regions of the countries you've birded in
 * @return {Array<{family, familyEn, species:number, regions:string[], near:string[], example:number}>}
 */
function familyGaps_(lifers, checklist, myRegions) {
  const seen = new Set(lifers.map(l => checklist.species[l.i].family));
  const fams = new Map();
  checklist.species.forEach(sp => {
    if (sp.extinct || seen.has(sp.family)) return;
    const f = fams.get(sp.family) || { family: sp.family, familyEn: sp.familyEn, species: 0, regions: new Map(), example: sp.i, reach: -1 };
    f.species++;
    const where = sp.regions;
    where.forEach(r => f.regions.set(r, (f.regions.get(r) || 0) + 1));
    if (where.length > f.reach) { f.reach = where.length; f.example = sp.i; }
    fams.set(sp.family, f);
  });
  return [...fams.values()].map(f => {
    const regions = [...f.regions].filter(([r, n]) => r !== 'Worldwide' && n >= Math.max(1, Math.ceil(f.species / 10)))
      .sort((a, b) => b[1] - a[1]).map(([r]) => r);                 // where most of them are, first
    return { family: f.family, familyEn: f.familyEn, species: f.species, regions, near: regions.filter(r => myRegions.has(r)), example: f.example };
  }).sort((a, b) => (b.near.length > 0) - (a.near.length > 0) || b.species - a.species || a.familyEn.localeCompare(b.familyEn));
}

/**
 * How a goal for the year is going: how many to go, the days left, the pace needed, and whether you're ahead of an
 * even pace through the year (the goal shared out day by day).
 * @return {{toGo:number, daysLeft:number, perWeek:number, expected:number, ahead:number, done:boolean}}
 */
function goalProgress_(have, goal, today) {
  const y = today.getFullYear(), start = new Date(y, 0, 1), end = new Date(y + 1, 0, 1), day = 86400000;
  const yearDays = Math.round((end - start) / day), dayOf = Math.floor((new Date(y, today.getMonth(), today.getDate()) - start) / day) + 1;
  const daysLeft = yearDays - dayOf, toGo = Math.max(0, goal - have), expected = Math.round(goal * dayOf / yearDays);
  return { toGo, daysLeft, perWeek: daysLeft > 0 ? Math.round(toGo / daysLeft * 7 * 10) / 10 : toGo, expected, ahead: have - expected, done: have >= goal };
}

/**
 * A year in birds: its totals, best day and best trip (most species), rarest lifer, first and last lifers, the
 * month with the most lifers, and the countries birded. From what the dashboard already works out.
 * @return {?{year, species, lifers, days, lists, countries:string[], bestDay, bestTrip, rarest, first, last, busiest:?{month:number, n:number}}}
 */
function yearInBirds_(d, year, checklist) {
  const o = d.outings || {}, y = (o.years || []).find(x => x.year === year);
  if (!y) return null;
  const inYear = s => String(s).slice(0, 4) === String(year);
  const days = (o.days || []).filter(x => inYear(x.date)), trips = (o.trips || []).filter(t => inYear(t.from) || inYear(t.to));
  const lifers = d.lifers.filter(l => l.date && l.date.getFullYear() === year).sort((a, b) => a.date - b.date);
  const best = (list, f) => list.reduce((b, x) => (!b || f(x) > f(b) ? x : b), null);
  const months = Array(12).fill(0);
  lifers.forEach(l => months[l.date.getMonth()]++);
  const top = months.reduce((b, n, m) => (n > months[b] ? m : b), 0);
  const firsts = lifers.map(l => ({ i: l.i, date: isoDay_(l.date) }));
  return { year, species: y.species, lifers: lifers.length, days: y.days, lists: y.lists,
    countries: [...new Set(days.flatMap(x => (x.states || []).map(s => s.slice(0, 2)).concat(x.country ? [x.country] : [])).filter(Boolean))],
    bestDay: best(days, x => x.species), bestTrip: best(trips, t => t.species),
    rarest: rarestLifer_(firsts, String(year), checklist),
    first: lifers[0] || null, last: lifers[lifers.length - 1] || null,
    busiest: months[top] ? { month: top, n: months[top] } : null };
}

/**
 * Family collections: each family you've seen, how many of its living species you have, and the ones you don't;
 * the closest to complete first (then the smaller family first, as it's nearer to done).
 * @return {Array<{family, familyEn, seen:number, total:number, missing:number[]}>}
 */
function familyProgress_(lifers, checklist) {
  const mine = new Set(lifers.map(l => l.i)), fams = new Map();
  checklist.species.forEach(sp => {
    if (sp.extinct) return;
    const f = fams.get(sp.family) || { family: sp.family, familyEn: sp.familyEn, seen: 0, total: 0, missing: [] };
    f.total++;
    if (mine.has(sp.i)) f.seen++; else f.missing.push(sp.i);
    fams.set(sp.family, f);
  });
  return [...fams.values()].filter(f => f.seen).sort((a, b) => b.seen / b.total - a.seen / a.total || a.total - b.total || a.familyEn.localeCompare(b.familyEn));
}

/**
 * A year of days out as a calendar: a row per month, a cell per day, each with the species seen that day (0 if
 * you didn't go out) and a shade from 0 to 4 against the year's best day; and the year's five busiest days.
 * @return {{months: Array<Array<{date:string, species:number, level:number}>>, max:number, top:Array, daysOut:number}}
 */
function calendarOf_(days, year) {
  const by = new Map((days || []).filter(d => d.date.slice(0, 4) === String(year)).map(d => [d.date, d]));
  const max = Math.max(0, ...[...by.values()].map(d => d.species));
  const months = Array.from({ length: 12 }, (_, m) => {
    const n = new Date(year, m + 1, 0).getDate();
    return Array.from({ length: n }, (_, k) => {
      const date = year + '-' + String(m + 1).padStart(2, '0') + '-' + String(k + 1).padStart(2, '0'), d = by.get(date), sp = d ? d.species : 0;
      return { date, species: sp, level: !d ? 0 : Math.max(1, Math.ceil(4 * sp / (max || 1))) };
    });
  });
  const top = [...by.values()].sort((a, b) => b.species - a.species || (a.date < b.date ? -1 : 1)).slice(0, 5);
  return { months, max, top, daysOut: by.size };
}

// ---------- Plan my trip: places near you with new birds, and a plan the AI proposes and this code checks ----------
// Straight lines are about a third shorter than real paths and roads; a car also needs parking at each stop, and
// public transport waiting for each bus or train ("park": minutes added to each leg). As Lyrebird tells the AI.
const PLAN_SPEED_ = { foot: { kmh: 4, wiggle: 1.3, park: 0 }, car: { kmh: 40, wiggle: 1.3, park: 10 }, transit: { kmh: 20, wiggle: 1.3, park: 10 } };

/**
 * The places to choose from: recent sightings of birds new for you, gathered by place (an eBird hotspot, or a
 * named spot), the most new birds first (then the nearest), at most max of them, with each one's distance from
 * the start and from each other (straight lines, km, one decimal).
 * @param {Array<{i:number, lat:number, lng:number, loc:string, hotspot?:string}>} sightings
 * @return {{places: Array<{id, key, name, lat, lng, km, birds:number[]}>, between: number[][]}}
 */
function planCandidates_(sightings, start, max) {
  const one = v => Math.round(v * 10) / 10, by = new Map();
  (sightings || []).forEach(s => {
    if (!isFinite(s.lat) || !isFinite(s.lng)) return;
    const key = s.hotspot || (String(s.loc || '') + '@' + Number(s.lat).toFixed(3) + ',' + Number(s.lng).toFixed(3));
    const p = by.get(key) || { key, name: String(s.loc || 'A reported sighting').slice(0, 80), lat: Number(s.lat), lng: Number(s.lng), birds: [] };
    if (!p.birds.includes(s.i)) p.birds.push(s.i);
    by.set(key, p);
  });
  const places = [...by.values()].map(p => Object.assign(p, { km: one(kmBetween_(start, p)) }))
    .sort((a, b) => b.birds.length - a.birds.length || a.km - b.km).slice(0, max || 12)
    .map((p, k) => Object.assign({ id: 'P' + (k + 1) }, p));
  return { places, between: places.map(a => places.map(b => one(kmBetween_(a, b)))) };
}

/**
 * What a typed start is (Plan a trip's "Start from" box): coordinates, read here with nothing sent ("51.53, -0.14",
 * "51.53N 0.14W"); a full UK postcode ("SW1A 1AA") or just its first half ("SW1A"), for postcodes.io; or a place
 * name, for Photon. Null for nothing typed, or coordinates off the globe.
 * @return {{kind:'coords', lat:number, lng:number}|{kind:'postcode'|'outcode', code:string}|{kind:'place', q:string}|null}
 */
function parseStart_(text) {
  const t = String(text || '').trim().replace(/\s+/g, ' ');
  if (!t) return null;
  const c = t.match(/^(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i);
  if (c) {
    const lat = Number(c[1]) * (/s/i.test(c[2] || '') ? -1 : 1), lng = Number(c[3]) * (/w/i.test(c[4] || '') ? -1 : 1);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { kind: 'coords', lat, lng } : null;
  }
  const pc = t.toUpperCase().match(/^([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})$/);
  if (pc) return { kind: 'postcode', code: pc[1] + ' ' + pc[2] };
  if (/^[A-Z]{1,2}\d[A-Z\d]?$/i.test(t)) return { kind: 'outcode', code: t.toUpperCase() };
  return { kind: 'place', q: t.slice(0, 100) };
}

/**
 * Photon's answer (GeoJSON from OpenStreetMap) as a short list to pick from: each with a name and where it is
 * ("Rainham Marshes, Havering, United Kingdom": the region only when there's no town or county), its position, and no two the same.
 * @return {Array<{label:string, lat:number, lng:number}>}
 */
function photonPlaces_(json, max) {
  const seen = new Set(), out = [];
  ((json && json.features) || []).forEach(f => {
    const p = f.properties || {}, xy = (f.geometry || {}).coordinates || [];
    if (!isFinite(xy[0]) || !isFinite(xy[1]) || !p.name) return;
    const town = p.city || p.district || p.county;
    const parts = [p.name, town || p.state, p.country].filter(Boolean)
      .filter((x, k, all) => all.indexOf(x) === k);                       // ("London, London": once)
    const label = parts.join(', ');
    if (seen.has(label)) return;
    seen.add(label);
    out.push({ label, lat: Number(xy[1]), lng: Number(xy[0]) });
  });
  return out.slice(0, max || 5);
}

/** Minutes to cover a straight-line distance, on foot, by car (with parking) or by public transport (with waiting). */
function legMinutes_(km, travel) {
  const s = PLAN_SPEED_[travel] || PLAN_SPEED_.foot;
  return Math.round(km * s.wiggle / s.kmh * 60 + (km > 0.3 ? s.park : 0));
}

/** A plan's stops in order, with each leg, the birds new at each stop (not already at an earlier one), and the totals (with the way back). */
function planRoute_(order, places, between, travel) {
  let km = 0, minutes = 0;
  const covered = new Set();
  const stops = order.map((o, k) => {
    const p = places[o.at], leg = k === 0 ? p.km : between[order[k - 1].at][o.at];
    km += leg; minutes += legMinutes_(leg, travel) + o.minutes;
    const fresh = p.birds.filter(i => !covered.has(i));
    fresh.forEach(i => covered.add(i));
    return { id: p.id, name: p.name, lat: p.lat, lng: p.lng, legKm: leg, legMinutes: legMinutes_(leg, travel), minutes: o.minutes, why: o.why || '', birds: fresh, alsoHere: p.birds.filter(i => !fresh.includes(i)) };
  });
  const back = order.length ? places[order[order.length - 1].at].km : 0;
  km += back; minutes += legMinutes_(back, travel);
  return { stops, km: Math.round(km * 10) / 10, minutes, backKm: back, lifers: covered.size };
}

/**
 * Checks the AI's plan against the places it was given: each stop a real place, once; a reason that names a bird
 * not reported at that stop is left out; and if it takes longer than the time you have (with the way back, and a
 * little leeway), the last stops are dropped until it fits. names: species number -> English name.
 * @return {{ok:boolean, reason?:string, route?:Object, notes:string[]}}
 */
function checkPlan_(ai, places, between, opts, names) {
  const notes = [], seen = new Set(), at = new Map(places.map((p, k) => [p.id, k]));
  const allBirds = [...new Set(places.flatMap(p => p.birds))];
  let order = [];
  (ai && Array.isArray(ai.stops) ? ai.stops : []).forEach(s => {
    if (!s || !at.has(s.id) || seen.has(s.id)) return;
    seen.add(s.id);
    const k = at.get(s.id), mins = Math.round(Number(s.minutes));
    let why = String(s.why || '').trim();
    const said = allBirds.filter(i => why.toLowerCase().includes(String(names(i)).toLowerCase()));
    if (said.some(i => !places[k].birds.includes(i))) { why = ''; if (!notes.includes('wrongbird')) notes.push('wrongbird'); }
    order.push({ at: k, minutes: mins >= 15 && mins <= 240 ? mins : 60, why });
  });
  if (!order.length) return { ok: false, reason: 'it didn\'t choose any of the places', notes };
  const budget = opts.hours * 60 * 1.1;
  let route = planRoute_(order, places, between, opts.travel);
  while (route.minutes > budget && order.length > 1) { order = order.slice(0, -1); route = planRoute_(order, places, between, opts.travel); if (!notes.includes('shortened')) notes.push('shortened'); }
  if (route.minutes > budget) return { ok: false, reason: 'even its first stop takes longer than the time you have', notes };
  return { ok: true, route, notes };
}

/**
 * A plan made by code alone (when the AI's doesn't pass, or isn't available): from the start, the place with the
 * most birds not yet covered for the time it costs, again and again, while it still fits with the way back.
 * Longer at places with more birds: 30 minutes, and 10 more for each new bird, up to two hours (shorter, but never
 * under half an hour, if that's what fits).
 */
function greedyPlan_(places, between, opts) {
  const budget = opts.hours * 60, covered = new Set(), order = [];
  let here = -1;
  for (;;) {
    let best = null;
    places.forEach((p, k) => {
      if (order.some(o => o.at === k)) return;
      const fresh = p.birds.filter(i => !covered.has(i)).length;
      if (!fresh) return;
      const leg = here < 0 ? p.km : between[here][k];
      let stay = Math.min(120, 30 + 10 * fresh);
      const trial = planRoute_(order.concat([{ at: k, minutes: stay }]), places, between, opts.travel);
      if (trial.minutes > budget) stay -= trial.minutes - budget;          // a shorter stop, if that's what fits
      if (stay < 30) return;                                               // under half an hour isn't worth the trip
      const score = fresh / (legMinutes_(leg, opts.travel) + stay);
      if (!best || score > best.score) best = { k, stay, score };
    });
    if (!best) break;
    order.push({ at: best.k, minutes: best.stay });
    places[best.k].birds.forEach(i => covered.add(i));
    here = best.k;
  }
  return order.length ? planRoute_(order, places, between, opts.travel) : null;
}

/**
 * Today's quiz: its birds and how each is asked. `each` by ear (birds with a recording) and `each` by picture,
 * taking turns (picture first), from a shuffle seeded by the date so it's the same all day. With too few
 * recordings, pictures make up the rest. @return {Array<{sp, ear:boolean}>}
 */
function dailyPick_(pool, hasSound, each, rnd) {
  const order = shuffled_(pool, rnd), ear = order.filter(hasSound).slice(0, each);
  const onEar = new Set(ear.map(sp => sp.sci)), pics = order.filter(sp => !onEar.has(sp.sci)).slice(0, each * 2 - ear.length);
  const out = [], P = pics.slice(), E = ear.slice();
  while (P.length || E.length) {
    if (P.length) out.push({ sp: P.shift(), ear: false });
    if (E.length) out.push({ sp: E.shift(), ear: true });
  }
  return out;
}

/**
 * Birds to practise: one you get wrong in any quiz joins the list (back to the start if it was there); each
 * right answer counts towards leaving it, and RIGHT_TO_LEAVE in a row takes it off. { sci: right answers so far }.
 */
const PRACTICE_RIGHT_ = 2;
function practiceAfter_(list, sci, correct) {
  const out = Object.assign({}, list || {});
  if (!correct) out[sci] = 0;
  else if (sci in out) { out[sci]++; if (out[sci] >= PRACTICE_RIGHT_) delete out[sci]; }
  return out;
}

/**
 * The countries you bird in most, for the top of a list of every country: the most days out first (so home, usually),
 * the same number in the list's own order. Only ones the list has.
 * @param {Array<[string, string]>} all  [code, name] of every country
 * @param {Array<{country:string}>} days  your days out (daysAndTrips_)
 * @return {Array<[string, string]>}
 */
function myCountries_(all, days, most) {
  const n = new Map();
  (days || []).forEach(d => { if (d.country) n.set(d.country, (n.get(d.country) || 0) + 1); });
  return all.filter(c => n.has(c[0])).sort((a, b) => n.get(b[0]) - n.get(a[0])).slice(0, most || 6);
}

/**
 * Your list and each friend's, for one place: of the species eBird has recorded there, how many each friend has
 * seen that you haven't, how many you have that they haven't, and how many you both have (seen anywhere: it's
 * about the place's birds). The most to gain from first; and "any of them": birds there any friend has, you don't;
 * and the other way round, birds there you have and none of them does.
 * @param {number[]} place  species numbers recorded in the place
 * @param {Array<{code, name, has:function(number):boolean}>} friends
 * @return {{rows: Array<{code, name, theirs:number[], mine:number[], both:number}>, anyTheirs: Array<{i:number, who:string[]}>, onlyMine:number[], mineHere:number}}
 */
function placeDiff_(place, mine, friends) {
  const rows = friends.map(f => ({ code: f.code, name: f.name,
    theirs: place.filter(i => f.has(i) && !mine.has(i)), mine: place.filter(i => mine.has(i) && !f.has(i)), both: place.filter(i => mine.has(i) && f.has(i)).length }))
    .sort((a, b) => b.theirs.length - a.theirs.length || a.name.localeCompare(b.name));
  const anyTheirs = place.filter(i => !mine.has(i)).map(i => ({ i, who: friends.filter(f => f.has(i)).map(f => f.name) })).filter(x => x.who.length)
    .sort((a, b) => b.who.length - a.who.length || a.i - b.i);
  const onlyMine = place.filter(i => mine.has(i) && !friends.some(f => f.has(i)));
  return { rows, anyTheirs, onlyMine, mineHere: place.filter(i => mine.has(i)).length };
}

/** The daily quiz's record after a round on a day ("2026-11-29"): a streak of days in a row, and the best one. */
function dailyAfter_(rec, day, score) {
  rec = rec || { last: '', streak: 0, best: 0, scores: {} };
  const scores = Object.assign({}, rec.scores || {});
  if (rec.last === day) return Object.assign({}, rec, { scores: Object.assign(scores, { [day]: Math.max(score, scores[day] || 0) }) });
  const d = new Date(day + 'T12:00:00'), y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  const yesterday = y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0');
  const streak = rec.last === yesterday ? rec.streak + 1 : 1;
  scores[day] = score;
  Object.keys(scores).sort().slice(0, -60).forEach(k => delete scores[k]);    // the latest 60 days are plenty
  return { last: day, streak, best: Math.max(rec.best || 0, streak), scores };
}

// ---------- The day's games on every device ----------
/**
 * Two streak records ({last, streak, best, scores}) for the same game, from two devices, made one: the one
 * played more recently carries the streak, the longest streak is kept, and every day's score is kept (the higher
 * if both played it).
 */
function mergeStreak_(a, b) {
  if (!a || !a.last) return b && b.last ? b : a || b || null;
  if (!b || !b.last) return a;
  const base = b.last > a.last || (b.last === a.last && (b.streak || 0) > (a.streak || 0)) ? b : a;
  const scores = Object.assign({}, a.scores || {});
  Object.entries(b.scores || {}).forEach(([d, v]) => { scores[d] = Math.max(v, scores[d] === undefined ? -1 : scores[d]); });
  Object.keys(scores).sort().slice(0, -60).forEach(k => delete scores[k]);
  return { last: base.last, streak: base.streak || 0, best: Math.max(a.best || 0, b.best || 0, base.streak || 0), scores };
}

/**
 * Finished games from another device, taken in: a day finished there and not here (unplayed, or only started
 * here) is taken as it was finished there; a day finished here stays as it is.
 * @param {Object} here  this device's days ({"2026-12-08": {done, …}})
 * @param {Object} there the other device's finished days
 * @return {{days: Object, took: string[], behind: boolean}} the days now, which were taken, and whether this device
 *   has a finished day the other doesn't (so it should send its own)
 */
function mergeGameDays_(here, there) {
  const days = Object.assign({}, here || {}), took = [];
  Object.entries(there || {}).forEach(([d, rec]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !rec || !rec.done) return;
    if (days[d] && days[d].done) return;
    days[d] = Object.assign({}, rec, { sent: true });     // its result went to friends from the device it was played on
    took.push(d);
  });
  const behind = Object.entries(days).some(([d, rec]) => rec && rec.done && !(there && there[d] && there[d].done) && !took.includes(d));
  return { days, took, behind };
}

/**
 * The Hide's notebook from two devices made one: every day either played, and for a day both played, the birds either named,
 * each at its fewest tries. The seat (which deals your birds) is the one already kept, so all your devices come to share it.
 * @param {{days: Object, seat: string}} here this device's notebook days and seat
 * @param {{days: Object, seat: string}} there what your other devices kept
 * @return {{days: Object, seat: string, took: string[], behind: boolean}} the days now, the seat, which days changed here, and
 *   whether this device has something the other doesn't (so it should send its own)
 */
function mergeHideBook_(here, there) {
  const mine = (here && here.days) || {}, theirs = (there && there.days) || {}, days = Object.assign({}, mine), took = [];
  const same = (a, b) => !!a && !!b && a.place === b.place && JSON.stringify([...(a.birds || [])].sort()) === JSON.stringify([...(b.birds || [])].sort()) &&
    JSON.stringify(Object.entries(a.tries || {}).sort()) === JSON.stringify(Object.entries(b.tries || {}).sort());
  let behind = false;
  Object.entries(theirs).forEach(([d, t]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !t || !Array.isArray(t.birds)) return;
    const h = mine[d];
    let m = t;
    if (h) {
      const tries = Object.assign({}, t.tries, h.tries);
      Object.keys(t.tries || {}).forEach(b => { if (h.tries && h.tries[b]) tries[b] = Math.min(h.tries[b], t.tries[b]); });
      m = { place: h.place, birds: [...new Set((h.birds || []).concat(t.birds))], tries };
    }
    if (!same(m, h)) { days[d] = m; took.push(d); }
    if (!same(m, t)) behind = true;
  });
  if (Object.keys(mine).some(d => !theirs[d])) behind = true;
  const seat = (there && there.seat) || (here && here.seat) || '';
  if (here && here.seat && !(there && there.seat)) behind = true;
  return { days, seat, took, behind };
}

/** A device's finished days to send: the latest few, so what's kept stays small. */
function finishedDays_(days, keep) {
  const out = {};
  Object.keys(days || {}).filter(d => days[d] && days[d].done).sort().slice(-(keep || 7)).forEach(d => { out[d] = days[d]; });
  return out;
}

// ---------- Your eBird file on your other devices, sealed ----------
/**
 * How new a file is, as text that sorts: its newest observation date and its number of rows
 * ("2026-11-27|00004321"). A later date, or the same date with more rows, is the newer file.
 * @param {Array<Array>} rows the file's rows, read and tidied (the first is the header)
 */
function listMark_(rows) {
  const head = (rows && rows[0]) || [], at = head.findIndex(h => String(h).trim() === 'Date');
  let newest = '0000-00-00';
  if (at >= 0) rows.forEach((r, k) => { const d = String(r[at] || ''); if (k && /^\d{4}-\d{2}-\d{2}$/.test(d) && d > newest) newest = d; });
  return newest + '|' + String(Math.max(0, (rows || []).length - 1)).padStart(8, '0');
}

/** The key a file is sealed with: made from your edit key, which only your own devices have (Lyrebird keeps only its fingerprint). */
async function fileKey_(editKey) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lifelist-file|' + editKey));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const squeeze_ = async (bytes, how) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(how)).arrayBuffer());
const toBase64_ = bytes => { let s = ''; for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000)); return btoa(s); };
const fromBase64_ = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

/**
 * Your eBird file, sealed for your other devices: squeezed (gzip), then locked (AES-GCM) with a key from your
 * edit key, as text. Lyrebird keeps it but can't read it; any device with your edit key can open it.
 * @return {Promise<string>} base64: 12 bytes of IV, then the locked bytes
 */
async function sealList_(text, name, editKey) {
  const packed = await squeeze_(new TextEncoder().encode(JSON.stringify({ text, name: String(name || ''), saved: Date.now() })), new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await fileKey_(editKey), packed));
  const out = new Uint8Array(12 + locked.length);
  out.set(iv); out.set(locked, 12);
  return toBase64_(out);
}

/** Opens a sealed file: { text, name, saved }. Fails (rejects) with the wrong edit key or a damaged copy. */
async function openList_(sealed, editKey) {
  const bytes = fromBase64_(sealed);
  const packed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, await fileKey_(editKey), bytes.subarray(12));
  return JSON.parse(new TextDecoder().decode(await squeeze_(new Uint8Array(packed), new DecompressionStream('gzip'))));
}

// ---------- Finding a bird by name: the search box, and links to a fact file ----------
/** A name for comparing: no accents, capitals, hyphens or punctuation ("Black-capped" = "black capped"). */
const plainName_ = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Birds whose English name (or other English name, or scientific name) matches what's typed, best first:
 * the whole name, then names starting with it, then a word starting with it, then anywhere in a name.
 * Among equally good matches, birds you've seen come first. Extinct birds are left out.
 * @param {Set<number>} [seen]  your species
 * @return {number[]} species numbers
 */
function findBirds_(q, checklist, seen, limit) {
  q = plainName_(q);
  if (q.length < 2) return [];
  const score = name => {
    const n = plainName_(name);
    if (!n) return 9;
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if ((' ' + n).includes(' ' + q)) return 2;
    return n.includes(q) ? 3 : 9;
  };
  const found = [];
  checklist.species.forEach(sp => {
    if (sp.extinct) return;
    const s = Math.min(score(sp.common), score(sp.alt), score(sp.sci));
    if (s < 9) found.push({ i: sp.i, s, mine: seen && seen.has(sp.i) ? 0 : 1, name: sp.common });
  });
  return found.sort((a, b) => a.s - b.s || a.mine - b.mine || a.name.localeCompare(b.name)).slice(0, limit || 8).map(x => x.i);
}

/** The one bird a name means (English, other English or scientific; "Common-Kingfisher" as in a link), or -1. */
function birdByName_(name, checklist) {
  const q = plainName_(name);
  if (!q) return -1;
  const sp = checklist.species.find(s => !s.extinct && (plainName_(s.common) === q || plainName_(s.alt) === q || plainName_(s.sci) === q)) ||
    checklist.species.find(s => plainName_(s.common) === q || plainName_(s.sci) === q);
  return sp ? sp.i : -1;
}

/**
 * Your own photos and recordings of a species: the Macaulay Library catalogue numbers in eBird's export
 * ("ML Catalog Numbers", several to a sighting), newest first, each with its date and place.
 * @return {Array<{id:string, date:string, loc:string}>}
 */
function mediaFor_(rows, index, target) {
  if (!rows || rows.length < 2) return [];
  const H = rows[0].map(h => String(h).trim().toLowerCase()), c = n => H.indexOf(n);
  const col = { ml: c('ml catalog numbers'), sci: c('scientific name'), common: c('common name'), date: c('date'), loc: c('location') };
  if (col.ml < 0 || col.sci < 0) return [];
  const out = [], seen = new Set();
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r], ids = String(row[col.ml] || '').match(/\d{4,12}/g);
    if (!ids) continue;
    const res = resolveEbirdName_(String(row[col.sci] || '').trim(), col.common >= 0 ? String(row[col.common] || '').trim() : '', index);
    if (res.skip || res.target !== target) continue;
    const d = col.date >= 0 ? parseEbirdDate_(row[col.date]) : null;
    ids.forEach(id => { if (!seen.has(id)) { seen.add(id); out.push({ id, date: d ? isoDay_(d) : '', loc: col.loc >= 0 ? String(row[col.loc] || '').trim() : '' }); } });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/**
 * Where and when you first saw a species: its earliest dated record with a position (the time breaks a tie).
 * @return {?{lat:number, lng:number, date:string, loc:string}}
 */
function firstSighting_(rows, index, target) {
  if (!rows || rows.length < 2) return null;
  const H = rows[0].map(h => String(h).trim().toLowerCase()), c = n => H.indexOf(n);
  const col = { sci: c('scientific name'), common: c('common name'), date: c('date'), time: c('time'), lat: c('latitude'), lng: c('longitude'), loc: c('location') };
  if (col.sci < 0 || col.date < 0 || col.lat < 0 || col.lng < 0) return null;
  let best = null;
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r], d = parseEbirdDate_(row[col.date]), lat = parseFloat(row[col.lat]), lng = parseFloat(row[col.lng]);
    if (!d || !isFinite(lat) || !isFinite(lng)) continue;
    const res = resolveEbirdName_(String(row[col.sci] || '').trim(), col.common >= 0 ? String(row[col.common] || '').trim() : '', index);
    if (res.skip || res.target !== target) continue;
    const key = d.getTime() + parseEbirdTime_(col.time >= 0 ? row[col.time] : '') * 60000;
    if (!best || key < best.key) best = { key, lat, lng, date: isoDay_(d), loc: col.loc >= 0 ? String(row[col.loc] || '').trim() : '' };
  }
  return best && { lat: best.lat, lng: best.lng, date: best.date, loc: best.loc };
}

/**
 * Lifers that are new since the list was last loaded: the ones whose scientific name wasn't in it then, newest first.
 * @param {Array<{i:number, date:?Date}>} lifers
 * @param {string[]} lastKeys  the scientific names of the lifers last time
 */
function newSince_(lifers, lastKeys, checklist) {
  const had = new Set((lastKeys || []).map(k => String(k).toLowerCase()));
  return lifers.filter(l => !had.has(checklist.species[l.i].sci.toLowerCase()))
    .sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));
}

/**
 * The states and provinces each of your lifers was seen in, for sharing (if you tick it): { "AU-VIC": [places in the
 * shared list of birds], … }, in the same order as shareSummary_'s birds. Just eBird's region codes.
 */
function sharedStates_(d) {
  const stats = (d.stats && d.stats.species) || {}, out = {};
  (d.lifers || []).forEach((l, k) => ((stats[l.i] && stats[l.i].states) || []).forEach(code => {
    if (/^[A-Z]{2}-[A-Z0-9]{1,4}$/.test(code)) (out[code] = out[code] || []).push(k);
  }));
  return out;
}

/** Was a bird seen in a place (a country "AU" or a state "AU-VIC"), from the states it was seen in? */
const seenIn_ = (states, region) => (states || []).some(s => s === region || s.startsWith(region + '-'));

/** A best place or checklist as shared: its area always, its location's name only if you chose to share names. */
function sharedSpot_(x, names) {
  if (!x) return null;
  const out = Object.assign({}, x);
  if (!names) delete out.name;
  return out;
}

/**
 * Your bests, for the friends' leaderboard: the most species in one day, in one trip, at one place (every
 * checklist at the same location) and on one checklist, and the bird on the most checklists. A place and a
 * checklist come with their area (county and state); their location's name is kept as `name`, which is only
 * shared if you choose (a personal location is often someone's home).
 * @param {Object} d  buildDashboard_'s result (outings and stats)
 * @param {Array<Array>} rows  the eBird file's rows
 * @param {Object} index  { bySci, byCommon, fixes }
 * @return {{day:?{date, species, cc}, trip:?{from, to, species, countries}, place:?{species, cc, state, county, name},
 *   checklist:?{date, species, cc, state, county, name}, logged:?{key, lists, i}}}
 */
function bests_(d, rows, index, checklist) {
  const o = d.outings || {}, most = (list, f) => (list || []).reduce((b, x) => (!b || f(x) > f(b) ? x : b), null);
  const day = most(o.days, x => x.species), trip = most(o.trips, x => x.species);
  // One place: every checklist at the same location name (in the same state), all species together;
  // one checklist: the species on a single list
  let place = null, list = null;
  if (rows && rows.length > 1) {
    const col = outingColumns_(rows[0]), at = new Map(), lists = new Map();
    const cell = (row, c) => (c >= 0 ? String(row[c] == null ? '' : row[c]).trim() : '');
    if (col.loc >= 0 && col.sci >= 0) {
      for (let r = 1; r < rows.length; r++) {
        const row = rows[r], loc = cell(row, col.loc), state = cell(row, col.state), county = cell(row, col.county);
        const res = resolveEbirdName_(cell(row, col.sci), cell(row, col.common), index);
        if (res.skip || res.target === undefined || res.target === null) continue;
        const where = { cc: /^[A-Z]{2}$/.test(state.slice(0, 2)) ? state.slice(0, 2) : '', state: /^[A-Z]{2}-[A-Z0-9]{1,4}$/.test(state) ? state : '', county: county.slice(0, 60), name: loc.slice(0, 60) };
        if (loc) {
          const k = loc + '|' + state, p = at.get(k) || Object.assign({ sp: new Set() }, where);
          p.sp.add(res.target);
          at.set(k, p);
        }
        const sub = cell(row, col.sub), d = parseEbirdDate_(row[col.date]);
        if (sub && d) {
          const l = lists.get(sub) || Object.assign({ sp: new Set(), date: isoDay_(d) }, where);
          l.sp.add(res.target);
          lists.set(sub, l);
        }
      }
      const out = x => x && Object.assign({ species: x.sp.size }, x, { sp: undefined });
      place = out(most([...at.values()], x => x.sp.size));
      list = out(most([...lists.values()], x => x.sp.size));
      [place, list].forEach(x => { if (x) delete x.sp; });
    }
  }
  const st = (d.stats && d.stats.species) || {};
  const top = most(Object.keys(st).map(Number).filter(i => checklist.species[i]), i => st[i].checklists);
  return {
    day: day && day.species ? { date: day.date, species: day.species, cc: /^[A-Z]{2}$/.test(day.country) ? day.country : '' } : null,
    trip: trip && trip.species ? { from: trip.from, to: trip.to, species: trip.species, countries: /^[A-Z]{2}$/.test(trip.country) ? [trip.country] : [] } : null,
    place,
    checklist: list,
    logged: top !== null && st[top].checklists ? { key: checklist.species[top].code || checklist.species[top].sci, lists: st[top].checklists, i: top } : null,
  };
}

/**
 * A friend's milestones, worked out from what they share (each species' first date and country):
 * as milestones_ (lifers, families, countries), so nothing more is shared for them.
 */
function friendMilestones_(lifers, checklist) {
  const list = [], countries = {};
  lifers.forEach((v, i) => {
    if (!v.date) return;
    const when = new Date(v.date + 'T12:00:00'), sp = checklist.species[i];
    list.push({ i, common: sp.common, familyLatin: sp.family, family: sp.familyEn || sp.family, date: when });
    if (v.cc && (!countries[v.cc] || when < countries[v.cc].firstVisit)) countries[v.cc] = { firstVisit: when };
  });
  return milestones_(list, countries);
}

/**
 * Birds reported near you (eBird's recent sightings, via Lyrebird) that are on a list you care about,
 * e.g. a friend's birds you haven't seen: each species once, at its nearest place, nearest first.
 * @param {Object} reply  {species: [{code, date, loc, lat, lng}]} from Lyrebird's "recent" with near
 * @param {Set<number>} wanted  checklist species
 * @param {{lat:number, lng:number}} here
 * @return {Array<{i, loc, date, km:?number, lat:?number, lng:?number}>}
 */
function birdsNear_(reply, checklist, wanted, here) {
  speciesFromKeys_([], checklist);
  const best = new Map();
  ((reply && reply.species) || []).forEach(o => {
    const i = checklist._byCode.get(o && o.code);
    if (i === undefined || !wanted.has(i)) return;
    const has = isFinite(o.lat) && isFinite(o.lng) && o.lat !== null && o.lng !== null;
    const km = has ? Math.round(kmBetween_(here, { lat: Number(o.lat), lng: Number(o.lng) }) * 10) / 10 : null;
    const b = { i, loc: String(o.loc || ''), date: String(o.date || ''), km, lat: has ? Number(o.lat) : null, lng: has ? Number(o.lng) : null };
    const had = best.get(i);
    if (!had || (km !== null && (had.km === null || km < had.km))) best.set(i, b);
  });
  return [...best.values()].sort((a, b) => (a.km === null) - (b.km === null) || (a.km || 0) - (b.km || 0) || a.i - b.i);
}

/**
 * Your latest trip as friends see it, if you choose to share it: its dates, the countries it was in, and
 * its species in the order first seen. No places, times, counts or checklists.
 * @param {Object} report  dayReport_'s result for the trip
 * @return {?{from:string, to:string, countries:string[], birds:string[]}}
 */
function shareTrip_(report, checklist) {
  if (!report || !report.species || !report.species.length) return null;
  const countries = [...new Set((report.stops || []).map(s => String(s.state || '').slice(0, 2)).filter(c => /^[A-Z]{2}$/.test(c)))].slice(0, 10);
  return { from: report.from, to: report.to, countries, birds: report.species.slice(0, 2000).map(s => checklist.species[s.i].code || checklist.species[s.i].sci) };
}

/** Shared species keys (eBird codes, or scientific names) as checklist species: {found: [i], unknown: n}. */
function speciesFromKeys_(keys, checklist) {
  if (!checklist._byCode) {
    checklist._byCode = new Map();
    checklist.species.forEach(sp => { if (sp.code) checklist._byCode.set(sp.code, sp.i); });
  }
  const found = [];
  let unknown = 0;
  (Array.isArray(keys) ? keys : []).forEach(k => {
    if (typeof k !== 'string') return;
    const i = checklist._byCode.has(k) ? checklist._byCode.get(k) : checklist.bySci.get(k.toLowerCase());
    if (i === undefined) unknown++; else if (!found.includes(i)) found.push(i);
  });
  return { found, unknown };
}

/** A friend's totals, counted the same way as yours: species, families and countries (of first sightings). */
function friendTotals_(lifers, checklist) {
  const families = new Set(), countries = new Set();
  lifers.forEach((v, i) => { families.add(checklist.species[i].family); if (v.cc) countries.add(v.cc); });
  return { species: lifers.size, families: families.size, countries: countries.size };
}

/**
 * A friend's latest trip, read safely, with the birds on it you haven't seen: possible lifers if you go.
 * @param {Object} summary  their shared summary
 * @param {Set<number>} mine  your species
 * @return {?{from, to, countries:string[], birds:number[], newForMe:number[]}}  birds in the order they saw them
 */
function friendTrip_(summary, checklist, mine) {
  const t = summary && summary.trip, day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (!t || !day(t.from) || !day(t.to)) return null;
  const birds = speciesFromKeys_(t.birds, checklist).found;
  if (!birds.length) return null;
  return { from: t.from, to: t.to, countries: (Array.isArray(t.countries) ? t.countries : []).filter(c => /^[A-Z]{2}$/.test(c)),
    birds, newForMe: birds.filter(i => !mine.has(i)) };
}

/**
 * A friend's shared list, read safely: each entry matched to a checklist species (by eBird code or
 * scientific name), with its first date and country. Anything malformed is skipped; names the
 * checklist doesn't know (a taxonomy difference) are counted, not shown.
 * @return {{name:string, made:string, lifers:Map<number,{date:string, cc:string}>, unknown:number}}
 */
function friendLifers_(summary, checklist) {
  speciesFromKeys_([], checklist);                           // makes the eBird code lookup, once
  const byCode = checklist._byCode;
  const lifers = new Map(), at = [];                          // at: each place in their list -> species number
  let unknown = 0;
  ((summary && Array.isArray(summary.birds)) ? summary.birds : []).slice(0, 12000).forEach((b, k) => {
    if (!Array.isArray(b) || typeof b[0] !== 'string') return;
    const i = byCode.has(b[0]) ? byCode.get(b[0]) : checklist.bySci.get(b[0].toLowerCase());
    if (i === undefined) { unknown++; return; }
    at[k] = i;
    lifers.set(i, { date: /^\d{4}-\d{2}-\d{2}$/.test(b[1]) ? b[1] : '', cc: /^[A-Z]{2}$/.test(b[2]) ? b[2] : '' });
  });
  // If they share them: the states and provinces each bird was seen in
  const states = summary && summary.states && typeof summary.states === 'object' ? summary.states : null;
  if (states) Object.keys(states).forEach(code => (Array.isArray(states[code]) ? states[code] : []).forEach(k => {
    const l = lifers.get(at[k]);
    if (l) (l.states = l.states || []).push(code);
  }));
  return { name: String((summary && summary.name) || 'A friend').slice(0, 40), made: String((summary && summary.made) || ''), lifers, unknown, states: !!states };
}

/**
 * Two life lists compared: the species you share, the ones only one of you has (in checklist order),
 * and the families where you differ most.
 * @param {Array<number>} mine  your species (checklist indexes)
 * @param {Map<number,Object>} theirs  friendLifers_'s lifers
 * @return {{both:number, onlyMine:number[], onlyTheirs:number[], families:Array<{family, latin, mine, theirs, members:number[]}>}}
 *   members: the family's species seen by either of you, in checklist order (for an example bird)
 */
function compareLists_(mine, theirs, checklist) {
  const m = new Set(mine), t = new Set(theirs.keys());
  const onlyMine = [...m].filter(i => !t.has(i)).sort((a, b) => a - b);
  const onlyTheirs = [...t].filter(i => !m.has(i)).sort((a, b) => a - b);
  const fam = new Map();
  const add = (i, who) => {
    const sp = checklist.species[i];
    const f = fam.get(sp.family) || { family: sp.familyEn || sp.family, latin: sp.family, mine: 0, theirs: 0, first: i, members: [] };
    f[who]++;
    f.first = Math.min(f.first, i);
    if (!f.members.includes(i)) f.members.push(i);
    fam.set(sp.family, f);
  };
  m.forEach(i => add(i, 'mine'));
  t.forEach(i => add(i, 'theirs'));
  const families = [...fam.values()].filter(f => f.mine !== f.theirs)
    .sort((a, b) => Math.abs(b.mine - b.theirs) - Math.abs(a.mine - a.theirs) || a.first - b.first)
    .map(({ family, latin, mine: a, theirs: b, members }) => ({ family, latin, mine: a, theirs: b, members: members.sort((x, y) => x - y) }));
  return { both: [...m].filter(i => t.has(i)).length, onlyMine, onlyTheirs, families };
}

// ---------- How a friend appears: their colour and their picture ----------

// The colours a sharer can choose (as SHARE_COLOURS_ in Lyrebird.gs), each readable on the page's paper
const SHARE_COLOURS_ = [['green', '#2f6b4f'], ['teal', '#1f7a7a'], ['blue', '#2d5fa8'], ['plum', '#7a3f8f'],
  ['rose', '#c0466e'], ['rust', '#b4532a'], ['gold', '#a8801f'], ['slate', '#55606e']];

/**
 * How someone appears to friends: the colour they chose (or, if none, one worked out from their code, so it
 * never changes), and their picture: the bird they chose, or else a bird whose name ends in their code's word.
 * @return {{colour:string, hex:string, i:?number}}
 */
function shareLook_(summary, code, checklist, hasSticker) {
  const look = (summary && summary.look) || {};
  let colour = SHARE_COLOURS_.find(([id]) => id === look.colour);
  if (!colour) {
    let h = 0;
    for (const ch of String(code || '')) h = (h * 31 + ch.charCodeAt(0)) % 9973;
    colour = SHARE_COLOURS_[h % SHARE_COLOURS_.length];
  }
  let i = look.bird ? speciesFromKeys_([look.bird], checklist).found[0] : undefined;
  if (i === undefined && code) {
    const word = String(code).split('-')[0], matches = checklist.species.filter(sp => !sp.extinct && shareWord_(sp.common) === word);
    const pick = matches.find(sp => !hasSticker || hasSticker(sp.i)) || matches[0];
    if (pick) i = pick.i;
  }
  return { colour: colour[0], hex: colour[1], i: i === undefined ? null : i };
}

// ---------- The bird a sharing code starts with ----------

/** A bird's code word: the last word of its English name, letters only (European Robin -> ROBIN, Bee-eater -> BEEEATER). */
function shareWord_(common) {
  return String(common || '').trim().split(/\s+/).pop().normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
}

// Well-known birds from around the world, each with a sticker: the choices offered when your own list has too few
const SHARE_FALLBACK_ = [
  'Apus apus', 'Nannus troglodytes', 'Milvus milvus', 'Tyto alba', 'Erithacus rubecula', 'Sterna hirundo', 'Ardea cinerea',
  'Fringilla coelebs', 'Corvus corax', 'Ardea alba', 'Eudocimus ruber', 'Anthus pratensis', 'Lanius collurio', 'Charadrius hiaticula',
  'Grus grus', 'Haliaeetus leucocephalus', 'Falco peregrinus', 'Morus bassanus', 'Podiceps cristatus', 'Upupa epops',
  'Garrulus glandarius', 'Falco tinnunculus', 'Alauda arvensis', 'Delichon urbicum', 'Oriolus oriolus', 'Hydrobates pelagicus',
  'Coturnix coturnix', 'Rallus aquaticus', 'Spinus spinus', 'Turdus philomelos', 'Motacilla alba', 'Setophaga petechia',
  'Fratercula arctica', 'Pandion haliaetus', 'Apteryx mantelli', 'Ramphastos toco', 'Ara macao', 'Aptenodytes forsteri',
  'Pelecanus onocrotalus', 'Phoenicopterus roseus', 'Ciconia ciconia', 'Pycnonotus jocosus', 'Acridotheres tristis', 'Pica pica',
  'Coracias garrulus', 'Buceros rhinoceros', 'Alcedo atthis', 'Cuculus canorus', 'Cinnyris asiaticus', 'Pharomachrus mocinno',
  'Momotus momota', 'Piranga olivacea', 'Cardinalis cardinalis', 'Sialia sialis', 'Poecile atricapillus', 'Sitta europaea',
  'Cyanistes caeruleus', 'Cinclus cinclus', 'Sturnus vulgaris', 'Passer domesticus', 'Emberiza citrinella', 'Carduelis carduelis',
  'Loxia curvirostra', 'Bombycilla garrulus', 'Rhipidura albiscapa', 'Pachycephala pectoralis', 'Trichoglossus moluccanus',
  'Cacatua galerita', 'Dromaius novaehollandiae', 'Struthio camelus', 'Vultur gryphus', 'Gyps fulvus', 'Buteo jamaicensis',
  'Circus aeruginosus', 'Otis tarda', 'Recurvirostra avosetta', 'Numenius arquata', 'Gallinago gallinago', 'Vanellus vanellus',
  'Limosa lapponica', 'Calidris alpina', 'Larus argentatus', 'Stercorarius skua', 'Diomedea exulans', 'Phalacrocorax carbo', 'Cygnus olor',
  'Branta canadensis', 'Anas platyrhynchos', 'Somateria mollissima', 'Mergus merganser', 'Gavia immer', 'Streptopelia decaocto',
  'Columba palumbus', 'Caprimulgus europaeus', 'Dendrocopos major', 'Colaptes auratus', 'Dacelo novaeguineae', 'Pitta moluccensis',
  'Menura novaehollandiae', 'Dicrurus macrocercus', 'Psilopogon haemacephalus'];

/**
 * The birds to choose a code's word from: one per word from your own lifers (newest first, one with a sticker
 * where there is one), then, if that's fewer than max, well-known birds at random to fill the wall.
 * @param {Array} lifers  buildDashboard_'s lifers ({i}), newest first
 * @param {function(number):boolean} hasSticker
 * @param {function():number} [random]
 * @return {Array<{word:string, i:number, mine:boolean}>}
 */
function shareWordChoices_(lifers, checklist, hasSticker, max, random) {
  const limit = max || 80, rnd = random || Math.random, byWord = new Map();
  const valid = w => /^[A-Z]{3,12}$/.test(w);
  (lifers || []).forEach(l => {
    const sp = checklist.species[l.i];
    if (!sp || sp.extinct) return;
    const w = shareWord_(sp.common);
    if (!valid(w)) return;
    const had = byWord.get(w);
    if (!had) byWord.set(w, { word: w, i: l.i, mine: true, order: byWord.size });
    else if (!hasSticker(had.i) && hasSticker(l.i)) had.i = l.i;          // a picture where there is one
  });
  const out = [...byWord.values()].sort((a, b) => (hasSticker(b.i) - hasSticker(a.i)) || a.order - b.order)
    .slice(0, limit).map(({ word, i }) => ({ word, i, mine: true }));
  const extra = SHARE_FALLBACK_.map(sci => checklist.bySci.get(sci.toLowerCase())).filter(i => i !== undefined);
  for (let k = extra.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [extra[k], extra[j]] = [extra[j], extra[k]]; }
  const used = new Set(out.map(c => c.word));
  for (const i of extra) {
    if (out.length >= limit) break;
    const w = shareWord_(checklist.species[i].common);
    if (valid(w) && !used.has(w)) { used.add(w); out.push({ word: w, i, mine: false }); }
  }
  return out;
}

// Rarity filters, by IUCN status: each level and every rarer one
const RARITY_LEVELS_ = { NT: /^(NT|VU|EN|CR)\b/, VU: /^(VU|EN|CR)\b/, EN: /^(EN|CR)\b/ };

/**
 * Birds filtered by where they were first seen and how rare they are.
 * @param {number[]} ids  checklist species
 * @param {{cc?:string, rarity?:string}} f  cc: a country code ('' for all); rarity: '', 'NT', 'VU' or 'EN' (that or rarer)
 * @param {function(number):string} ccOf  a species' first country
 */
function filterBirds_(ids, f, ccOf, checklist) {
  const level = f && RARITY_LEVELS_[f.rarity];
  return ids.filter(i => (!f || !f.cc || ccOf(i) === f.cc) && (!level || level.test(String(checklist.species[i].iucn || ''))) &&
    (!f || !f.region || checklist.species[i].regions.includes(f.region)));        // a region: birds that breed there
}

/**
 * Where two lists differ, region by region: for each of AviList's regions, how many birds that breed there only
 * they have seen, and how many only you have (by where the birds live, not where they were seen, so it's fair
 * to both: a friend's list says only where each bird was first seen). Most different first; regions with none left out.
 * @return {Array<{region:string, theirs:number, mine:number}>}
 */
function regionDiff_(onlyTheirs, onlyMine, checklist) {
  const count = (ids, r) => ids.filter(i => checklist.species[i].regions.includes(r)).length;
  return checklist.regions.filter(r => r !== 'Worldwide').map(region => ({ region, theirs: count(onlyTheirs, region), mine: count(onlyMine, region) }))
    .filter(x => x.theirs + x.mine).sort((a, b) => (b.theirs + b.mine) - (a.theirs + a.mine) || a.region.localeCompare(b.region));
}

/** The countries in a list of birds (by first country), most birds first: [{cc, n}]. */
function birdCountries_(ids, ccOf) {
  const n = new Map();
  ids.forEach(i => { const cc = ccOf(i); if (cc) n.set(cc, (n.get(cc) || 0) + 1); });
  return [...n].map(([cc, k]) => ({ cc, n: k })).sort((a, b) => b.n - a.n || (a.cc < b.cc ? -1 : 1));
}

// ---------- Milestones: your 500th lifer, your 100th family, a new country ----------

// Lifers: the first, every 100th, and the 10th, 50th, 150th, 250th and 750th along the way
const LIFER_STEPS_ = [1, 10, 50, 150, 250, 750].concat(Array.from({ length: 110 }, (_, k) => (k + 1) * 100)).sort((a, b) => a - b);
const FAMILY_STEPS_ = [1, 10, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250];
const ordinal_ = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/**
 * The milestones in a life list, newest first: round numbers of lifers and of families (when, and the
 * bird that brought it), and each new country (when it was first birded, and which number it was).
 * Each has a key, so the page can tell which are new since the last visit.
 * @param {Array} lifers  buildDashboard_'s lifers ({i, common, familyLatin, family, date})
 * @param {Object} countries  stats.countries: code -> {firstVisit}
 * @param {function(string):string} [countryName]  code -> name
 * @return {Array<{key, kind:'lifers'|'families'|'country', n:number, date:Date, i?:number, title:string, detail:string}>}
 */
function milestones_(lifers, countries, countryName) {
  const name = countryName || (c => c);
  const out = [];
  const dated = (lifers || []).filter(l => l.date).slice().sort((a, b) => a.date - b.date || a.i - b.i);
  const families = new Set();
  dated.forEach((l, k) => {
    const n = k + 1;
    if (LIFER_STEPS_.includes(n)) {
      out.push({ key: 'lifers:' + n, kind: 'lifers', n, date: l.date, i: l.i, title: n === 1 ? 'Your first lifer' : 'Your ' + ordinal_(n) + ' lifer', detail: l.common });
    }
    if (!families.has(l.familyLatin)) {
      families.add(l.familyLatin);
      if (FAMILY_STEPS_.includes(families.size)) {
        out.push({ key: 'families:' + families.size, kind: 'families', n: families.size, date: l.date, i: l.i,
          title: families.size === 1 ? 'Your first family' : 'Your ' + ordinal_(families.size) + ' family', detail: quizName_(l.family) === quizName_(l.common) ? l.family : l.family + ' (' + l.common + ')' });   // "Osprey", not "Osprey (Osprey)"
      }
    }
  });
  Object.entries(countries || {}).filter(([, c]) => c && c.firstVisit).sort((a, b) => a[1].firstVisit - b[1].firstVisit)
    .forEach(([code, c], k) => {
      out.push({ key: 'country:' + code, kind: 'country', n: k + 1, date: c.firstVisit,
        title: k ? 'A new country: your ' + ordinal_(k + 1) : 'Your first country', detail: name(code) });
    });
  return out.sort((a, b) => b.date - a.date || (a.kind < b.kind ? -1 : 1));
}

/**
 * The next lifer and family milestones, and how close you are: e.g. 51 to go to your 700th lifer,
 * with how far you've come since the one before (for a progress bar). Counted as milestones_ counts
 * (dated lifers). None past the last step.
 * @return {Array<{kind:'lifers'|'families', next:number, toGo:number, have:number, prev:number, title:string}>}
 */
function nextMilestones_(lifers) {
  const dated = (lifers || []).filter(l => l.date);
  const have = { lifers: dated.length, families: new Set(dated.map(l => l.familyLatin)).size };
  return [['lifers', LIFER_STEPS_, 'lifer'], ['families', FAMILY_STEPS_, 'family']].map(([kind, steps, word]) => {
    const n = have[kind], next = steps.find(x => x > n);
    if (!next) return null;
    const prev = steps.filter(x => x <= n).pop() || 0;
    return { kind, next, toGo: next - n, have: n, prev, title: next === 1 ? 'Your first ' + word : 'Your ' + ordinal_(next) + ' ' + word };
  }).filter(Boolean);
}

// ---------- "About the bird": its habits in words (trait data), and Wikipedia's summary ----------

/**
 * Two or three plain sentences about how a species lives, written by code from the trait data
 * (BIRDBASE and AVONET), never by AI: where it lives and whether it migrates, what it eats and
 * where it feeds, and how it nests. Only facts the data has; '' if it has none.
 * @param {Object} r  the species' traits (unpackTraits_)
 * @return {string}
 */
function habitsText_(r) {
  r = r || {};
  const HABITAT = { Forest: 'forests', Woodland: 'woodland', Shrub: 'shrubland', Grassland: 'grassland', Plains: 'open plains',
    Savanna: 'savanna', Wetland: 'wetlands', Coastal: 'coasts', Riparian: 'rivers and streams', Sea: 'the open sea', Rocky: 'rocky places',
    Desert: 'desert', Artificial: 'farmland, parks and towns', Bamboo: 'bamboo' };
  const DIET = { Invertebrate: 'invertebrates',   // insects, snails, worms… the data doesn't say which
    Fruit: 'fruit', Seed: 'seeds', Nectar: 'nectar', Fish: 'fish',
    Vertebrate: 'small animals', Carnivore: 'other animals', Omnivore: 'a mix of plant and animal food', Herbivore: 'plants',
    Plant: 'plants', Scavenger: 'carrion', Ovivore: 'eggs', Beeswax: 'beeswax' };
  const WHERE = { Ground: 'usually on the ground', Aquatic: 'usually in or on water', Perching: 'usually in trees and bushes', Aerial: 'usually in flight' };
  const NEST = { Cup: 'a cup nest', 'Half cup': 'a half-cup nest', Platform: 'a platform nest', Burrow: 'a burrow', 'Tree cavity': 'a tree hole',
    Scrape: 'a simple scrape', Sphere: 'a ball-shaped nest', Dome: 'a domed nest', Pendant: 'a hanging nest', Saucer: 'a shallow saucer nest',
    Mound: 'a mound', Crevice: 'a crevice' };
  const SITE = { Tree: 'in trees', Ground: 'on the ground', Shrub: 'in shrubs', Rock: 'on rock', Grass: 'in grass', Building: 'on buildings',
    Stump: 'in stumps', Bamboo: 'in bamboo', Pole: 'on poles', Water: 'on water', Cactus: 'in cacti', 'Other animal\'s nest': 'in other animals\' nests' };
  const out = [];
  // 1. Where it lives, and whether it moves
  const who = r.migration === 'Migratory' ? 'A migrant' : r.migration === 'Partial migrant' ? 'A partial migrant' : r.migration === 'Sedentary' ? 'A resident' : '';
  const habitat = HABITAT[r.habitat];
  if (who || habitat) {
    out.push((who || 'A bird') + (habitat ? ' of ' + habitat : '') + (r.islandOnly ? ' that breeds only on islands' : '') +
      (r.flightless ? ', and it cannot fly' : '') + '.');
  } else if (r.flightless) out.push('It cannot fly.');
  // 2. What it eats, and where it finds it
  const diet = DIET[r.diet];
  if (diet) out.push('It feeds mainly on ' + diet + (WHERE[r.lifestyle] ? ', ' + WHERE[r.lifestyle] : '') + '.');
  // 3. How it nests
  const nests = (r.nest || []).filter(n => n !== 'No nest' && n !== 'Other bird\'s nest' && NEST[n]);
  const site = SITE[(r.nestSite || [])[0]];
  const eggs = r.clutchMax ? 'up to ' + r.clutchMax + ' egg' + (r.clutchMax === 1 ? '' : 's') : '';
  // (For a brood parasite the egg count is a season's, not a clutch, so it's left out)
  if ((r.nest || []).includes('Other bird\'s nest')) out.push('It lays its eggs in other birds\' nests.');
  else if ((r.nest || []).includes('No nest')) out.push('It lays ' + (eggs || 'its eggs') + ' without building a nest' + (site ? ', ' + site : '') + '.');
  else if (nests.length || site) {
    // A nest it builds ("It builds a cup nest in trees"), or a place it uses ("It nests in a burrow")
    const built = nests.length && !['Burrow', 'Tree cavity', 'Scrape', 'Crevice'].includes(nests[0]);
    const said = nests[0] === 'Tree cavity' && site === 'in trees';     // "a tree hole" already says where
    out.push((nests.length ? (built ? 'It builds ' : 'It nests in ') + NEST[nests[0]] : 'It nests') + (site && !said ? ' ' + site : '') + (eggs ? ', laying ' + eggs : '') + '.');
  }
  else if (eggs) out.push('It lays ' + eggs + '.');
  return out.join(' ');
}

/**
 * Wikipedia's summary of a species, if it's really about this species. Wikipedia finds a bird by
 * its scientific name, but a recently split species may redirect to the species it was split from,
 * so the article's title must be this bird's name (or one of its other names); otherwise null.
 * The text is cut at a sentence end, to about 110 words.
 * @param {Object} sp  the checklist species ({common})
 * @param {Object} page  Wikipedia's page summary ({type, title, extract, content_urls})
 * @param {Array<string>} [otherNames]  other English names it goes by
 * @return {{text:string, title:string, url:string}|null}
 */
function wikiSummary_(sp, page, otherNames) {
  if (!page || page.type !== 'standard' || !page.extract) return null;
  // Compared letters only, so capitals, accents, grey/gray and marks like the Hawaiian ʻokina don't matter
  const letters = n => quizName_(n).replace(/[^a-z]/g, '');
  const same = n => letters(n) === letters(page.title);
  if (!same(sp.common) && !(otherNames || []).some(same)) return null;
  // Sentences end at . ! or ? followed by a space and a new sentence, not at a decimal point
  // ("10.5–12.5 cm (4.1–4.9 in)") or an initial
  const sentences = String(page.extract).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z"“‘(])/);
  let text = '';
  for (const s of sentences) {
    if (text && (text + ' ' + s).split(' ').length > 110) break;
    text += (text ? ' ' : '') + s;
  }
  const url = page.content_urls && page.content_urls.desktop && page.content_urls.desktop.page;
  return { text: text.trim(), title: String(page.title), url: /^https:\/\/en\.wikipedia\.org\//.test(url || '') ? url : 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(page.title).replace(/ /g, '_')) };
}

/**
 * A fact file's "How to recognise it" (REDESIGN.md, block 7): the Description or Identification section of the
 * bird's Wikipedia article (its plain text, sections marked "== Description =="), shortened by code to its first
 * sentences, in Wikipedia's own words. Sentences crowded with figures (sizes and weights, which the fact file
 * already shows) are left out. Null if the article has no such section, or too little in it.
 * @return {{text:string, heading:string}|null}
 */
function wikiRecognise_(extract, maxWords) {
  const lines = String(extract || '').split('\n'), max = maxWords || 90;
  const level2 = l => /^==\s*[^=].*[^=]\s*==\s*$/.test(l.trim());
  const name = l => l.trim().replace(/^=+\s*|\s*=+$/g, '');
  const at = lines.findIndex(l => level2(l) && /^(description|identification|appearance|plumage)\b/i.test(name(l)));
  if (at < 0) return null;
  const body = [];
  for (let k = at + 1; k < lines.length && !level2(lines[k]); k++) if (!/^\s*=/.test(lines[k])) body.push(lines[k]);   // (a subsection's heading left out, its text kept)
  const text = body.join(' ').replace(/(\d)\+([13])⁄([24])/g, (m, d, a, b) => d + ({ '1/2': '½', '1/4': '¼', '3/4': '¾' }[a + '/' + b] || ' ' + a + '/' + b))
    .replace(/\s+/g, ' ').trim();
  const figures = s => (s.match(/\d+(?:[.,]\d+)?/g) || []).length;
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z"“‘(])/).filter(s => figures(s) < 4);
  let out = '';
  for (const s of sentences) {
    if (out && (out + ' ' + s).split(' ').length > max) break;
    out += (out ? ' ' : '') + s;
  }
  return sentences.join(' ').split(' ').length >= 12 ? { text: out, heading: name(lines[at]) } : null;   // (too little in the whole section: nothing)
}

/**
 * The year story's Share menu on a computer: a few words about the year and a link to Life List, ready to post on
 * each social site. (A website can't hand a picture to these sites; the phone's own share menu can, so phones use
 * that.) Only the year's totals go in the words, and only once you choose a site.
 * @param {{year:number, species:number, lifers:number}} open  the story's first card
 * @return {{text:string, posts:Array<{name:string, url:string}>}}
 */
function storyPosts_(open, site) {
  const n = x => Number(x || 0).toLocaleString('en-GB');
  const text = 'My ' + open.year + ' in birds: ' + n(open.species) + ' species' +
    (open.lifers ? ', ' + n(open.lifers) + ' of them new to me' : '') + '. Made with Life List';
  const t = encodeURIComponent(text), u = encodeURIComponent(site), both = encodeURIComponent(text + ' ' + site);
  return { text, posts: [
    { name: 'WhatsApp', url: 'https://wa.me/?text=' + both },
    { name: 'Facebook', url: 'https://www.facebook.com/sharer/sharer.php?u=' + u },
    { name: 'X', url: 'https://x.com/intent/post?text=' + t + '&url=' + u },
    { name: 'Bluesky', url: 'https://bsky.app/intent/compose?text=' + both },
  ] };
}

// ---------- Range maps: where a species has been recorded, by season (GBIF) ----------

/**
 * Reads the points from one Mapbox Vector Tile (the format GBIF's map service sends):
 * a small protocol-buffer decoder, enough for point layers. Pure: bytes in, points out.
 * @param {Uint8Array} buf
 * @return {{extent:number, points: Array<{x:number, y:number, total:number}>}}  x, y from 0 to extent
 */
function readMvtPoints_(buf) {
  let pos = 0;
  const varint = end => {
    let v = 0, shift = 0, b;
    do { if (pos >= end) throw new Error('truncated tile'); b = buf[pos++]; v += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80);
    return v;
  };
  const skip = (type, end) => {
    if (type === 0) varint(end);
    else if (type === 1) pos += 8;
    else if (type === 2) { const len = varint(end); pos += len; }   // not pos += varint(): that adds to the old pos
    else if (type === 5) pos += 4;
    else throw new Error('unknown field type ' + type);
  };
  const packed = end => { const len = varint(end), stop = pos + len, out = []; while (pos < stop) out.push(varint(stop)); return out; };
  const zigzag = n => (n % 2 ? -(n + 1) / 2 : n / 2);
  const points = [];
  let extent = 4096;
  while (pos < buf.length) {
    const key = varint(buf.length);
    if (key >> 3 !== 3 || (key & 7) !== 2) { skip(key & 7, buf.length); continue; }   // only layers matter
    const layerLen = varint(buf.length), layerEnd = pos + layerLen;   // read the length first: it moves pos
    const keys = [], values = [], feats = [];
    while (pos < layerEnd) {
      const k = varint(layerEnd), field = k >> 3, type = k & 7;
      if (field === 2 && type === 2) {                      // a feature
        const fLen = varint(layerEnd), fEnd = pos + fLen;
        const f = { tags: [], geom: [] };
        while (pos < fEnd) {
          const fk = varint(fEnd);
          if (fk >> 3 === 2 && (fk & 7) === 2) f.tags = packed(fEnd);
          else if (fk >> 3 === 4 && (fk & 7) === 2) f.geom = packed(fEnd);
          else skip(fk & 7, fEnd);
        }
        feats.push(f);
      } else if (field === 3 && type === 2) {               // a key
        const len = varint(layerEnd);
        keys.push(new TextDecoder().decode(buf.subarray(pos, pos + len))); pos += len;
      } else if (field === 4 && type === 2) {               // a value: numbers only matter here
        const vLen = varint(layerEnd), vEnd = pos + vLen;
        let v = null, lastString = null;
        while (pos < vEnd) {
          const vk = varint(vEnd), vf = vk >> 3, vt = vk & 7;
          if (vt === 0 && (vf === 4 || vf === 5)) v = varint(vEnd);
          else if (vt === 0 && vf === 6) v = zigzag(varint(vEnd));
          else if (vt === 1 && vf === 3) { v = new DataView(buf.buffer, buf.byteOffset + pos, 8).getFloat64(0, true); pos += 8; }
          else if (vt === 5 && vf === 2) { v = new DataView(buf.buffer, buf.byteOffset + pos, 4).getFloat32(0, true); pos += 4; }
          else if (vt === 2 && vf === 1) { const len = varint(vEnd); lastString = new TextDecoder().decode(buf.subarray(pos, pos + len)); pos += len; }
          else skip(vt, vEnd);
        }
        values.push(v === null ? lastString : v);
      } else if (field === 5 && type === 0) extent = varint(layerEnd);
      else skip(type, layerEnd);
    }
    feats.forEach(f => {
      const props = {};
      for (let i = 0; i < f.tags.length; i += 2) props[keys[f.tags[i]]] = values[f.tags[i + 1]];
      const total = Number(props.total) || 1;
      // Points: MoveTo (command 1) with a count, then x, y pairs relative to the cursor
      let x = 0, y = 0, i = 0;
      while (i < f.geom.length) {
        const cmd = f.geom[i] & 7, count = f.geom[i] >> 3; i++;
        for (let c = 0; c < count; c++) {
          if (cmd === 7) continue;                          // ClosePath has no coordinates
          x += zigzag(f.geom[i++]); y += zigzag(f.geom[i++]);
          if (cmd === 1) points.push({ x, y, total, props });
        }
      }
    });
    pos = layerEnd;
  }
  return { extent, points };
}

/** A geohash (e.g. "f7x") as the box of latitude and longitude it covers. */
function geohashBox_(hash) {
  const B32 = '0123456789bcdefghjkmnpqrstuvwxyz';
  const lat = [-90, 90], lon = [-180, 180];
  let even = true;
  for (const ch of String(hash).toLowerCase()) {
    const n = B32.indexOf(ch);
    if (n < 0) return null;
    for (let bit = 4; bit >= 0; bit--) {
      const r = even ? lon : lat, mid = (r[0] + r[1]) / 2;
      if ((n >> bit) & 1) r[0] = mid; else r[1] = mid;
      even = !even;
    }
  }
  return { lat, lon };
}

/**
 * Sorts GBIF's grid cells by season, like a field guide's range map: recorded in
 * June–July only, December–January only, or both. (Not "breeding" and "winter":
 * June is summer in the north and winter in the south.) For birds with many
 * records, cells with only one or two are left out, so a few vagrants don't
 * look like part of the range.
 * A season also has to hold its own against the other in the same cell: at least
 * a tenth as many records (SEASON_SHARE_). A busy cell with 3,000 summer records and
 * 8 winter ones (late stragglers, mistaken identities, wrong dates) is a summer
 * cell, not a year-round one.
 * @param {Array} june  features from readMvtPoints_ for June–July (props.geohash, total)
 * @param {Array} december  the same for December–January
 * @return {Array<{hash, box, season: 'june'|'december'|'both', total}>}
 */
const SEASON_SHARE_ = 0.1;
function seasonCells_(june, december) {
  const add = (map, list, season) => (list || []).forEach(p => {
    const h = p.props && p.props.geohash;
    if (!h) return;
    const c = map.get(h) || { hash: h, june: 0, december: 0 };
    c[season] += p.total || 1;
    map.set(h, c);
  });
  const cells = new Map();
  add(cells, june, 'june');
  add(cells, december, 'december');
  const all = [...cells.values()];
  const records = all.reduce((n, c) => n + c.june + c.december, 0);
  const min = records > 5000 ? Math.max(3, Math.round(records * 1e-5)) : 1;   // one record in 100,000, for common birds
  return all.map(c => {
    const j = c.june >= min && c.june >= c.december * SEASON_SHARE_;
    const d = c.december >= min && c.december >= c.june * SEASON_SHARE_;
    if (!j && !d) return null;
    const box = geohashBox_(c.hash);
    return box && { hash: c.hash, box, season: j && d ? 'both' : j ? 'june' : 'december', total: c.june + c.december };
  }).filter(Boolean);
}

/** Latitude and longitude to Web Mercator, as a fraction of the world's width (0 to 1, north at 0). */
function mercator_(lat, lon) {
  const clamped = Math.max(-85, Math.min(85, lat)) * Math.PI / 180;
  return [(lon + 180) / 360, (1 - Math.log(Math.tan(clamped) + 1 / Math.cos(clamped)) / Math.PI) / 2];
}

/**
 * The range map as an SVG string: the land, the season cells and your own sightings,
 * framed around where the bird has been recorded.
 * @param {Array} cells  from seasonCells_
 * @param {Object} countries  Natural Earth GeoJSON (the main map's outlines)
 * @param {Array<[number, number]>} sightings  [lat, lng] where you recorded it
 */
function rangeMapSvg_(cells, countries, sightings, first) {
  const W = 1000;                                       // the world is 1000 units wide
  const P = (lat, lon) => mercator_(lat, lon).map(v => v * W);
  // Frame the map on the middle 95% of the grid cells, east to west and north to south, so a few
  // far-flung strays don't shrink the range to a dot; and on all your own sightings. (Cells, not
  // records: counting records would centre the map on wherever most birdwatchers live.)
  const pts = [];
  const centres = cells.map(c => ({ p: P((c.box.lat[0] + c.box.lat[1]) / 2, (c.box.lon[0] + c.box.lon[1]) / 2), w: 1, c }));
  const records = centres.reduce((n, x) => n + x.w, 0);
  const middle = axis => {
    const sorted = centres.slice().sort((a, b) => a.p[axis] - b.p[axis]);
    let run = 0;
    const lo = sorted.find(x => (run += x.w) >= records * 0.025);
    run = 0;
    const hi = sorted.slice().reverse().find(x => (run += x.w) >= records * 0.025);
    return lo && hi ? [lo.p[axis], hi.p[axis]] : null;
  };
  const mx = middle(0), my = middle(1);
  if (mx && my) {
    centres.filter(x => x.p[0] >= mx[0] && x.p[0] <= mx[1] && x.p[1] >= my[0] && x.p[1] <= my[1])
      .forEach(x => pts.push(P(x.c.box.lat[0], x.c.box.lon[0]), P(x.c.box.lat[1], x.c.box.lon[1])));
  }
  (sightings || []).forEach(([la, lo]) => pts.push(P(la, lo)));
  if (first) pts.push(P(first.lat, first.lng));
  if (!pts.length) return '';
  let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0]));
  let y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
  // Pad the frame, keep it at least a continent wide, and make it 3:2
  const pad = Math.max(x1 - x0, y1 - y0) * 0.12 + 8;
  x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const minW = 120;
  if (x1 - x0 < minW) { const m = (x0 + x1) / 2; x0 = m - minW / 2; x1 = m + minW / 2; }
  const ratio = 1.5;
  if ((x1 - x0) / (y1 - y0) < ratio) { const m = (x0 + x1) / 2, w = (y1 - y0) * ratio; x0 = m - w / 2; x1 = m + w / 2; }
  else { const m = (y0 + y1) / 2, h = (x1 - x0) / ratio; y0 = m - h / 2; y1 = m + h / 2; }
  if (x1 - x0 > W) { x0 = 0; x1 = W; }
  const r1 = n => Math.round(n * 10) / 10;
  // Land: only the countries that reach into the frame
  const ring = r => {
    const xy = r.map(([lo, la]) => P(la, lo));
    if (xy.every(p => p[0] < x0) || xy.every(p => p[0] > x1) || xy.every(p => p[1] < y0) || xy.every(p => p[1] > y1)) return '';
    return 'M' + xy.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L') + 'Z';
  };
  const land = ((countries && countries.features) || []).map(f => {
    const g = f.geometry || {};
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.map(poly => poly.map(ring).join('')).join('');
  }).filter(Boolean).join('');
  // Each cell is drawn at least 1/90 of the map wide, so a widely scattered bird still shows on a world map
  const minCell = (x1 - x0) / 90;
  const sizes = [];
  const cellRects = season => cells.filter(c => c.season === season).map(c => {
    const [ax, ay] = P(c.box.lat[1], c.box.lon[0]), [bx, by] = P(c.box.lat[0], c.box.lon[1]);
    const w = Math.max(bx - ax + 0.3, minCell), h = Math.max(by - ay + 0.3, minCell);
    sizes.push(Math.min(w, h));
    const cx = (ax + bx) / 2, cy = (ay + by) / 2;
    return '<rect x="' + r1(cx - w / 2) + '" y="' + r1(cy - h / 2) + '" width="' + r1(w) + '" height="' + r1(h) + '"/>';
  }).join('');
  const dotR = r1((x1 - x0) / 140);
  const groups = ['june', 'december', 'both'].map(season => '<g class="' + season + '" filter="url(#range-smooth)">' + cellRects(season) + '</g>').join('');
  // Smoothing ("gooey" filter): blur the squares, then turn the blurred edge back into a sharp one.
  // Neighbouring squares melt into one rounded shape, like a field guide's range map; lone squares
  // become round dots. The blur is about half a typical square, so shapes keep their size.
  sizes.sort((a, b) => a - b);
  const cell = sizes.length ? sizes[Math.floor(sizes.length / 2)] : minCell;
  const blur = r1(Math.max(0.3, cell * 0.45));
  return '<svg class="range-map" viewBox="' + [x0, y0, x1 - x0, y1 - y0].map(r1).join(' ') + '" role="img" aria-label="Range map">' +
    '<rect class="sea" x="' + r1(x0) + '" y="' + r1(y0) + '" width="' + r1(x1 - x0) + '" height="' + r1(y1 - y0) + '"/>' +
    '<path class="land" d="' + land + '"/>' +
    '<defs><filter id="range-smooth" filterUnits="userSpaceOnUse" x="' + r1(x0) + '" y="' + r1(y0) + '" width="' + r1(x1 - x0) + '" height="' + r1(y1 - y0) + '">' +
      '<feGaussianBlur stdDeviation="' + blur + '"/>' +
      '<feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 14 -6"/></filter></defs>' +
    '<g class="cells">' + groups + '</g>' +
    '<path class="borders" d="' + land + '"/>' +
    '<g class="mine">' + (sightings || []).map(([la, lo]) => { const [x, y] = P(la, lo); return '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + dotR + '"/>'; }).join('') + '</g>' +
    // Where you first saw it: a gold star, on top, saying when and where
    // (a star's points reach further than its body, so a little over a dot's radius looks the same size as a dot)
    (first ? (() => { const [x, y] = P(first.lat, first.lng), R = dotR * 1.45, r = R * 0.5;
      const star = Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, d = k % 2 ? r : R; return r1(x + d * Math.cos(a)) + ' ' + r1(y + d * Math.sin(a)); }).join('L');
      return '<path class="first" d="M' + star + 'Z"><title>' + String(first.label || 'Your first sighting').replace(/[<>&]/g, '') + '</title></path>'; })() : '') +
    '</svg>';
}

// ---------- The bird quiz: name your lifers from their stickers ----------

/** Shuffles a copy of a list, using the given random number function (0 to 1). */
function shuffled_(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Each person's recent quizzes added up: [{code, quiz: {score, birds}}], as Lyrebird keeps them -> [{code, games, right, asked}]. */
function quizTotals_(quizzes) {
  const by = new Map();
  (quizzes || []).forEach(q => {
    const asked = q.quiz && Array.isArray(q.quiz.birds) ? q.quiz.birds.length : 0;
    if (!asked) return;
    const r = by.get(q.code) || { code: q.code, games: 0, right: 0, asked: 0 };
    r.games++; r.right += Number(q.quiz.score) || 0; r.asked += asked;
    by.set(q.code, r);
  });
  return [...by.values()];
}

/**
 * The quiz leaderboard: the best share of birds named right first (more birds asked breaks a tie). It takes
 * QUIZ_RANK_FROM_ birds to be placed, so one lucky round doesn't top it; until then you're listed last, with how many to go.
 * @param {Array<{code, games, right, asked}>} totals
 * @return {Array<{code, games, right, asked, place:(number|null), toGo:number}>}
 */
const QUIZ_RANK_FROM_ = 30;
function quizTable_(totals) {
  const share = r => r.right / r.asked, list = (totals || []).filter(r => r.asked > 0);
  const ranked = placed_(list.filter(r => r.asked >= QUIZ_RANK_FROM_), (a, b) => share(b) - share(a) || b.asked - a.asked);
  return ranked.map(r => Object.assign({}, r, { toGo: 0 }))
    .concat(list.filter(r => r.asked < QUIZ_RANK_FROM_).sort((a, b) => b.asked - a.asked).map(r => Object.assign({}, r, { place: null, toGo: QUIZ_RANK_FROM_ - r.asked })));
}

/** A list in order, each with its place; equals share one (1, 2, 2, 4). */
function placed_(list, order) {
  const sorted = list.slice().sort(order);
  let place = 0;
  return sorted.map((r, k) => { if (!k || order(sorted[k - 1], r) !== 0) place = k + 1; return Object.assign({}, r, { place }); });
}

/**
 * A daily game's all-time board, from Lyrebird's totals ({code, games, total, seconds, low, high, wins}): the most days
 * won first, then the better average (fewest hints or tries; most points). Pecking Order: the longest streak ever.
 */
function allTimeTable_(game, totals) {
  const each = r => (r.games ? r.total / r.games : 0), lowBest = game === 'flyway' || game === 'notes';
  if (game === 'sizes') return placed_((totals || []).filter(r => r.high > 0), (a, b) => b.high - a.high);
  return placed_((totals || []).filter(r => r.games > 0), (a, b) => b.wins - a.wins || (lowBest ? each(a) - each(b) : each(b) - each(a)));
}

/** Time spent, in words: 45 s is "1 min", 3,900 s is "1 h 5 min", 100 hours and more in hours only. */
function spentText_(seconds) {
  const m = Math.max(1, Math.round((seconds || 0) / 60)), h = Math.floor(m / 60);
  return !h ? m + ' min' : h >= 100 ? h + ' h' : h + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '');
}

/** The birds a quiz can ask about: your lifers that have a sticker, as checklist species. */
function quizPool_(lifers, checklist, stickers) {
  return (lifers || []).map(l => checklist.species[l.i]).filter(sp => sp && stickerFor_(sp, stickers));
}

/**
 * The four names for a multiple-choice question: the answer and three others from your
 * own lifers. "hard" picks birds that look alike first: the same family, then the same
 * order, then the same body shape; "easy" picks any. Names are never repeated.
 * @param {Object} answer  a checklist species
 * @param {Array} pool  from quizPool_
 * @param {'easy'|'hard'} level
 * @param {Function} rnd  random number function
 * @param {Function} [shapeOf]  species -> body shape (bird-icons.js), for "hard"
 */
function quizOptions_(answer, pool, level, rnd, shapeOf) {
  const others = shuffled_(pool.filter(sp => sp.common !== answer.common), rnd);
  const tiers = level === 'hard'
    ? [sp => sp.family === answer.family, sp => sp.order === answer.order,
       sp => !!shapeOf && shapeOf(sp) === shapeOf(answer), () => true]
    : [() => true];
  const picked = [];
  tiers.forEach(fits => others.forEach(sp => {
    if (picked.length < 3 && fits(sp) && !picked.some(p => p.common === sp.common)) picked.push(sp);
  }));
  return shuffled_([answer].concat(picked), rnd);
}

/**
 * Explore's map pins: the new birds grouped by where each was last reported, one pin per place
 * (an eBird hotspot, or a birder's own place), busiest first. A bird with no position (eBird gave
 * none) gets no pin. Each pin: { key, lat, lng, loc, hotspot, personal?, birds: [{ i, sci, common, date }] }.
 */
function explorePins_(families) {
  const pins = new Map();
  (families || []).forEach(f => f.birds.forEach(b => {
    if (b.lat === undefined || b.lng === undefined) return;
    const key = b.hotspot || b.lat + ',' + b.lng;
    const pin = pins.get(key) || Object.assign({ key, lat: b.lat, lng: b.lng, loc: b.loc, hotspot: b.hotspot || '', birds: [] }, b.personal ? { personal: true } : {});
    pin.birds.push({ i: b.i, sci: b.sci, common: b.common, date: b.date });
    pins.set(key, pin);
  }));
  return [...pins.values()].sort((a, b) => b.birds.length - a.birds.length || a.loc.localeCompare(b.loc));
}

/**
 * Explore's list grouped by place (REDESIGN.md, block 3): each place with the birds last reported there, busiest
 * place first, as on the map (explorePins_). Each bird is the list's own (everything the list shows about it), in
 * family order. Birds eBird gave no position for come last, under no place: { loc: '', birds }.
 */
function explorePlaces_(families) {
  const all = (families || []).flatMap(f => f.birds), bySci = new Map(all.map(b => [b.sci, b]));
  const places = explorePins_(families).map(p => ({ key: p.key, loc: p.loc, hotspot: p.hotspot, birds: p.birds.map(b => bySci.get(b.sci)) }));
  const nowhere = all.filter(b => b.lat === undefined || b.lng === undefined);
  return nowhere.length ? places.concat([{ key: '', loc: '', hotspot: '', birds: nowhere }]) : places;
}

/**
 * Explore's areas, for checking a sighting is really inside the place asked about. eBird sometimes
 * files a sighting under a neighbouring area (its "Edinburgh" includes Linlithgow and Torness), so
 * each pin's position is checked against the outline the map draws.
 * An area: a GeoJSON MultiPolygon's coordinates ([polygon[ring[[lng, lat], …], hole…], …]),
 * with its bounding box worked out once so most checks are quick.
 */
function areaOf_(polys) {
  const a = { polys: polys || [], minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  a.polys.forEach(p => (p[0] || []).forEach(([x, y]) => {
    if (x < a.minX) a.minX = x; if (x > a.maxX) a.maxX = x;
    if (y < a.minY) a.minY = y; if (y > a.maxY) a.maxY = y;
  }));
  return a;
}

/** Is the point inside the ring? (A ray to the right crosses its edges an odd number of times.) */
function inRing_(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Is the point inside the area (inside an outline, and not in one of its holes)? */
function inArea_(a, lat, lng) {
  if (!a || lng < a.minX || lng > a.maxX || lat < a.minY || lat > a.maxY) return false;
  return a.polys.some(p => inRing_(p[0], lng, lat) && !p.slice(1).some(h => inRing_(h, lng, lat)));
}

/**
 * Find birds filtered to a smaller area eBird has no list for (a London borough): the birds whose last sighting is
 * inside it, as a set of scientific names. A bird with no position isn't in any.
 */
function exploreInArea_(families, area) {
  const inside = new Set();
  (families || []).forEach(f => f.birds.forEach(b => { if (b.lat !== undefined && b.lng !== undefined && inArea_(area, b.lat, b.lng)) inside.add(b.sci); }));
  return inside;
}

/** Roughly how far the point is from the area's edge, in km (Infinity if clearly further than max). */
function kmFromArea_(a, lat, lng, max) {
  const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57;        // km per degree here
  const pad = max / ky + 0.01, padX = max / Math.max(kx, 1) + 0.01;
  if (!a || !a.polys.length) return Infinity;
  if (lng < a.minX - padX || lng > a.maxX + padX || lat < a.minY - pad || lat > a.maxY + pad) return Infinity;
  let best = Infinity;
  a.polys.forEach(p => p.forEach(ring => {
    for (let i = 1; i < ring.length; i++) {
      const ax = (ring[i - 1][0] - lng) * kx, ay = (ring[i - 1][1] - lat) * ky;
      const bx = (ring[i][0] - lng) * kx, by = (ring[i][1] - lat) * ky;
      const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }));
  return best;
}

/**
 * Does a sighting belong to the area? eBird's outlines and the map's never match exactly, so:
 *  - inside the outline, or within marginKm of its edge (a reserve on the border): yes;
 *  - inside a neighbouring area (one eBird lists separately): no;
 *  - otherwise it's off the coast (a pelagic trip, an island, or where the simplified coastline
 *    leaves a hotspot in the sea): yes if this area is the nearest land, and within seaKm.
 */
function placeInArea_(lat, lng, area, neighbours, marginKm, seaKm) {
  if (inArea_(area, lat, lng)) return true;
  const d = kmFromArea_(area, lat, lng, Infinity);
  if (d <= marginKm) return true;
  const others = (neighbours || []).filter(n => n !== area);
  if (others.some(n => inArea_(n, lat, lng))) return false;
  return d <= (seaKm === undefined ? Infinity : seaKm) && !others.some(n => kmFromArea_(n, lat, lng, d) < d);
}

/**
 * Explore's search box: the places, hotspots and birds whose name matches what's typed, best first.
 * A name that starts with it beats one with a word starting with it, which beats one merely
 * containing it; then the ones marked home (places in a country where you've birded, birds on your
 * list); then hotspots on the map, countries, states, counties and birds, in that order; then shorter
 * names. Capitals, accents and punctuation don't matter. searchGroups_ uses it for each group.
 * Each item: { name, kind: 'pin' | 'country' | 'state' | 'county' | 'bird', home?, … }.
 */
function placeSearch_(items, typed, max) {
  const tidy = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const q = tidy(typed), KINDS = ['pin', 'hotspot', 'country', 'state', 'county', 'bird'];
  if (q.length < 2) return [];
  const scored = [];
  (items || []).forEach(it => {
    const n = tidy(it.name);
    const rank = n.startsWith(q) ? 0 : (' ' + n).includes(' ' + q) ? 1 : n.includes(q) ? 2 : -1;
    if (rank >= 0) scored.push({ it, rank, kind: KINDS.indexOf(it.kind), len: n.length });
  });
  scored.sort((a, b) => a.rank - b.rank || (b.it.home ? 1 : 0) - (a.it.home ? 1 : 0) || a.kind - b.kind || (b.it.weight || 0) - (a.it.weight || 0) || a.len - b.len || String(a.it.name).localeCompare(String(b.it.name)));
  return scored.slice(0, max || 8).map(x => x.it);
}

/**
 * Explore's search results in groups, never mixed: places pinned on the map, places (countries, then
 * states, then counties), eBird hotspots (the most-birded first among equally good matches:
 * item.weight), and birds, each ranked by placeSearch_ and cut to perGroup. The groups come in the order
 * of their best match ("suff" shows places first, "bittern" birds first), in that order when equal.
 * @return {Array<{group:'pins'|'hotspots'|'places'|'birds', label:string, items:Array}>}
 */
function searchGroups_(items, typed, perGroup) {
  const GROUPS = [['pins', 'Pinned on the map', k => k === 'pin'], ['places', 'Places', k => k === 'country' || k === 'state' || k === 'county'],
    ['hotspots', 'eBird hotspots', k => k === 'hotspot'],
    ['birds', 'Birds', k => k === 'bird']];
  const tidy = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const q = tidy(typed);
  const rankOf = it => { const n = tidy(it.name); return n.startsWith(q) ? 0 : (' ' + n).includes(' ' + q) ? 1 : 2; };
  return GROUPS.map(([group, label, fits], order) => {
    const found = placeSearch_((items || []).filter(it => fits(it.kind)), typed, perGroup || 5);
    return { group, label, items: found, best: found.length ? rankOf(found[0]) : 9, order };
  }).filter(g => g.items.length)
    .sort((a, b) => a.best - b.best || a.order - b.order)
    .map(({ group, label, items: found }) => ({ group, label, items: found }));
}

/** A name made comparable: no capitals, accents, hyphens or apostrophes, and "grey" as "gray". */
function quizName_(s) {
  return normCommon_(s).replace(/\bgrey/g, 'gray');
}

/** The bird a typed answer names (English or scientific name, either spelling of grey), or null: to show it beside the right one. */
function quizNamed_(typed, checklist) {
  const k = normCommon_(typed), sci = String(typed || '').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const key of [k, k.replace(/\bgray/g, 'grey'), k.replace(/\bgrey/g, 'gray')]) if (checklist.byCommon.has(key)) return checklist.byCommon.get(key);
  if (checklist.bySci.has(sci)) return checklist.bySci.get(sci);
  // A short name ("Blackcap" for Eurasian Blackcap): if exactly one living bird's name ends with it
  if (k.length < 3) return null;
  const ends = checklist.species.filter(sp => !sp.extinct && (' ' + quizName_(sp.common)).endsWith(' ' + quizName_(typed)));
  return ends.length === 1 ? ends[0].i : null;
}

/** How many single-letter changes turn one word into another (Levenshtein distance). */
function editDistance_(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length];
}

/**
 * Checks a typed answer. Correct if it matches the AviList name, one of its other names
 * (e.g. American spellings) or the scientific name; a small spelling slip is forgiven
 * (one letter in eight); and the name without its first word ("Bullfinch" for "Eurasian
 * Bullfinch") counts, unless that's another species' name.
 * @param {string} typed
 * @param {Object} sp  the checklist species asked about
 * @param {Object} checklist  for the names of every species (byCommon)
 * @return {{correct: boolean, note: string}}  note: what was forgiven, if anything
 */
function quizCheck_(typed, sp, checklist, otherNames) {
  const t = quizName_(typed);
  if (!t) return { correct: false, note: '' };
  // otherNames: the bird's name in the language chosen on the page (e.g. "Bouvreuil pivoine"), which counts too
  const names = [sp.common].concat(String(sp.alt || '').split(';'), otherNames || []).map(s => String(s).trim()).filter(Boolean);
  const sci = String(sp.sci).toLowerCase();
  if (names.some(n => quizName_(n) === t) || String(typed).trim().toLowerCase().replace(/\s+/g, ' ') === sci) return { correct: true, note: '' };
  for (const n of names) {
    const want = quizName_(n);
    if (editDistance_(t, want) <= Math.max(1, Math.floor(want.length / 8))) return { correct: true, note: 'spelled ' + n };
  }
  // The name without its first word, if no other bird is called that
  const short = quizName_(sp.common).split(' ').slice(1).join(' ');
  const other = checklist && checklist.byCommon && checklist.byCommon.get(normCommon_(short));
  if (short.length >= 4 && (other === undefined || other === sp.i) && (t === short || editDistance_(t, short) <= Math.floor(short.length / 8))) {
    return { correct: true, note: 'in full, ' + sp.common };
  }
  return { correct: false, note: '' };
}

// ---------- Size comparison: an estimate of the bird's length ----------
// None of the datasets give a bird's length (beak tip to tail tip, as field guides quote it), so
// it's estimated: beak + tail + a body length from weight (body length grows with the cube root
// of weight). Long-necked shapes get more. Calibrated on 28 birds of known length: median error
// 6%, worst 22% (Mute Swan, too short). Shown as an estimate, never as a measurement.
const LENGTH_K_ = 30.75;                                       // mm of body per cube-root gram
const NECK_ = { heron: 1.75, crane: 1.6, flamingo: 2.1, cormorant: 1.5, diver: 1.3, duck: 1.3 };

/**
 * @param {Object} t  the species' traits (mass in g, beak and tail in mm)
 * @param {string} shape  its body shape (birdShape_ in bird-icons.js)
 * @return {number|null}  estimated length in mm, or null without a weight
 */
function estimateLength_(t, shape) {
  if (!t || !(t.mass > 0)) return null;
  return Math.round((t.beak || 0) + (t.tail || 0) + LENGTH_K_ * (NECK_[shape] || 1) * Math.cbrt(t.mass));
}

// How tall a bird stands beside its length (beak tip to tail tip, legs not counted), as a multiple: most stand no taller
// than they are long; long-legged, long-necked ones a little taller, the big flightless ones much taller. Without this a
// flamingo, whose picture is tall and narrow, was drawn with its narrow width as its length: about three metres tall.
const STANDING_ = { Struthionidae: 1.5, Rheidae: 1.35, Casuariidae: 1.25, Gruidae: 1.1, Phoenicopteridae: 1.05, Ciconiidae: 1.05, Balaenicipitidae: 1.05, Sagittariidae: 1.1 };

/**
 * How wide to draw a bird's picture, in mm, so the bird itself is to scale: its width in the picture as its length (a
 * bird seen side on), unless that would stand it taller than such a bird stands (STANDING_); then its height sets it.
 * @param {number} len     the bird's length in mm (estimateLength_)
 * @param {{l,t,r,b,aspect}} box  where the bird is in its picture, as fractions, and the picture's height ÷ width
 * @param {string} family  its family (Latin)
 */
function pictureWidth_(len, box, family) {
  const bw = Math.max(0.2, box.r - box.l), bh = Math.max(0.05, box.b - box.t) * (box.aspect || 1);
  return Math.min(len / bw, (STANDING_[family] || 1) * len / bh);
}

/** A nest site as words for the fact file: "Tree" -> "In trees" (or "in trees" after the first). */
function nestSiteWords_(site, later) {
  const w = { Tree: 'In trees', Ground: 'On the ground', Shrub: 'In shrubs', Rock: 'On rock', Grass: 'In grass',
    Building: 'On buildings', Stump: 'In stumps', 'Other animal\'s nest': 'In other animals\' nests', Bamboo: 'In bamboo',
    Pole: 'On poles', Water: 'On water', Cactus: 'In cacti' }[site] || site;
  return later ? w.charAt(0).toLowerCase() + w.slice(1) : w;
}

// ---------- Bird sounds (xeno-canto, via tools/fetch-sounds.js) ----------

/**
 * One recording, ready to show: a label ("Song · 0:19 · Australia") and its credit, which the
 * licence requires: the XC number, the recordist and the Creative Commons licence.
 * @param {Object} r  {id, type, length, rec, cnt, lic, file} from docs/data/sounds.json
 */
function soundInfo_(r) {
  const type = /song/i.test(r.type) ? 'Song' : /call/i.test(r.type) ? 'Call' : 'Sound';
  const m = String(r.lic || '').match(/licenses\/([a-z-]+)\/([\d.]+)/i);
  const licence = m ? 'CC ' + m[1].toUpperCase() + ' ' + m[2] : 'see xeno-canto';
  return {
    id: String(r.id), type, file: String(r.file),
    label: [type, r.length, r.cnt].filter(Boolean).join(' · '),
    credit: 'XC' + r.id + ' by ' + (r.rec || 'unknown') + ', ' + licence,
    page: 'https://xeno-canto.org/' + encodeURIComponent(r.id), licenceUrl: String(r.lic || ''),
  };
}

// ---------- A quiz saved exactly, so a friend can play the same one ----------

/**
 * A quiz as it was played, to share: its settings, its birds in order, the names offered for each, the
 * xeno-canto recording of each (by ear), and the score. Birds are eBird codes (or scientific names).
 * @param {{by, mode, level, about, birds:Array, options:?Array<Array>, recordings:?Array, score:number}} q
 */
function quizRecord_(q, checklist) {
  const key = sp => checklist.species[sp.i].code || checklist.species[sp.i].sci;
  return { by: q.by, mode: q.mode, level: q.level, about: String(q.about || '').slice(0, 60), birds: q.birds.map(key), score: q.score,
    ...(q.mode === 'choice' ? { options: q.options.map(o => o.map(key)) } : {}),
    // By ear, or mixed (today's quiz: some by picture, some by ear): a recording for each, '' for a picture question
    ...(q.by === 'sound' || q.by === 'mixed' ? { sounds: q.recordings.map(r => (r ? String(r.id) : '')) } : {}) };
}

/**
 * A friend's quiz, ready to play exactly as they did: the same birds, names offered and recordings.
 * @param {Object} sounds  sounds.json: scientific name -> recordings (each with its xeno-canto id)
 * @return {{problem:string, birds?:Array, options?:?Array<Array>, recordings?:?Array}}
 */
function quizFromRecord_(rec, checklist, sounds) {
  const sp = k => { const i = speciesFromKeys_([k], checklist).found[0]; return i === undefined ? null : checklist.species[i]; };
  const birds = (rec.birds || []).map(sp);
  if (birds.length < 4 || birds.some(b => !b)) return { problem: 'Some of the birds in this quiz aren\'t on AviList by those names.' };
  let options = null, recordings = null;
  if (rec.mode === 'choice') {
    options = (rec.options || []).map(o => o.map(sp).filter(Boolean));
    if (options.length !== birds.length || options.some((o, n) => !o.some(x => x.i === birds[n].i))) return { problem: 'This quiz\'s answers don\'t fit its birds.' };
  }
  if (rec.by === 'sound' || rec.by === 'mixed') {
    const want = n => String((rec.sounds || [])[n] || '');
    recordings = birds.map((b, n) => {
      if (rec.by === 'mixed' && !want(n)) return null;                  // a picture question
      const rs = (sounds && sounds[b.sci]) || [];
      return rs.find(r => String(r.id) === want(n)) || rs[0] || null;
    });
    if (recordings.some((r, n) => !r && (rec.by === 'sound' || want(n)))) return { problem: 'A recording in this quiz isn\'t available any more.' };
  }
  return { problem: '', birds, options, recordings };
}

/** How a quiz was asked, in words: "owls · by ear · four names" ("their own birds" if it wasn't about anything). */
function quizTitle_(rec) {
  return [rec.about ? rec.about : 'own lifers', rec.by === 'sound' ? 'by ear' : rec.by === 'mixed' ? 'by picture and by ear' : 'by picture',
    rec.mode === 'typed' ? 'names typed' : rec.level === 'hard' ? 'lookalike names' : 'four names'].join(' · ');
}

/** Someone's best quiz: the highest share of birds named, the latest if tied. @return {?Object} the record */
function bestQuiz_(records) {
  return (records || []).filter(r => r && r.quiz && r.quiz.birds && r.quiz.birds.length).reduce((b, r) => {
    const s = r.quiz.score / r.quiz.birds.length, bs = b ? b.quiz.score / b.quiz.birds.length : -1;
    return s > bs || (s === bs && r.at > b.at) ? r : b;
  }, null);
}

/**
 * A "Quiz me on…" request, answered as an Ask your list query, made into the quiz's list of birds:
 * it must be about species, and it's limited to ones you've seen (added if the AI left it out).
 * How many: a group ("owls", "birds I saw in Thailand") takes every match (the 200-row cap is
 * for answer tables; this list stays in the browser). A ranking ("my heaviest birds", "my
 * rarest") keeps its top: the number asked for, or QUIZ_TOP_ when that's under a round's worth.
 * (Taking every match there quizzed a random mix of all your lifers, mostly small birds.)
 * Returns {problem} if it can't be used.
 * @param {Object} q  a checked query (checkQuery_ / queryFromLyrebird_)
 */
const QUIZ_TOP_ = 20;
function quizScopeQuery_(q) {
  if (!q || q.table !== 'species') return { problem: 'That isn\'t a group of birds. Try something like "birds I saw in Thailand" or "owls".' };
  const filters = q.filters.filter(f => f.field !== 'seen').concat([{ field: 'seen', op: 'eq', value: true }]);
  const ranked = !!q.sortField && !/^(firstSeen|common|scientific|family|order)$/.test(q.sortField);   // ordered by a measure, not just listed in some order
  const limit = !ranked ? Infinity : q.limit >= 10 ? q.limit : QUIZ_TOP_;
  return { problem: '', query: Object.assign({}, q, { filters, limit, columns: [] }) };
}

// ---------- Explore: birds reported near you lately that aren't on your list ----------

/**
 * eBird's recent sightings for a place (via Lyrebird), as the species you haven't seen,
 * grouped by family in checklist order. eBird's species codes are matched through AviList's
 * own eBird codes; a code AviList doesn't have (rare: a taxonomy difference) is counted, not shown.
 * @param {Object} reply  {ok, species: [{code, date, loc}]} from Lyrebird's "recent" action
 * @param {Object} checklist  loadChecklist_ result
 * @param {Set<number>} seen  checklist indexes of your lifers
 * @param {{all?:boolean}} [opts]  all: list the birds you've seen too, marked seen: true (for rarities,
 *   where a rare visitor is worth knowing about even if it's already on your list)
 * @return {{total:number, newCount:number, unmatched:number, families:Array<{family, familyLatin, birds:Array}>}}
 */
function exploreList_(reply, checklist, seen, opts) {
  const all = !!(opts && opts.all);
  const byCode = new Map();
  checklist.species.forEach(sp => { if (sp.code) byCode.set(sp.code, sp); });
  const families = new Map();
  let total = 0, unmatched = 0, newCount = 0;
  ((reply && reply.species) || []).forEach(o => {
    const sp = byCode.get(o && o.code);
    if (!sp) { unmatched++; return; }
    total++;
    const had = seen.has(sp.i);
    if (had && !all) return;
    if (!had) newCount++;
    const f = families.get(sp.family) || { family: sp.familyEn || sp.family, familyLatin: sp.family, first: sp.i, birds: [] };
    const bird = { i: sp.i, sci: sp.sci, common: sp.common, date: String(o.date || ''), loc: String(o.loc || '') };
    if (had) bird.seen = true;
    if (isFinite(o.lat) && isFinite(o.lng) && o.lat !== null && o.lng !== null) {          // a public place: it gets a pin
      bird.lat = Number(o.lat); bird.lng = Number(o.lng);
      if (/^L\d+$/.test(String(o.hotspot || ''))) bird.hotspot = String(o.hotspot);
      if (o.personal) bird.personal = true;
    }
    f.birds.push(bird);
    families.set(sp.family, f);
  });
  const list = [...families.values()].sort((a, b) => a.first - b.first);   // checklist (taxonomic) order
  list.forEach(f => { f.birds.sort((a, b) => a.i - b.i); delete f.first; });
  return { total, newCount, unmatched, families: list };
}

// ---------- The poster's birds: a layout where every name fits (drawn by docs/js/app/30-share-card.js) ----------
// A trip of 40 birds and a year of 640 can't share one layout: shrinking the stickers until 640 fit left their
// names a few pixels wide, overlapping and cut short with "…", and past a point the birds ran off the page. So
// three layouts are tried, the largest first, and the first where every name fits whole at a size that can be read
// on paper is used: big stickers with their names beneath (a day out); small stickers with the name beside them, in
// columns (a trip); then the names alone, in columns, like a printed checklist (a year). If even that won't fit at
// the smallest readable size, as many as fit are listed with "…and N more", and the page says which paper fits all.
// Names are given as word widths measured at 100 px (and a space's), so this needs no canvas and can be tested.

/** How many lines greedy word-wrapping takes (as the card's wrapText does): words and width at the same scale. */
function wrapCount_(words, space, width) {
  let lines = 1, line = 0;
  words.forEach(w => {
    const next = line ? line + space + w : w;
    if (next > width && line) { lines++; line = w; } else line = next;
  });
  return lines;
}

/** The narrowest width (at 100 px) a name fits in two lines or fewer: the best place to break it, or not at all. */
function twoLineWidth_(name) {
  const w = name.words, sp = name.space, full = w.reduce((a, b) => a + b, 0) + sp * Math.max(0, w.length - 1);
  let best = full, left = 0;
  for (let k = 1; k < w.length; k++) {
    left += w[k - 1] + (k > 1 ? sp : 0);
    best = Math.min(best, Math.max(left, full - left - sp));
  }
  return best;
}

const POSTER_SLACK_ = 0.96;   // words measured apart can come out a hair narrower than the same words drawn together

/**
 * Where a poster's birds go.
 * @param {Object} o
 *   groups: [{ label: {words, space} | null, items: [{ words, space }] }]: each family (or one group, unlabelled) and its
 *     birds' names, in order; widths measured at 100 px (labels in the bold heading font)
 *   W, H: the space, in card units; inset: { w, h } kept clear at its top right (the map), or null
 *   names: false for stickers alone; minFont: the smallest text allowed, in card units (about 6.5 pt on the paper)
 *   sci: scientific names too (each item's sci: its width at 100 px, in italics): beneath the name under a big
 *     sticker, after it on a line in columns
 * @return {{ mode: 'grid'|'rows'|'list', fits: boolean, size: number, font: number, height: number, more: number,
 *   heads: Array<{gi, x, y, w, f, lines, base: number[], rule: number}>,
 *   items: Array<{gi, k, sticker: {cx, cy, s}|null, dot: {cx, cy, r}|null, text: {x, y, w, f, lh, lines, align}|null}>,
 *   moreAt: {x, y, f}|null }}
 */
function posterLayout_(o) {
  const W = o.W, H = o.H, inset = o.inset && o.inset.h > 0 ? o.inset : { w: 0, h: 0 }, minF = o.minFont, names = o.names !== false;
  const groups = o.groups.filter(g => g.items.length);
  // Family headings: 13 units over big stickers; in columns, a little bigger than the names (a 13-unit heading over
  // 7-unit names took the room of three or four birds, a hundred times over in a year's list)
  const HEAD = Math.max(13, minF), headH = (lines, hf) => lines * hf * 1.2 + hf * 0.7;
  const headLines = (label, w, hf) => (label ? wrapCount_(label.words, label.space, w * 100 / hf * POSTER_SLACK_) : 0);
  const all = [].concat(...groups.map(g => g.items));
  const sci = names && !!o.sci, one = n => n.words.reduce((a, b) => a + b, 0) + n.space * Math.max(0, n.words.length - 1);
  const widest2 = names ? Math.max(0, ...all.map(n => Math.max(twoLineWidth_(n), sci ? n.sci || 0 : 0))) : 0;
  const widest1 = names ? Math.max(0, ...all.map(n => one(n) + (sci ? 2 * n.space + (n.sci || 0) : 0))) : 0;
  const sciH = f => (sci ? f * 1.2 : 0);
  const ones = names ? all.map(one).sort((a, b) => a - b) : [0], typical1 = ones[Math.floor((ones.length - 1) * 0.9)];   // 9 in 10 names fit on a line           // the line a scientific name takes under a big sticker
  const head = (gi, x, y, w, lines, hf) => ({ gi, x, y, w, f: hf, lines,
    base: Array.from({ length: lines }, (_, l) => y + hf + l * hf * 1.2), rule: y + lines * hf * 1.2 + hf * 0.42 });

  // Big stickers with their names beneath: each family a block of whole rows, small ones side by side
  // (noHeads: every bird in one flow, no family headings: the last resort for stickers alone)
  // (nm: names beneath; false for stickers alone, or numbered for the key)
  function grid(s, noHeads, nm = names) {
    const num = nm === 'num', f = num ? Math.max(minF, Math.min(18, s * 0.22)) : nm ? Math.max(minF, Math.min(17, s * 0.16)) : 0, gap = Math.max(6, s * 0.12);
    const textW = num ? 0 : nm ? widest2 * f / 100 / POSTER_SLACK_ + 2 : 0;
    const cell = Math.max(s, textW) + gap, rowH = s + (num ? f * 1.3 + 6 : nm ? f * 2.4 + 8 + sciH(f) : gap);
    const blockGap = Math.max(14, cell * 0.3), lineGap = Math.max(6, s * 0.1);
    const widthAt = yy => (yy < inset.h ? W - inset.w - 24 : W);
    const heads = [], items = [];
    let x = 0, lineY = 0, lineH = 0;
    const blocks = noHeads ? [{ label: null, items: [].concat(...groups.map((g, gi) => g.items.map((_, k) => [gi, k]))) }]
      : groups.map((g, gi) => ({ label: g.label, items: g.items.map((_, k) => [gi, k]) }));
    blocks.forEach((g, bi) => {
      const k = g.items.length, labelW = g.label ? (g.label.words.reduce((a, b) => a + b, 0) + g.label.space * (g.label.words.length - 1)) * HEAD / 100 : 0;
      const shape = lineW => { const perRow = Math.max(1, Math.floor((lineW + gap) / cell));
        return { perRow, rows: Math.ceil(k / perRow), w: Math.min(lineW, Math.max(Math.min(k, perRow) * cell - gap, labelW)) }; };
      let lineW = widthAt(lineY), sh = shape(lineW);
      if (x > 0 && x + sh.w > lineW) { lineY += lineH + lineGap; x = 0; lineH = 0; lineW = widthAt(lineY); sh = shape(lineW); }
      const lines = headLines(g.label, sh.w, HEAD), top = g.label ? headH(lines, HEAD) : 0;
      if (g.label) heads.push(head(g.items[0][0], x, lineY, sh.w, lines, HEAD));
      // Unlabelled (one group, no families): each row centred
      const rowX = r => (g.label ? x : x + (lineW - (Math.min(k - r * sh.perRow, sh.perRow) * cell - gap)) / 2);
      g.items.forEach(([gi, k0], j) => {
        const r = Math.floor(j / sh.perRow), cx = rowX(r) + (j % sh.perRow) * cell + (cell - gap) / 2, y = lineY + top + r * rowH;
        items.push({ gi, k: k0, sticker: { cx, cy: y + s / 2, s }, dot: null,
          text: num ? null : nm ? { x: cx, y: y + s + f + 4, w: cell - gap, f, lh: f * 1.2, lines: 2, align: 'center', sci } : null,
          badge: num ? { cx, y: y + s + f + 2, f } : undefined });
      });
      const h = top + sh.rows * rowH;
      x += sh.w + blockGap;
      lineH = Math.max(lineH, h);
      if (sh.rows > 1 || !g.label) { lineY += lineH + lineGap; x = 0; lineH = 0; }
    });
    return { mode: 'grid', size: s, font: f, heads, items, height: lineY + lineH };
  }

  // Big stickers by family, like a field guide's plate: even columns, each family a block in whichever column is
  // shortest so far, so they end nearly level (a family wider than its column takes more rows, never more width)
  // (nm 'num': each bird's number beneath it, for the key, in place of its name)
  function plate(s, nm = names) {
    const num = nm === 'num', f = num ? Math.max(minF, Math.min(18, s * 0.22)) : nm ? Math.max(minF, Math.min(17, s * 0.16)) : 0, gap = Math.max(6, s * 0.12);
    const textW = num ? 0 : nm ? widest2 * f / 100 / POSTER_SLACK_ + 2 : 0;
    const cell = Math.max(s, textW) + gap, rowH = s + (num ? f * 1.3 + 6 : nm ? f * 2.4 + 8 + sciH(f) : gap), colGap = Math.max(20, s * 0.25), blockGap = Math.max(12, s * 0.16);
    let best = null;
    for (let nc = Math.floor((W + colGap) / (cell - gap + colGap)); nc >= 1; nc--) {
      const colW = (W - (nc - 1) * colGap) / nc, perRow = Math.floor((colW + gap) / cell);
      if (perRow < 1 || (perRow < 2 && nc > 1)) continue;     // at least two birds across (one-wide columns read as a list, with headings in scraps)
      if (nc > 1 && colW < HEAD * 11) continue;                // and wide enough that a family's heading takes two lines at most, not four
      const insetX = W - inset.w - 12, colX = c => c * (colW + colGap);
      const top = c => (inset.h && colX(c) + colW > insetX ? inset.h + 12 : 0);
      const ends = Array.from({ length: nc }, (_, c) => top(c)), heads = [], items = [];
      groups.forEach((g, gi) => {
        const lines = headLines(g.label, colW, HEAD), hh = g.label ? headH(lines, HEAD) : 0, rows = Math.ceil(g.items.length / perRow);
        let c = 0;
        ends.forEach((e, k) => { if (e < ends[c]) c = k; });
        const x = colX(c), y0 = ends[c];
        if (g.label) heads.push(head(gi, x, y0, colW, lines, HEAD));
        g.items.forEach((_, j) => {
          const cx = x + (j % perRow) * cell + (cell - gap) / 2, y = y0 + hh + Math.floor(j / perRow) * rowH;
          items.push({ gi, k: j, sticker: { cx, cy: y + s / 2, s }, dot: null,
            text: num ? null : nm ? { x: cx, y: y + s + f + 4, w: cell - gap, f, lh: f * 1.2, lines: 2, align: 'center', sci } : null,
            badge: num ? { cx, y: y + s + f + 2, f } : undefined });
        });
        ends[c] = y0 + hh + rows * rowH + blockGap;
      });
      const height = Math.max(...ends) - blockGap;
      if (!best || height < best.height - 1) best = { mode: 'grid', size: s, font: f, heads, items, height, cols: Array.from({ length: nc }, (_, c) => ({ x: colX(c) - 1, w: colW + 2 })) };
    }
    return best || { height: Infinity };
  }

  // Columns, like a printed checklist: each bird a line (a small sticker and its name, or a lifer's dot and its name).
  // limit: how far down the columns go (the shortest that fits, so the columns end level); null if it won't fit.
  function columns(f, withStickers, limit, partial) {
    const s = withStickers ? Math.round(f * 2) : 0, lead = withStickers ? s + f * 0.6 : f * 1.1;
    const rowH = withStickers ? s + 3 : f * 1.45, colGap = Math.max(16, f * 1.6), hf = Math.max(minF, Math.min(13, f * 1.15));
    // Columns as wide as most names need (without scientific names): the longest few wrap onto a second line, whole,
    // rather than one long name making every column wide
    const nameW = (sci ? widest1 : Math.max(typical1, widest2)) * f / 100 / POSTER_SLACK_, nc = Math.floor((W + colGap) / (lead + nameW + colGap));
    if (nc < 1) return null;
    const colW = (W - (nc - 1) * colGap) / nc, insetX = W - inset.w - 12;
    const top = c => (inset.h && c * (colW + colGap) + colW > insetX ? inset.h + 12 : 0);
    const heads = [], items = [];
    let c = 0, y = top(0), height = 0;
    const next = need => { while (y + need > limit) { c++; if (c >= nc) return false; y = top(c); } return true; };
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi], lines = headLines(g.label, colW, hf);
      // A heading never sits alone at the foot of a column: it moves on with its first bird
      if (!next((g.label ? headH(lines, hf) : 0) + rowH)) return partial ? { heads, items, rowH, f, nc, colW, colGap } : null;
      if (g.label) { heads.push(head(gi, c * (colW + colGap), y, colW, lines, hf)); y += headH(lines, hf); }
      for (let j = 0; j < g.items.length; j++) {
        const two = !sci && one(g.items[j]) * f / 100 / POSTER_SLACK_ > colW - lead, h = two ? Math.max(rowH, f * 2.65) : rowH;
        if (!next(h)) return partial ? { heads, items, rowH, f, nc, colW, colGap } : null;
        const x = c * (colW + colGap), cy = y + h / 2;
        items.push({ gi, k: j, sticker: withStickers ? { cx: x + s / 2, cy, s } : null,
          dot: withStickers ? null : { cx: x + f * 0.35, cy: (two ? cy - f * 0.6 : cy) - f * 0.05, r: f * 0.28 },
          text: { x: x + lead, y: cy + f * 0.36 - (two ? f * 0.6 : 0), w: colW - lead, f, lh: f * 1.2, lines: two ? 2 : 1, align: 'left', sci } });
        y += h;
        height = Math.max(height, y);
      }
    }
    return { mode: withStickers ? 'rows' : 'list', size: s, font: f, heads, items, height };
  }
  /** The columns at font f, as short as they can be while every bird fits (so they end level), or null. */
  function balanced(f, withStickers) {
    if (!columns(f, withStickers, H)) return null;
    let lo = 0, hi = H;
    for (let n = 0; n < 18; n++) { const mid = (lo + hi) / 2; if (columns(f, withStickers, mid)) hi = mid; else lo = mid; }
    return columns(f, withStickers, hi);
  }

  const done = L => Object.assign(L, { fits: true, more: 0, moreAt: null });
  const labelled = groups.some(g => g.label);

  // A numbered key: the stickers large with a number on each, the names in a key across the foot, like a field
  // guide's plate and the page facing it. The key's columns are balanced (they end level), its longest names wrap.
  const digitW = o.digitW || 55, digits = String(all.length).length;
  const order = [].concat(...groups.map((g, gi) => g.items.map((it, k) => ({ gi, k, it }))));     // numbered from 1, in plate order
  const numberOf = new Map(order.map((e, n) => [e.gi + ':' + e.k, n + 1]));
  function keyColumns(kf, limit, ord = order) {
    const numW = digitW * digits * kf / 100, lead = numW + kf * 0.6, rowH = kf * 1.4, colGap = Math.max(16, kf * 1.6);
    const nameW = (sci ? widest1 : Math.max(typical1, widest2)) * kf / 100 / POSTER_SLACK_, nc = Math.floor((W + colGap) / (lead + nameW + colGap));
    if (nc < 1) return null;
    const colW = (W - (nc - 1) * colGap) / nc, entries = [];
    let c = 0, y = 0, height = 0;
    for (const e of ord) {
      const two = !sci && one(e.it) * kf / 100 / POSTER_SLACK_ > colW - lead, h = two ? kf * 2.6 : rowH;
      while (y + h > limit) { c++; y = 0; if (c >= nc) return null; }
      const x = c * (colW + colGap);
      entries.push({ gi: e.gi, k: e.k, n: entries.length + 1, numX: x + numW, numW, text: { x: x + lead, y: y + kf, w: colW - lead, f: kf, lh: kf * 1.2, lines: two ? 2 : 1, align: 'left', sci } });
      y += h; height = Math.max(height, y);
    }
    return { entries, height };
  }
  function keyBalanced(kf, maxH, ord = order) {
    if (!keyColumns(kf, maxH, ord)) return null;
    let lo = 0, hi = maxH;
    for (let n = 0; n < 18; n++) { const mid = (lo + hi) / 2; if (keyColumns(kf, mid, ord)) hi = mid; else lo = mid; }
    return keyColumns(kf, hi, ord);
  }
  function keyed() {
    const GAP = 34;                                            // between the stickers and the key (its rule in the middle)
    const stickersIn = room => { for (let s = 150; s >= 32; s -= 2) { const L = labelled ? plate(s, 'num') : grid(s, false, 'num'); if (L.height <= room) return L; } return null; };
    const tries = [];
    for (let kf = 14; kf >= minF; kf -= 0.5) {
      const K = keyBalanced(kf, H - 40 - GAP), L = K && stickersIn(H - K.height - GAP);
      if (L) tries.push({ kf, K, L });
    }
    if (!tries.length) return null;
    // The largest key type that costs the stickers no more than a tenth of their size
    const biggest = Math.max(...tries.map(t => t.L.size)), pick = tries.find(t => t.L.size >= biggest * 0.9), top = H - pick.K.height;
    // Numbered as the plate is read: down each column in turn (left to right), so 1, 2, 3 follow on; the key in that order
    const cols = pick.L.cols, colOf = it => cols.findIndex(c => it.sticker.cx >= c.x && it.sticker.cx <= c.x + c.w);
    const read = [...pick.L.items].sort(cols ? (a, b) => colOf(a) - colOf(b) || a.sticker.cy - b.sticker.cy || a.sticker.cx - b.sticker.cx
      : (a, b) => a.sticker.cy - b.sticker.cy || a.sticker.cx - b.sticker.cx);            // (families off: row by row)
    read.forEach((it, n) => { it.badge.n = n + 1; });
    const K2 = keyBalanced(pick.kf, H - pick.L.height - GAP, read.map(it => ({ gi: it.gi, k: it.k, it: groups[it.gi].items[it.k] })));
    if (K2) { pick.K = K2; } else pick.L.items.forEach(it => { it.badge.n = numberOf.get(it.gi + ':' + it.k); });   // (if it won't refit: family order)
    const keyTop = H - pick.K.height;
    pick.K.entries.forEach(e => { e.text.y += keyTop; });
    return Object.assign(pick.L, { mode: 'key', font: pick.kf, keyItems: pick.K.entries, keyRule: keyTop - GAP / 2, height: H, fits: true, more: 0, moreAt: null });
  }
  if (names && o.key) {
    const K = keyed();
    if (K) return K;
    return Object.assign(named(), { keyFallback: true });     // too many for a key at a readable size: named the usual way
  }
  return named();

  function named() {
  // 1. Big stickers, named beneath (not below 48 units with names: smaller, a column of names reads better)
  for (let s = 150; s >= (names ? 48 : 16); s -= 2) { const L = labelled ? plate(s) : grid(s); if (L.height <= H) return done(L); }
  // Stickers alone and still too many: without the family headings, down to the smallest
  if (!names) {
    for (let s = 150; s >= 6; s -= 2) { const L = grid(s, true); if (L.height <= H) return done(L); }
    return Object.assign(grid(6, true), { fits: false, more: 0, moreAt: null });
  }
  // 2. Small stickers with the name beside them, in columns; 3. the names alone, like a checklist
  for (let f = 24; f >= minF; f -= 0.5) { const L = balanced(f, true); if (L) return done(L); }     // (24: stickers up to 48 across, where there's room)
  for (let f = 16; f >= minF; f -= 0.25) { const L = balanced(f, false); if (L) return done(L); }
  // Too many to name at this size: as many as fit at the smallest size, then "…and N more" in the last line's place
  const P = columns(minF, false, H, true) || { heads: [], items: [], f: minF };
  const last = P.items.pop();
  while (P.heads.length && !P.items.some(it => it.gi === P.heads[P.heads.length - 1].gi)) P.heads.pop();
  return { mode: 'list', size: 0, font: minF, heads: P.heads, items: P.items, height: H, fits: false,
    more: all.length - P.items.length, moreAt: last ? { x: last.text.x - minF * 1.1, y: last.text.y, f: minF } : null };
  }
}

/**
 * A place's name for a poster: eBird's location name tidied. Up to the first comma; eBird's "--" (a site and the part
 * of it) as a dash; and coordinates or a note in brackets at the end dropped:
 * "Kaeng Krachan NP--stream crossings 1-3" -> "Kaeng Krachan NP – stream crossings 1-3";
 * "Western Treatment Plant (restricted access)" -> "Western Treatment Plant".
 */
function placeLabel_(loc) {
  return String(loc || '').replace(/\s*\([^)]*\)\s*$/, '').split(',')[0]
    .replace(/\s*--\s*/g, ' – ')
    .replace(/\s+/g, ' ').trim();
}

// ---------- Your year in birds, as a story: one card at a time (drawn by docs/js/app/92-year-story.js) ----------
/**
 * The cards of a year's story, in order, each only when the year has something for it: the year at a glance; your
 * first lifer of it; your best day; where you went; your rarest lifer; your busiest month for lifers; the family that
 * gave you most; your time in the field; your last lifer of it; how you did beside your friends; and a closing card.
 * A quiet year (no lifers) still has its opening, best day, time in the field and close.
 * @param {Array<{name:string, lifers:number}>} [friends]  each friend's lifers in the same year
 * @return {{year:number, cards:Array<Object>}|null}  null for a year with no days out
 */
function yearStory_(d, year, checklist, friends) {
  const y = yearInBirds_(d, year, checklist);
  if (!y) return null;
  const lifers = d.lifers.filter(l => l.date && l.date.getFullYear() === year).sort((a, b) => a.date - b.date || a.i - b.i);
  const cards = [{ kind: 'open', year, species: y.species, lifers: y.lifers, days: y.days, countries: y.countries.length }];
  const bird = (kind, l) => ({ kind, i: l.i, date: isoDay_(l.date), place: l.place || '' });
  if (lifers.length) cards.push(bird('first', lifers[0]));
  if (y.bestDay) cards.push({ kind: 'bestDay', date: y.bestDay.date, species: y.bestDay.species, country: y.bestDay.country || '' });
  if (y.countries.length) cards.push({ kind: 'places', countries: y.countries, trips: ((d.outings || {}).trips || []).filter(t => String(t.from).slice(0, 4) === String(year)).length,
    bestTrip: y.bestTrip ? { from: y.bestTrip.from, to: y.bestTrip.to, species: y.bestTrip.species, country: y.bestTrip.country || '' } : null });
  if (y.rarest) cards.push({ kind: 'rarest', i: y.rarest.i, date: y.rarest.date, status: y.rarest.status });
  if (y.busiest) {
    const months = Array(12).fill(0);
    lifers.forEach(l => months[l.date.getMonth()]++);
    cards.push({ kind: 'months', months, busiest: y.busiest.month, n: y.busiest.n });
  }
  // The family that gave you most lifers this year (at least two); a tie goes to the one you started on first
  const fams = new Map();
  lifers.forEach(l => { const f = fams.get(l.familyLatin) || { family: l.familyLatin, familyEn: l.family, birds: [] }; f.birds.push(l.i); fams.set(l.familyLatin, f); });
  const top = [...fams.values()].reduce((b, f) => (!b || f.birds.length > b.birds.length ? f : b), null);
  if (top && top.birds.length >= 2) cards.push({ kind: 'family', family: top.family, familyEn: top.familyEn, n: top.birds.length, birds: top.birds.slice(0, 4) });
  cards.push({ kind: 'field', days: y.days, lists: y.lists });
  if (lifers.length > 1) cards.push(bird('last', lifers[lifers.length - 1]));
  // Beside your friends: who found the most lifers this year (you among them), the top five
  const others = (friends || []).filter(f => f && f.name && f.lifers > 0);
  if (others.length) {
    const board = others.map(f => ({ name: String(f.name), lifers: f.lifers, you: false })).concat([{ name: 'You', lifers: y.lifers, you: true }])
      .sort((a, b) => b.lifers - a.lifers || (a.you ? -1 : b.you ? 1 : 0));
    cards.push({ kind: 'friends', rank: board.findIndex(x => x.you) + 1, of: board.length, board: board.slice(0, 5) });
  }
  cards.push({ kind: 'close', year, species: y.species, lifers: y.lifers, days: y.days });
  return { year, cards };
}

// ---------- How your birds are doing: the IUCN Red List, as it touches your list (drawn by docs/js/app/93-status.js) ----------
// AviList gives each species' current Red List category. It doesn't say whether a population is rising or falling, so
// this shows where your birds stand, not their trends.
const STATUS_ORDER_ = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD'];          // most at risk first; Data Deficient last
const statusOf_ = sp => { const c = String((sp && sp.iucn) || '').split(' ')[0]; return STATUS_ORDER_.includes(c) ? c : ''; };

/**
 * Your lifers by Red List category, beside the world's living species in each; your threatened lifers (Vulnerable,
 * Endangered, Critically Endangered), most at risk first, then the most recent; and your families most at risk:
 * those where you've seen most threatened species, with how many of the family are threatened.
 * @return {{cats: Array<{code, mine:number, world:number}>, threatened: Array<{i, code, date}>, threatenedWorld:number,
 *   families: Array<{family, familyEn, mine:number, threatened:number}>, assessed:number, unassessed:number (no category yet)}}
 */
function statusSummary_(lifers, checklist) {
  const cats = new Map(STATUS_ORDER_.map(c => [c, { code: c, mine: 0, world: 0 }]));
  const famThreat = new Map();
  checklist.species.forEach(sp => {
    if (sp.extinct) return;
    const c = statusOf_(sp);
    if (c) cats.get(c).world++;
    if (THREATENED_.test(sp.iucn || '')) famThreat.set(sp.family, (famThreat.get(sp.family) || 0) + 1);
  });
  const threatened = [], nearThreatened = [], fam = new Map();
  let assessed = 0, unassessed = 0;
  (lifers || []).forEach(l => {
    const sp = checklist.species[l.i], c = statusOf_(sp);
    if (sp && !c && !sp.extinct) unassessed++;           // (AviList has no category yet for about 870 species, many newly split)
    if (!sp || !c) return;
    assessed++;
    cats.get(c).mine++;
    if (c === 'NT') nearThreatened.push({ i: l.i, code: c, date: l.date ? isoDay_(l.date) : '' });
    if (THREATENED_.test(sp.iucn || '')) {
      threatened.push({ i: l.i, code: c, date: l.date ? isoDay_(l.date) : '' });
      const f = fam.get(sp.family) || { family: sp.family, familyEn: sp.familyEn || sp.family, mine: 0, threatened: famThreat.get(sp.family) || 0 };
      f.mine++;
      fam.set(sp.family, f);
    }
  });
  const rank = c => STATUS_ORDER_.indexOf(c);
  const riskThenLatest = (a, b) => rank(a.code) - rank(b.code) || (b.date > a.date ? 1 : b.date < a.date ? -1 : 0) || a.i - b.i;
  threatened.sort(riskThenLatest); nearThreatened.sort(riskThenLatest);
  return {
    cats: [...cats.values()], threatened, nearThreatened, assessed, unassessed,
    threatenedWorld: ['CR', 'EN', 'VU'].reduce((n, c) => n + cats.get(c).world, 0),
    families: [...fam.values()].sort((a, b) => b.mine - a.mine || b.threatened - a.threatened || a.familyEn.localeCompare(b.familyEn)).slice(0, 6),
  };
}

/**
 * Threatened and Near Threatened birds reported near you (eBird's recent sightings, as Explore asks for them) that
 * aren't on your list: most at risk first (Near Threatened last), then the latest. eBird's list gives each species'
 * latest report, with its place.
 * @return {Array<{i, code, loc, date, lat, lng}>}
 */
function threatenedNear_(reply, checklist, seen) {
  speciesFromKeys_([], checklist);                             // the eBird code lookup, once
  const out = [], have = new Set();
  ((reply && reply.species) || []).forEach(o => {
    const i = checklist._byCode.get(o && o.code);
    if (i === undefined || seen.has(i) || have.has(i)) return;
    const sp = checklist.species[i];
    if (!THREATENED_.test(sp.iucn || '') && statusOf_(sp) !== 'NT') return;
    have.add(i);
    out.push({ i, code: statusOf_(sp), loc: String(o.loc || ''), date: String(o.date || ''), lat: o.lat, lng: o.lng });
  });
  return out.sort((a, b) => STATUS_ORDER_.indexOf(a.code) - STATUS_ORDER_.indexOf(b.code) || (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));
}
