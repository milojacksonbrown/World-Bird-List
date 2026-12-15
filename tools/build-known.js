// Builds docs/data/known.json: the birds the games draw from (Field notes, GISS, Pecking Order), best known first.
// Run from the repo folder, after tools/fetch-region-totals.js (it reads that tool's saved eBird answers, so it needs
// no key and fetches nothing):
//   node tools/build-known.js
//
// How well known a bird is: the number of the world's states and provinces eBird has it recorded in (a country with
// none counts as one). It used to be the number of world regions, which put birds that cross oceans first: a petrel
// is in every ocean, but few people have seen one, and petrels, waders and gulls filled the games.
// Then two things for a better spread:
// - each further bird of a family counts a tenth less than the one before, so no family can fill the list;
// - FAMOUS_, birds everyone knows but that live in few places (penguins, the Emu), come first.
// Only the order is saved, not eBird's counts. Data: eBird, Cornell Lab of Ornithology (https://ebird.org).

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const KEEP = 1600;                                      // plenty for the largest list (Pecking Order's 800)
const FAMILY_STEP = 0.9;

const FAMOUS_ = ['Common Ostrich', 'Emu', 'Southern Cassowary', 'Greater Rhea', 'North Island Brown Kiwi', 'Emperor Penguin', 'King Penguin',
  'African Penguin', 'Atlantic Puffin', 'Snowy Albatross', 'Blue-footed Booby', 'Shoebill', 'Marabou Stork', 'Secretarybird', 'Andean Condor',
  'Bald Eagle', 'Harpy Eagle', 'Snowy Owl', 'Great Grey Owl', 'Grey Crowned Crane', 'Black Swan', 'Wild Turkey', 'Western Capercaillie',
  'Victoria Crowned Pigeon', 'Hoatzin', 'Greater Roadrunner', 'Tawny Frogmouth', 'Laughing Kookaburra', 'Lilac-breasted Roller', 'Toco Toucan',
  'Great Hornbill', 'Southern Ground Hornbill', 'Resplendent Quetzal', 'Ruby-throated Hummingbird', 'Scarlet Macaw', 'Grey Parrot',
  'Sulphur-crested Cockatoo', 'Kakapo', 'Kea', 'Superb Lyrebird', 'Superb Fairywren', 'Andean Cock-of-the-rock', 'Northern Cardinal', 'Blue Jay'];

const ctx = vm.createContext({});
for (const f of ['LifeList.gs', 'NameFixesAssistant.gs', 'docs/js/dashboard-data.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
ctx.AVILIST = JSON.parse(fs.readFileSync(path.join(root, 'docs/data/avilist.json'), 'utf8'));
const checklist = vm.runInContext('loadChecklist_(AVILIST)', ctx);

const cache = JSON.parse(fs.readFileSync(path.join(root, 'private/ebird-api-cache.json'), 'utf8'));
const regions = Object.keys(cache).filter(k => k.startsWith('product/spplist/')).map(k => k.slice('product/spplist/'.length));
const states = regions.filter(r => r.split('-').length === 2), split = new Set(states.map(r => r.split('-')[0]));
const areas = states.concat(regions.filter(r => !r.includes('-') && !split.has(r)));
const seenIn = new Map();
areas.forEach(r => (cache['product/spplist/' + r] || []).forEach(code => seenIn.set(code, (seenIn.get(code) || 0) + 1)));
const reach = sp => seenIn.get(sp.code) || 0;

const living = checklist.species.filter(sp => !sp.extinct);
const famous = FAMOUS_.map(name => {
  const sp = living.find(x => x.common === name);
  if (!sp) throw new Error('No bird in AviList called ' + name);
  return sp;
});
const inFamily = new Map(), first = new Set(famous);
famous.forEach(sp => inFamily.set(sp.family, (inFamily.get(sp.family) || 0) + 1));
const rest = living.filter(sp => !first.has(sp) && reach(sp)).sort((a, b) => reach(b) - reach(a) || a.i - b.i).map(sp => {
  const before = inFamily.get(sp.family) || 0;
  inFamily.set(sp.family, before + 1);
  return { sp, score: reach(sp) * Math.pow(FAMILY_STEP, before) };
}).sort((a, b) => b.score - a.score || a.sp.i - b.sp.i).map(x => x.sp);

const species = famous.concat(rest).slice(0, KEEP).map(sp => sp.sci);
fs.writeFileSync(path.join(root, 'docs/data/known.json'), JSON.stringify({
  source: 'Order worked out from eBird (Cornell Lab of Ornithology), species recorded per state and province; tools/build-known.js', species }) + '\n');
console.log('Wrote docs/data/known.json: ' + species.length + ' birds, from ' + areas.length + ' states, provinces and countries.');
