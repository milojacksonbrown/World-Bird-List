// Makes docs/data/world.json: every country's outline, for the maps.
//
// The maps zoom from the whole world into a country's states and counties
// (docs/data/regions/, from Natural Earth's detailed 1:10m data). Country
// outlines from a coarser source (1:110m) don't line up with those: coasts
// and borders sit kilometres apart once zoomed in. So the countries come from
// the same detailed source and are simplified in exactly the same way as the
// regions (simplifyLikeRegions in build-regions.js), with the same tolerance
// per country, and the outlines meet.
//
// Source: Natural Earth 1:10m admin-0 countries, v5.1.2 (public domain):
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson
// Then run from the repo folder:
//   node tools/build-world.js private/naturalearth/ne_10m_admin_0_countries.geojson

const fs = require('node:fs');
const path = require('node:path');
const { simplifyLikeRegions, toleranceFor, extentOf } = require('./build-regions.js');

// Only what the site reads: the codes (countryCode_), the name, and the continent and
// subregion (regionForCountry_)
const KEEP = ['ISO_A2', 'ISO_A2_EH', 'NAME', 'CONTINENT', 'SUBREGION'];

function build(file) {
  const g = JSON.parse(fs.readFileSync(file, 'utf8'));
  const features = [];
  g.features.forEach(f => {
    if (!f.geometry) return;
    const tol = toleranceFor(extentOf([f]));
    const polys = simplifyLikeRegions(f.geometry, tol);
    if (!polys.length) return;
    const properties = {};
    KEEP.forEach(k => { if (f.properties[k] != null) properties[k] = f.properties[k]; });
    features.push({ type: 'Feature', properties, geometry: { type: 'MultiPolygon', coordinates: polys } });
  });
  const out = { type: 'FeatureCollection', source: 'Natural Earth 1:10m admin-0 countries, v5.1.2 (public domain), simplified as the regions are', features };
  const text = JSON.stringify(out);
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'data', 'world.json'), text);
  console.log('Wrote ' + features.length + ' countries to docs/data/world.json (' + Math.round(text.length / 1024) + ' KB)');
}

module.exports = { build };
if (require.main === module) {
  if (!process.argv[2]) { console.error('Usage: node tools/build-world.js <admin-0 .geojson>'); process.exit(1); }
  build(process.argv[2]);
}
