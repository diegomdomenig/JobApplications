#!/usr/bin/env node
'use strict';
// CLI for agents (and you) to work with data/jobs.json without hand-editing it.
//
//   node scripts/jobs.js seen                 every job already in the list (any status), to avoid re-adding
//   node scripts/jobs.js add <file.json>      add jobs from a JSON file (array or single object), skipping duplicates
//   node scripts/jobs.js add -                same, reading JSON from stdin
//   node scripts/jobs.js stats                counts by status
//
// Job fields: title*, company*, url*, location, description, source, postedAt (YYYY-MM-DD), salary, tags[]

const fs = require('fs');
const store = require('../lib/store');

function readInput(arg) {
  const raw = arg === '-' || !arg ? fs.readFileSync(0, 'utf8') : fs.readFileSync(arg, 'utf8');
  const data = JSON.parse(raw.replace(/^﻿/, ''));
  return Array.isArray(data) ? data : [data];
}

const [cmd, arg] = process.argv.slice(2);

switch (cmd) {
  case 'add': {
    const r = store.addJobs(readInput(arg));
    console.log(`Added ${r.added.length}, skipped ${r.skipped.length} duplicate(s), ${r.invalid.length} invalid.`);
    for (const j of r.added) console.log(`  + ${j.company} - ${j.title}`);
    for (const s of r.skipped) console.log(`  = ${s.job.company} - ${s.job.title}  (${s.reason})`);
    for (const s of r.invalid) console.log(`  ! ${JSON.stringify(s.job).slice(0, 120)}  (${s.reason})`);
    break;
  }
  case 'seen': {
    const jobs = store.load();
    const filter = arg && store.STATUSES.includes(arg) ? arg : null;
    const list = filter ? jobs.filter((j) => j.status === filter) : jobs;
    if (!list.length) console.log('(no jobs yet)');
    for (const j of list) console.log(`[${j.status}] ${j.company} | ${j.title} | ${j.location || ''} | ${j.url}`);
    break;
  }
  case 'stats': {
    const jobs = store.load();
    const count = (s) => jobs.filter((j) => j.status === s).length;
    const weekAgo = Date.now() - 7 * 864e5;
    const appliedWeek = jobs.filter((j) => j.status === 'applied' && Date.parse(j.decidedAt) > weekAgo).length;
    console.log(`to review: ${count('new')}  applied: ${count('applied')} (${appliedWeek} this week)  passed: ${count('passed')}  total: ${jobs.length}`);
    break;
  }
  default:
    console.log('Usage: node scripts/jobs.js <seen [status] | add <file.json|-> | stats>');
    process.exit(cmd ? 1 : 0);
}
