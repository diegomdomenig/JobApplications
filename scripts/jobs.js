#!/usr/bin/env node
'use strict';
// CLI for agents (and you) to work with the job list without hand-editing data files.
//
//   node scripts/jobs.js seen [status]       every job already known (any status, plus rejected), to avoid re-adding
//   node scripts/jobs.js add <file.json|->   add scored jobs (array or single object); duplicates are skipped
//   node scripts/jobs.js reject <file.json>  record screened-out postings [{url, company, title, reason}] so scans skip them
//   node scripts/jobs.js unscored            JSON of jobs still waiting for review that have no score yet
//   node scripts/jobs.js score <file.json>   set scores on existing jobs [{id, fit, interest, scoreNote}]
//   node scripts/jobs.js pitch <file.json>   set founder-email pitches on startup jobs [{id, pitch}] (empty pitch clears)
//   node scripts/jobs.js stats               counts
//
// Job fields: title*, company*, url*, location, description, source, postedAt (YYYY-MM-DD), salary, tags[],
//             fit (0-10), interest (0-10), scoreNote. Combined score = 0.6*fit + 0.4*interest, computed here.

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
    const unscored = r.added.filter((j) => j.score === undefined).length;
    console.log(`Added ${r.added.length}, skipped ${r.skipped.length} duplicate(s), ${r.invalid.length} invalid.` +
      (unscored ? ` Warning: ${unscored} added without fit+interest scores.` : ''));
    for (const j of r.added) console.log(`  + ${j.score !== undefined ? j.score.toFixed(1) : ' -- '}  ${j.company} - ${j.title}`);
    for (const s of r.skipped) console.log(`  = ${s.job.company} - ${s.job.title}  (${s.reason})`);
    for (const s of r.invalid) console.log(`  ! ${JSON.stringify(s.job).slice(0, 120)}  (${s.reason})`);
    break;
  }
  case 'reject': {
    const r = store.addRejected(readInput(arg));
    console.log(`Recorded ${r.added} rejected posting(s). Rejected total: ${r.total}.`);
    break;
  }
  case 'score': {
    const r = store.setScores(readInput(arg));
    console.log(`Scored ${r.updated} job(s).` + (r.missing.length ? ` Unknown ids: ${r.missing.join(', ')}` : ''));
    break;
  }
  case 'pitch': {
    const r = store.setPitches(readInput(arg));
    console.log(`Set ${r.updated} founder-email pitch(es)` + (r.cleared ? `, cleared ${r.cleared}` : '') + '.' +
      (r.missing.length ? ` Unknown ids: ${r.missing.join(', ')}` : ''));
    break;
  }
  case 'unscored': {
    const rows = store.load()
      .filter((j) => j.status === 'new' && j.score === undefined)
      .map(({ id, title, company, location, url, description, salary, source }) => ({ id, title, company, location, url, description, salary, source }));
    console.log(JSON.stringify(rows, null, 2));
    break;
  }
  case 'seen': {
    const jobs = store.load();
    const filter = arg && store.STATUSES.includes(arg) ? arg : null;
    const list = filter ? jobs.filter((j) => j.status === filter) : jobs;
    if (!list.length) console.log('(no jobs yet)');
    for (const j of list) console.log(`[${j.status}] ${j.company} | ${j.title} | ${j.location || ''} | ${j.url}`);
    if (!filter) for (const r of store.loadRejected()) console.log(`[rejected] ${r.company} | ${r.title} | | ${r.url}`);
    break;
  }
  case 'stats': {
    const jobs = store.load();
    const count = (s) => jobs.filter((j) => j.status === s).length;
    const weekAgo = Date.now() - 7 * 864e5;
    const appliedWeek = jobs.filter((j) => j.status === 'applied' && Date.parse(j.decidedAt) > weekAgo).length;
    const unscored = jobs.filter((j) => j.status === 'new' && j.score === undefined).length;
    console.log(`to review: ${count('new')} (${unscored} unscored)  applied: ${count('applied')} (${appliedWeek} this week)  ` +
      `passed: ${count('passed')}  rejected by agents: ${store.loadRejected().length}  total: ${jobs.length}`);
    break;
  }
  default:
    console.log('Usage: node scripts/jobs.js <seen [status] | add <file|-> | reject <file> | unscored | score <file> | pitch <file> | stats>');
    process.exit(cmd ? 1 : 0);
}
