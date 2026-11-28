// Writes the words a sharing code may start with into Lyrebird/Lyrebird.gs: the last word of every
// living bird's English name in AviList (European Robin -> ROBIN, Bee-eater -> BEEEATER), 3 to 12
// letters. People pick theirs from their own birds; Lyrebird accepts only these, so a code can't
// start with a made-up word. Run again after a new AviList edition:   node tools/build-share-words.js
// (Tests/lyrebird.test.js checks the list is up to date.)

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'Lyrebird', 'Lyrebird.gs');
const START = '// ---- SHARE_WORDS_: written by tools/build-share-words.js from AviList; not edited by hand ----';
const END = '// ---- end of the words ----';

/** The same rule as shareWord_ in docs/js/dashboard-data.js. */
const word = common => String(common || '').trim().split(/\s+/).pop().normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();

function shareWords(avilist) {
  const c = avilist.fields.indexOf('common'), x = avilist.fields.indexOf('extinct');
  const words = new Set();
  avilist.species.forEach(r => { const w = word(r[c]); if (!r[x] && /^[A-Z]{3,12}$/.test(w)) words.add(w); });
  return [...words].sort();
}

if (require.main === module) {
  const words = shareWords(JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'data', 'avilist.json'), 'utf8')));
  const lines = [];
  for (let k = 0, line = ''; k < words.length; k++) {
    line += (line ? ',' : '') + words[k];
    if (line.length > 130 || k === words.length - 1) { lines.push("  '" + line + (k === words.length - 1 ? "'" : ",' +")); line = ''; }
  }
  const block = START + '\nconst SHARE_WORDS_ = (\n' + lines.join('\n') + '\n).split(\',\');\n' + END;
  const src = fs.readFileSync(FILE, 'utf8');
  const out = src.includes(START) ? src.replace(new RegExp(START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), block)
    : src.replace(/const SHARE_WORDS_ = \[[\s\S]*?\];/, block);
  fs.writeFileSync(FILE, out);
  console.log('Wrote ' + words.length + ' words into Lyrebird/Lyrebird.gs');
}

module.exports = { shareWords };
