'use strict';
// Tiny file-backed store for jobs. Everything lives in data/jobs.json (a plain JSON array).
// Used by both the dashboard server and the agent CLI (scripts/jobs.js).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = process.env.JOBS_FILE || path.join(__dirname, '..', 'data', 'jobs.json');
const STATUSES = ['new', 'applied', 'passed'];
const TEXT_FIELDS = ['title', 'company', 'location', 'description', 'url', 'source', 'postedAt', 'salary'];

function load() {
  if (!fs.existsSync(DATA_FILE)) return [];
  const raw = fs.readFileSync(DATA_FILE, 'utf8').replace(/^﻿/, '').trim();
  if (!raw) return [];
  const data = JSON.parse(raw);
  const jobs = Array.isArray(data) ? data : Array.isArray(data.jobs) ? data.jobs : [];
  for (const j of jobs) if (!STATUSES.includes(j.status)) j.status = 'new';
  return jobs;
}

function save(jobs) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const json = JSON.stringify(jobs, null, 2) + '\n';
  const tmp = DATA_FILE + '.tmp';
  try {
    fs.writeFileSync(tmp, json);
    fs.renameSync(tmp, DATA_FILE); // atomic replace so a crash never leaves half a file
  } catch {
    fs.writeFileSync(DATA_FILE, json); // e.g. file locked by an editor on Windows
    try { fs.unlinkSync(tmp); } catch {}
  }
}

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

function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[,.]?\s+(inc|llc|ltd|corp|corporation|co|gmbh)\.?$/i, '')
    .replace(/[^a-z0-9]+/g, '');
}

// Same company + same title counts as the same job, even if found on a different board.
function roleKey(job) {
  return normalizeName(job.company) + '|' + normalizeName(job.title);
}

function newId() {
  return 'j_' + crypto.randomBytes(5).toString('hex');
}

function isHttpUrl(u) {
  try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; }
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
  return job;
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

module.exports = { DATA_FILE, STATUSES, load, save, addJobs, updateJob, normalizeUrl, roleKey };
