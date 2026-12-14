'use strict';
// File-backed store. Everything lives in data/ (gitignored):
//   jobs.json       jobs shown in the dashboard (status: new | applied | passed)
//   rejected.json   postings an agent screened and decided not to add, so scans never re-surface them
//   companies.json  company registry used by the scanner (see lib/companies.js)

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = process.env.JOBS_FILE || path.join(__dirname, '..', 'data', 'jobs.json');
const DATA_DIR = path.dirname(DATA_FILE);
const REJECTED_FILE = path.join(DATA_DIR, 'rejected.json');
const STATUSES = ['new', 'applied', 'passed'];
const TEXT_FIELDS = ['title', 'company', 'location', 'description', 'url', 'source', 'postedAt', 'salary', 'scoreNote', 'pitch'];

// Combined score = FIT_WEIGHT * fit + (1 - FIT_WEIGHT) * interest. Fit matters a bit more.
const FIT_WEIGHT = 0.6;

/* ---------- generic JSON file helpers ---------- */

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').trim();
  return raw ? JSON.parse(raw) : fallback;
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const json = JSON.stringify(data, null, 2) + '\n';
  const tmp = file + '.tmp';
  try {
    fs.writeFileSync(tmp, json);
    fs.renameSync(tmp, file); // atomic replace so a crash never leaves half a file
  } catch {
    fs.writeFileSync(file, json); // e.g. file locked by an editor on Windows
    try { fs.unlinkSync(tmp); } catch {}
  }
}

/* ---------- normalization ---------- */

const TRACKING_PARAMS = /^(utm_|ref$|refid$|trk|trackingid$|src$|source$|gclid$|fbclid$|lipi$)/i;

function normalizeUrl(u) {
  try {
    const url = new URL(String(u).trim());
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const p = url.pathname.replace(/\/+$/, '');
    const q = url.searchParams.toString();
    return host + p + (q ? '?' + q : '');
  } catch {
    return String(u || '').trim().toLowerCase();
  }
}

// "The D. E. Shaw Group" and "D. E. Shaw", or "Millennium Management" and "Millennium", are the same company.
const NAME_SUFFIX = /[,.]?\s+(inc|llc|ltd|lp|llp|plc|corp|corporation|co|company|gmbh|ag|sa|group|management|investments?|holdings|technologies|labs?)\.?$/i;
function normalizeName(s) {
  let n = String(s || '').toLowerCase().trim().replace(/^the\s+/, '');
  for (let prev = ''; prev !== n;) { prev = n; n = n.replace(NAME_SUFFIX, '').trim(); }
  return n.replace(/[^a-z0-9]+/g, '');
}

// Same company + same title counts as the same job, even if found on a different board.
function roleKey(job) {
  return normalizeName(job.company) + '|' + normalizeName(job.title);
}

function isHttpUrl(u) {
  try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; }
}

/* ---------- scores ---------- */

function scoreValue(v) {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n * 10) / 10)) : undefined;
}

function combinedScore(fit, interest) {
  return Math.round((FIT_WEIGHT * fit + (1 - FIT_WEIGHT) * interest) * 10) / 10;
}

function applyScores(job, input) {
  const fit = scoreValue(input.fit);
  const interest = scoreValue(input.interest);
  if (fit !== undefined) job.fit = fit;
  if (interest !== undefined) job.interest = interest;
  if (input.scoreNote) job.scoreNote = String(input.scoreNote).trim().slice(0, 240);
  if (job.fit !== undefined && job.interest !== undefined) job.score = combinedScore(job.fit, job.interest);
}

/* ---------- jobs ---------- */

function load() {
  const data = readJson(DATA_FILE, []);
  const jobs = Array.isArray(data) ? data : Array.isArray(data.jobs) ? data.jobs : [];
  for (const j of jobs) if (!STATUSES.includes(j.status)) j.status = 'new';
  return jobs;
}

function save(jobs) {
  writeJson(DATA_FILE, jobs);
}

function clean(input) {
  const job = {};
  for (const f of TEXT_FIELDS) {
    if (input[f] != null && String(input[f]).trim()) job[f] = String(input[f]).trim();
  }
  if (job.description && job.description.length > 700) job.description = job.description.slice(0, 697) + '...';
  if (Array.isArray(input.tags)) {
    job.tags = input.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 6);
  }
  applyScores(job, input);
  return job;
}

function newId() {
  return 'j_' + crypto.randomBytes(5).toString('hex');
}

/**
 * Add jobs, skipping anything already in the file (any status) by URL or company+title.
 * Returns { added: [...], skipped: [{job, reason}], invalid: [{job, reason}] }.
 */
