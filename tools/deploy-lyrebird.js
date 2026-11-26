#!/usr/bin/env node
/**
 * Deploys the Apps Script copy of Lyrebird (the backup to the Cloudflare Worker) with clasp,
 * Google's command-line tool for Apps Script, instead of pasting files into the editor by hand.
 *
 *   First time:  node tools/deploy-lyrebird.js <scriptId>     (Project Settings → Script ID)
 *   Afterwards:  node tools/deploy-lyrebird.js
 *   To look first, changing nothing:  add --dry-run
 *
 * Before the first run (once, by you, not by this script):
 *   1. Turn on "Google Apps Script API" at https://script.google.com/home/usersettings
 *   2. Run `npx @google/clasp@3.4.1 login` and sign in in the browser. clasp keeps its own
 *      sign-in in ~/.clasprc.json, outside this repository; this script never sees a password.
 *
 * What it does:
 *   1. Pulls the project as it is now into private/apps-script/ (gitignored), so nothing in the
 *      online project is ever lost: clasp push replaces the whole project with that folder.
 *   2. Replaces the contents of the files the project already has (Lyrebird, AskYourList, ...)
 *      with this repository's versions. It never adds a file the project doesn't have.
 *   3. Pushes, then updates the existing deployment (its id is in docs/js/config.js), so the
 *      web app's address stays the same and the website needs no change.
 *   4. Asks the deployed Lyrebird its version, to check the new code is the one answering.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'private', 'apps-script');
const CLASP = ['-y', '@google/clasp@3.4.1'];
// Each file in the online project (by name, whatever its extension) and where its source lives here
const SOURCES = {
  Lyrebird: 'Lyrebird/Lyrebird.gs',
  AskYourList: 'AskYourList.gs',
  NameFixesAssistant: 'NameFixesAssistant.gs',
  LifeList: 'LifeList.gs',
};

const args = process.argv.slice(2), dryRun = args.includes('--dry-run');
const scriptId = args.find(a => !a.startsWith('--'));
const stop = msg => { console.error('\n' + msg); process.exit(1); };
const clasp = (...a) => {
  const r = spawnSync('npx', CLASP.concat(a), { cwd: DIR, stdio: 'inherit' });
  if (r.status !== 0) stop('clasp ' + a[0] + ' failed (see above).');
};

// 0. Signed in? (clasp's own file; only its presence is checked, never its contents)
if (!fs.existsSync(path.join(os.homedir(), '.clasprc.json'))) {
  stop('Not signed in to clasp yet. Run this once and sign in in the browser:\n  npx @google/clasp@3.4.1 login');
}

// 1. The project as it is now
fs.mkdirSync(DIR, { recursive: true });
if (!fs.existsSync(path.join(DIR, '.clasp.json'))) {
  if (!scriptId) stop('First time: give the Script ID (Apps Script editor → Project Settings):\n  node tools/deploy-lyrebird.js <scriptId>');
  if (!/^[\w-]{20,80}$/.test(scriptId)) stop('That doesn\'t look like a Script ID.');
  console.log('Copying the online project into private/apps-script/ ...');
  clasp('clone', scriptId, '--rootDir', '.');
} else {
  console.log('Fetching the online project as it is now ...');
  clasp('pull');
}

// 2. This repository's versions, into the files the project already has
const changed = [], same = [], unknown = [];
const files = fs.readdirSync(DIR).filter(f => /\.(gs|js)$/.test(f));
files.forEach(f => {
  const name = f.replace(/\.(gs|js)$/, ''), src = SOURCES[name];
  if (!src || !fs.existsSync(path.join(ROOT, src))) { unknown.push(f); return; }
  const mine = fs.readFileSync(path.join(ROOT, src), 'utf8'), theirs = fs.readFileSync(path.join(DIR, f), 'utf8');
  if (mine === theirs) { same.push(f); return; }
  changed.push(f);
  if (!dryRun) fs.writeFileSync(path.join(DIR, f), mine);
});
const missing = Object.keys(SOURCES).filter(n => !files.some(f => f.replace(/\.(gs|js)$/, '') === n));
console.log('\nIn the online project: ' + files.join(', '));
console.log((dryRun ? 'Would update: ' : 'Updating: ') + (changed.join(', ') || 'nothing'));
if (same.length) console.log('Already the same: ' + same.join(', '));
if (unknown.length) console.log('Left as they are (no copy in this repository): ' + unknown.join(', '));
if (missing.length) console.log('Not in this project, so not added: ' + missing.join(', '));
if (dryRun) { console.log('\nDry run: nothing pushed or deployed.'); process.exit(0); }
if (!changed.length) { console.log('\nNothing to deploy: the online project already matches.'); process.exit(0); }

// 3. Push, then move the existing deployment on to the new code (same web address)
const config = fs.readFileSync(path.join(ROOT, 'docs', 'js', 'config.js'), 'utf8');
const url = (config.match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/) || [])[0];
if (!url) stop('Couldn\'t find the Apps Script web app address in docs/js/config.js.');
const deploymentId = url.split('/')[5];
const version = ((fs.readFileSync(path.join(ROOT, SOURCES.Lyrebird), 'utf8').match(/VERSION:\s*'([^']+)'/) || [])[1] || '').replace(/ \(.*\)$/, '');
console.log('\nPushing ...');
clasp('push');
console.log('Deploying Lyrebird ' + version + ' to the existing web app ...');
clasp('redeploy', deploymentId, '--description', 'Lyrebird ' + version);

// 4. Is the new version the one answering?
fetch(url, { redirect: 'follow' }).then(r => r.json()).then(info => {
  const live = String(info.version || '');
  console.log('\nThe web app now says: ' + live);
  if (!live.startsWith(version)) stop('That isn\'t ' + version + ' yet. Give it a minute and open the address to check:\n  ' + url);
  console.log('Done: the Apps Script backup matches the Worker.');
}).catch(e => stop('Deployed, but the check couldn\'t reach it (' + e.message + '). Open it to check:\n  ' + url));
