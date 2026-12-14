#!/usr/bin/env node
'use strict';
// The no-agent part of the pipeline: talk to public job-board feeds for every company in data/companies.json.
//
//   node scripts/scan.js detect [--limit N] [--recheck]
//       Find which feed (Greenhouse / Ashby / Lever) each pending company uses. --recheck also retries "unknown" ones.
//   node scripts/scan.js jobs [--only <name>] [--max-age DAYS] [--chunk N]
//       Pull every open posting from companies with a feed, keep the ones that pass search-filters.json,
//       drop anything already in jobs.json or rejected.json, and write candidate chunks for scoring agents
//       to data/scan/<timestamp>/chunk-NNN.json.

const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const registry = require('../lib/companies');
const ats = require('../lib/ats');

const ROOT = path.join(__dirname, '..');
const CONCURRENCY = 12;
const DETECT_CONCURRENCY = 5;

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : fallback;
}
const flag = (name) => process.argv.includes('--' + name);

function loadFilters() {
  for (const f of ['search-filters.json', 'search-filters.example.json']) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) return { ...store.readJson(p, {}), _file: f };
  }
  throw new Error('search-filters.json not found');
}

// Whole-word, case-insensitive match against any phrase in the list.
function phraseRegex(list) {
  if (!list || !list.length) return null;
  const esc = list.map((s) => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![a-z0-9])(?:${esc.join('|')})(?![a-z0-9])`, 'i');
}

function progress(done, total, label) {
  if (done % 25 === 0 || done === total) process.stderr.write(`\r  ${label}: ${done}/${total}   `);
  if (done === total) process.stderr.write('\n');
}

async function detect() {
  const companies = registry.load();
  const wanted = flag('recheck') ? ['pending', 'unknown'] : ['pending'];
  let todo = companies.filter((c) => wanted.includes(c.status || 'pending'));
  const limit = Number(arg('limit', 0));
  if (limit) todo = todo.slice(0, limit);
  console.log(`Probing ${todo.length} companies for public job-board feeds...`);

  let done = 0;
  const found = { greenhouse: 0, ashby: 0, lever: 0 };
  let unverified = 0;
  let errored = 0;
  // Each probe fires up to 3 feed checks at once, so keep company-level concurrency modest to avoid throttling.
  await ats.pool(todo, DETECT_CONCURRENCY, async (c) => {
    const hit = await ats.probe(c);
    c.lastCheckedAt = new Date().toISOString();
    if (hit && hit.error) {
      errored++;
      c.status = 'pending'; // couldn't get a clear answer (throttled/network); retry next time
    } else if (hit) {
      c.ats = { type: hit.type, slug: hit.slug, verified: hit.verified };
      c.status = 'ats';
      c.openJobs = hit.jobCount;
      found[hit.type]++;
      if (!hit.verified) unverified++;
    } else {
      c.status = 'unknown';
    }
    progress(++done, todo.length, 'probed');
  });
  registry.saveChanges(todo);

  const total = found.greenhouse + found.ashby + found.lever;
  console.log(`Found feeds for ${total}/${todo.length}: greenhouse ${found.greenhouse}, ashby ${found.ashby}, lever ${found.lever}` +
    (unverified ? ` (${unverified} from a looser name guess; scoring agents should sanity-check the company)` : ''));
  console.log(`${todo.length - total - errored} marked "unknown". Export them for agents with: node scripts/companies.js export unknown`);
  if (errored) console.log(`${errored} couldn't be checked (throttled or network errors) and stay "pending"; run detect again later.`);
}

function locationOk(loc, f) {
  if (!loc) return true; // unknown location: let the scoring agent decide
  const city = phraseRegex(f.locationInclude);
  const remote = phraseRegex(f.remoteTerms || ['remote', 'anywhere']);
  const exclude = phraseRegex(f.locationExclude);
  if (city && city.test(loc)) return true;
  return Boolean(remote && remote.test(loc) && !(exclude && exclude.test(loc)));
}