function addJobs(inputs) {
  const jobs = load();
  const urls = new Map(jobs.map((j) => [normalizeUrl(j.url), j]));
  const roles = new Map(jobs.map((j) => [roleKey(j), j]));
  const result = { added: [], skipped: [], invalid: [] };
  const now = new Date().toISOString();

  for (const input of inputs) {
    const job = clean(input || {});
    const missing = ['title', 'company', 'url'].filter((f) => !job[f]);
    if (missing.length) { result.invalid.push({ job: input, reason: 'missing ' + missing.join(', ') }); continue; }
    if (!isHttpUrl(job.url)) { result.invalid.push({ job: input, reason: 'url must be http(s)' }); continue; }

    const dup = urls.get(normalizeUrl(job.url)) || roles.get(roleKey(job));
    if (dup) { result.skipped.push({ job, reason: `already in list (${dup.status}): ${dup.company} - ${dup.title}` }); continue; }

    const record = { id: newId(), ...job, status: 'new', addedAt: now, decidedAt: null };
    jobs.push(record);
    urls.set(normalizeUrl(record.url), record);
    roles.set(roleKey(record), record);
    result.added.push(record);
  }

  if (result.added.length) save(jobs);
  return result;
}

/** Set fit/interest on existing jobs: [{ id, fit, interest, scoreNote? }]. */
function setScores(updates) {
  const jobs = load();
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const result = { updated: 0, missing: [] };
  for (const u of updates) {
    const job = byId.get(u.id);
    if (!job) { result.missing.push(u.id); continue; }
    applyScores(job, u);
    result.updated++;
  }
  if (result.updated) save(jobs);
  return result;
}

/**
 * Set the founder-email pitch on existing jobs: [{ id, pitch }]. The pitch is the one tailored sentence that goes
 * into the email template (email-template.md); an empty pitch removes it. Jobs with a pitch get a Copy email button.
 */
function setPitches(updates) {
  const jobs = load();
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const result = { updated: 0, cleared: 0, missing: [] };
  for (const u of updates) {
    const job = byId.get(u && u.id);
    if (!job) { result.missing.push(u && u.id); continue; }
    const pitch = String(u.pitch || '').trim().slice(0, 600);
    if (pitch) { job.pitch = pitch; result.updated++; } else if (job.pitch) { delete job.pitch; result.cleared++; }
  }
  if (result.updated || result.cleared) save(jobs);
  return result;
}

function updateJob(id, patch) {
  const jobs = load();
  const job = jobs.find((j) => j.id === id);
  if (!job) return null;
  if (patch.status !== undefined) {
    if (!STATUSES.includes(patch.status)) throw new Error('invalid status: ' + patch.status);
    if (job.status !== patch.status) {
      job.status = patch.status;
      job.decidedAt = patch.status === 'new' ? null : new Date().toISOString();
    }
  }
  if (patch.notes !== undefined) job.notes = String(patch.notes).slice(0, 2000);
  save(jobs);
  return job;
}

/* ---------- rejected ledger ---------- */

function loadRejected() {
  return readJson(REJECTED_FILE, []);
}

/** Record screened-out postings: [{ url, company, title, reason }]. */
function addRejected(inputs) {
  const rejected = loadRejected();
  const keys = new Set(rejected.map((r) => normalizeUrl(r.url)));
  const now = new Date().toISOString();
  let added = 0;
  for (const r of inputs) {
    if (!r || !r.url || keys.has(normalizeUrl(r.url))) continue;
    keys.add(normalizeUrl(r.url));
    rejected.push({
      company: String(r.company || '').trim(),
      title: String(r.title || '').trim(),
      url: String(r.url).trim(),
      reason: String(r.reason || '').trim().slice(0, 200),
      at: now,
    });
    added++;
  }
  if (added) writeJson(REJECTED_FILE, rejected);
  return { added, total: rejected.length };
}

/** Everything already known (jobs in any status + rejected), for scanners to skip. */
function knownIndex() {
  const all = [...load(), ...loadRejected()];
  const urls = new Set(all.map((j) => normalizeUrl(j.url)));
  const roles = new Set(all.map(roleKey));
  return { has: (p) => urls.has(normalizeUrl(p.url)) || roles.has(roleKey(p)) };
}

module.exports = {
  DATA_FILE, DATA_DIR, STATUSES, FIT_WEIGHT,
  readJson, writeJson, load, save, addJobs, setScores, setPitches, updateJob,
  loadRejected, addRejected, knownIndex,
  normalizeUrl, normalizeName, roleKey, combinedScore,
};
