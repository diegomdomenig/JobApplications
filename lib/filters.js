'use strict';
// Shared title/location filters from search-filters.json (or the committed example), used by every scanner.

const fs = require('fs');
const path = require('path');
const store = require('./store');

const ROOT = path.join(__dirname, '..');

// The committed example is the base; a local search-filters.json (gitignored) overrides it key by key
// (the "linkedin" section is merged one level deep), so it only needs the settings you change.
function loadFilters() {
  const example = store.readJson(path.join(ROOT, 'search-filters.example.json'), {});
  const localPath = path.join(ROOT, 'search-filters.json');
  if (!fs.existsSync(localPath)) return { ...example, _file: 'search-filters.example.json' };
  const local = store.readJson(localPath, {});
  return {
    ...example, ...local,
    linkedin: { ...(example.linkedin || {}), ...(local.linkedin || {}) },
    _file: 'search-filters.example.json + search-filters.json',
  };
}

// skipCompanies (recruiting agencies etc., committed) + mySkipCompanies (personal, in the local file).
function companyFilter(f) {
  const names = new Set([...(f.skipCompanies || []), ...(f.mySkipCompanies || [])].map(store.normalizeName).filter(Boolean));
  const pattern = f.skipCompanyPattern ? new RegExp(f.skipCompanyPattern, 'i') : null;
  return (company) => !(names.has(store.normalizeName(company)) || (pattern && pattern.test(company || '')));
}

// Whole-word, case-insensitive match against any phrase in the list.
function phraseRegex(list) {
  if (!list || !list.length) return null;
  const esc = list.map((s) => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(?<![a-z0-9])(?:${esc.join('|')})(?![a-z0-9])`, 'i');
}

function titleFilter(f) {
  const titleIn = phraseRegex(f.titleInclude);
  const titleOut = phraseRegex(f.titleExclude);
  return (title) => !((titleIn && !titleIn.test(title)) || (titleOut && titleOut.test(title)));
}

function locationFilter(f) {
  const city = phraseRegex(f.locationInclude);
  const remote = phraseRegex(f.remoteTerms || ['remote', 'anywhere']);
  const exclude = phraseRegex(f.locationExclude);
  return (loc) => {
    if (!loc) return true; // unknown location: let the scoring agent decide
    if (city && city.test(loc)) return true;
    return Boolean(remote && remote.test(loc) && !(exclude && exclude.test(loc)));
  };
}

module.exports = { loadFilters, phraseRegex, titleFilter, locationFilter, companyFilter };
