#!/usr/bin/env node
'use strict';
// Company registry CLI (data/companies.json).
//
//   node scripts/companies.js add <file.json|->         add/merge companies (array or single object)
//   node scripts/companies.js stats                      counts by status and feed type
//   node scripts/companies.js list [status]              one line per company
//   node scripts/companies.js export <status> [--chunk N] [--limit N]
//       write companies with that status (e.g. unknown, custom) to chunk files for agents
//
// Company fields: name*, domain or website, careersUrl, ats {type: greenhouse|ashby|lever, slug},
//                 sources[] (where it was found, e.g. "a16z portfolio"), tags[] (stage, sector), status, notes

const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const registry = require('../lib/companies');

function readInput(a) {
  const raw = a === '-' || !a ? fs.readFileSync(0, 'utf8') : fs.readFileSync(a, 'utf8');
  const data = JSON.parse(raw.replace(/^﻿/, ''));
  return Array.isArray(data) ? data : [data];
}
function opt(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
}

const [cmd, a] = process.argv.slice(2);

switch (cmd) {
  case 'add': {
    const r = registry.addCompanies(readInput(a));
    console.log(`Companies: ${r.added} new, ${r.merged} merged into existing, ${r.invalid.length} invalid. Total: ${registry.load().length}.`);
    break;
  }
  case 'stats': {
    const all = registry.load();
    const by = (fn) => all.reduce((m, c) => ((m[fn(c)] = (m[fn(c)] || 0) + 1), m), {});
    console.log(`Companies: ${all.length}`);
    console.log('  by status:', JSON.stringify(by((c) => c.status || 'pending')));
    console.log('  by feed:  ', JSON.stringify(by((c) => (c.ats ? c.ats.type : '-'))));
    const stale = all.filter((c) => c.status === 'ats' && (!c.lastScannedAt || Date.now() - Date.parse(c.lastScannedAt) > 3 * 864e5)).length;
    console.log(`  feeds not scanned in 3+ days: ${stale}`);
    break;
  }
  case 'list': {
    const all = registry.load().filter((c) => !a || c.status === a);
    if (!all.length) console.log('(none)');
    for (const c of all) {
      console.log(`[${c.status}] ${c.name} | ${c.domain || ''} | ${c.ats ? c.ats.type + ':' + c.ats.slug : c.careersUrl || ''} | ${(c.sources || []).join(', ')}`);
    }
    break;
  }
  case 'export': {
    if (!registry.STATUSES.includes(a)) { console.log('Give a status: ' + registry.STATUSES.join(', ')); process.exit(1); }
    let rows = registry.load().filter((c) => c.status === a);
    const limit = opt('limit', 0);
    if (limit) rows = rows.slice(0, limit);
    if (!rows.length) { console.log(`No companies with status "${a}".`); break; }
    const size = opt('chunk', 40);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const dir = path.join(store.DATA_DIR, 'companies-export', `${a}-${stamp}`);
    fs.mkdirSync(dir, { recursive: true });
    let n = 0;
    for (let i = 0; i < rows.length; i += size) {
      const slim = rows.slice(i, i + size).map(({ name, domain, careersUrl, sources, tags }) => ({ name, domain, careersUrl, sources, tags }));
      store.writeJson(path.join(dir, `chunk-${String(++n).padStart(3, '0')}.json`), slim);
    }
    console.log(`Exported ${rows.length} "${a}" companies in ${n} chunk(s) of up to ${size}:\n  ${dir}`);
    break;
  }
  default:
    console.log('Usage: node scripts/companies.js <add <file|-> | stats | list [status] | export <status> [--chunk N] [--limit N]>');
    process.exit(cmd ? 1 : 0);
}
