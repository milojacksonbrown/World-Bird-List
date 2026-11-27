// The page's code is kept as parts (docs/js/app/) and joined into docs/js/app.js by tools/build-app.js:
// the site loads the joined file, so it must never fall behind its parts.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const { bundle, OUT } = require('../tools/build-app.js');

test('docs/js/app.js is up to date with its parts (else run: node tools/build-app.js)', () => {
  assert.equal(fs.readFileSync(OUT, 'utf8'), bundle());
});