async function scanJobs() {
  const f = loadFilters();
  const companies = registry.load();
  const only = arg('only');
  let targets = companies.filter((c) => c.status === 'ats' && c.ats);
  if (only) targets = targets.filter((c) => store.normalizeName(c.name).includes(store.normalizeName(only)));

  const maxAge = Number(arg('max-age', f.maxAgeDays || 0));
  const chunkSize = Number(arg('chunk', f.chunkSize || 20));
  const titleIn = phraseRegex(f.titleInclude);
  const titleOut = phraseRegex(f.titleExclude);
  const cutoff = maxAge ? Date.now() - maxAge * 864e5 : 0;
  const known = store.knownIndex();

  console.log(`Scanning ${targets.length} company feeds (filters: ${f._file}${maxAge ? `, max age ${maxAge}d` : ''})...`);
  const stats = { postings: 0, title: 0, location: 0, age: 0, known: 0, errors: 0, gone: 0 };
  const candidates = [];
  const seenThisRun = new Map(); // roleKey -> candidate
  let done = 0;

  await ats.pool(targets, CONCURRENCY, async (c) => {
    try {
      const postings = await ats.fetchBoard(c.ats.type, c.ats.slug);
      c.lastScannedAt = new Date().toISOString();
      if (!postings) { stats.gone++; c.status = 'unknown'; c.notes = 'feed disappeared; find the new careers page'; return; }
      c.openJobs = postings.length;
      delete c.lastError;
      for (const p of postings) {
        stats.postings++;
        if (!p.url || !p.title) continue;
        if ((titleIn && !titleIn.test(p.title)) || (titleOut && titleOut.test(p.title))) { stats.title++; continue; }
        if (!locationOk(p.location, f)) { stats.location++; continue; }
        if (cutoff && p.postedAt && Date.parse(p.postedAt) < cutoff) { stats.age++; continue; }
        const cand = { company: c.name, ...p };
        if (known.has(cand)) { stats.known++; continue; }
        // Same role posted for several cities: keep one candidate and list every location.
        const rk = store.roleKey(cand);
        const twin = seenThisRun.get(rk);
        if (twin) {
          if (p.location && !String(twin.location || '').includes(p.location)) twin.location = [twin.location, p.location].filter(Boolean).join('; ');
          continue;
        }
        const entry = {
          company: c.name,
          title: p.title,
          location: p.location || undefined,
          url: p.url,
          postedAt: p.postedAt,
          salary: p.salary,
          source: `${c.ats.type[0].toUpperCase()}${c.ats.type.slice(1)} (${(c.sources || [])[0] || 'company list'})`,
          companyTags: c.tags && c.tags.length ? c.tags : undefined,
          companyVerified: c.ats.verified,
          text: (p.text || '').slice(0, f.maxDescriptionChars || 3500),
        };
        seenThisRun.set(rk, entry);
        candidates.push(entry);
      }
    } catch (err) {
      stats.errors++;
      c.lastError = err.message;
    } finally {
      progress(++done, targets.length, 'scanned');
    }
  });
  registry.saveChanges(targets);

  candidates.sort((a, b) => String(b.postedAt || '').localeCompare(String(a.postedAt || '')));
  console.log(`Postings read: ${stats.postings}. Dropped: title ${stats.title}, location ${stats.location}, too old ${stats.age}, already known ${stats.known}.` +
    (stats.errors ? ` Feed errors: ${stats.errors}.` : '') + (stats.gone ? ` Feeds gone: ${stats.gone}.` : ''));

  if (!candidates.length) { console.log('No new candidates.'); return; }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const dir = path.join(store.DATA_DIR, 'scan', stamp);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (let i = 0; i < candidates.length; i += chunkSize) {
    const file = path.join(dir, `chunk-${String(files.length + 1).padStart(3, '0')}.json`);
    store.writeJson(file, candidates.slice(i, i + chunkSize));
    files.push(file);
  }
  console.log(`New candidates: ${candidates.length}, in ${files.length} chunk(s) of up to ${chunkSize}:`);
  console.log(`  ${dir}`);
}

const cmd = process.argv[2];
(async () => {
  if (cmd === 'detect') await detect();
  else if (cmd === 'jobs') await scanJobs();
  else {
    console.log('Usage: node scripts/scan.js <detect [--limit N] [--recheck] | jobs [--only name] [--max-age D] [--chunk N]>');
    process.exit(cmd ? 1 : 0);
  }
})().catch((err) => { console.error(err); process.exit(1); });
