'use strict';
// Company registry (data/companies.json): every company we know about, where it came from,
// and how to read its open jobs. The scanner reads this; discovery agents add to it.
//
// status:
//   pending  not checked yet
//   ats      jobs are readable from a public job-board feed (ats.type + ats.slug), scanned by script
//   unknown  feed probe found nothing; an agent should find the careers page
//   custom   has a careers page that isn't a supported feed; agents read careersUrl directly
//   none     no careers page / not hiring / defunct

const path = require('path');
const store = require('./store');

const FILE = path.join(store.DATA_DIR, 'companies.json');
const STATUSES = ['pending', 'ats', 'unknown', 'custom', 'none'];
const ATS_TYPES = ['greenhouse', 'ashby', 'lever'];

function load() {
  return store.readJson(FILE, []);
}

function save(list) {
  store.writeJson(FILE, list);
}

function hostOf(u) {
  if (!u) return '';
  try {
    const s = String(u).trim();
    return new URL(s.includes('://') ? s : 'https://' + s).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function keyOf(c) {
  const host = hostOf(c.domain || c.website);
  return host ? 'd:' + host : 'n:' + store.normalizeName(c.name);
}

function cleanAts(a) {
  if (!a || !ATS_TYPES.includes(a.type) || !a.slug) return null;
  return { type: a.type, slug: String(a.slug).trim(), verified: Boolean(a.verified) };
}

const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim()).filter(Boolean);

/**
 * Add or merge companies: [{ name*, domain|website, careersUrl, ats:{type,slug}, sources[], tags[], status, notes }].
 * Merging unions sources/tags, fills missing fields, and lets an explicit ats/status settle a pending/unknown company.
 */
function addCompanies(inputs) {
  const companies = load();
  const byKey = new Map(companies.map((c) => [keyOf(c), c]));
  const byName = new Map(companies.map((c) => [store.normalizeName(c.name), c]));
  const result = { added: 0, merged: 0, invalid: [] };
  const now = new Date().toISOString();

  for (const input of inputs) {
    if (!input || !String(input.name || '').trim()) { result.invalid.push(input); continue; }
    const domain = hostOf(input.domain || input.website);
    const incoming = {
      name: String(input.name).trim(),
      domain: domain || undefined,
      careersUrl: input.careersUrl ? String(input.careersUrl).trim() : undefined,
      ats: cleanAts(input.ats),
      sources: list(input.sources || input.source),
      tags: list(input.tags),
      status: STATUSES.includes(input.status) ? input.status : undefined,
      notes: input.notes ? String(input.notes).slice(0, 300) : undefined,
    };

    const existing = byKey.get(keyOf(incoming)) || byName.get(store.normalizeName(incoming.name));
    if (!existing) {
      const c = {
        name: incoming.name,
        ...(incoming.domain && { domain: incoming.domain }),
        ...(incoming.careersUrl && { careersUrl: incoming.careersUrl }),
        ats: incoming.ats,
        sources: incoming.sources,
        tags: incoming.tags,
        status: incoming.ats ? 'ats' : incoming.status || 'pending',
        ...(incoming.notes && { notes: incoming.notes }),
        addedAt: now,
      };
      companies.push(c);
      byKey.set(keyOf(c), c);
      byName.set(store.normalizeName(c.name), c);
      result.added++;
      continue;
    }

    existing.sources = [...new Set([...(existing.sources || []), ...incoming.sources])];
    existing.tags = [...new Set([...(existing.tags || []), ...incoming.tags])];
    if (!existing.domain && incoming.domain) existing.domain = incoming.domain;
    if (incoming.careersUrl) existing.careersUrl = incoming.careersUrl;
    if (incoming.notes) existing.notes = incoming.notes;
    if (incoming.ats && (!existing.ats || incoming.ats.verified || !existing.ats.verified)) {
      existing.ats = incoming.ats;
      existing.status = 'ats';
    } else if (incoming.status && incoming.status !== existing.status) {
      existing.status = incoming.status;
      if (incoming.status !== 'ats') existing.ats = null;
    }
    result.merged++;
  }

  save(companies);
  return result;
}

/**
 * Save changes made to some companies without clobbering companies added in the meantime
 * (e.g. by `companies.js add` while a long detect/scan was running): re-read the file,
 * copy the given fields from each changed company onto its current record, and save.
 */
const SCAN_FIELDS = ['status', 'ats', 'openJobs', 'lastCheckedAt', 'lastScannedAt', 'lastError', 'notes'];
function saveChanges(changed) {
  const current = load();
  const byKey = new Map(current.map((c) => [keyOf(c), c]));
  for (const c of changed) {
    const target = byKey.get(keyOf(c));
    if (!target) { current.push(c); continue; }
    for (const f of SCAN_FIELDS) {
      if (c[f] === undefined) delete target[f];
      else target[f] = c[f];
    }
  }
  save(current);
}

module.exports = { FILE, STATUSES, ATS_TYPES, load, save, saveChanges, addCompanies, hostOf, keyOf };
