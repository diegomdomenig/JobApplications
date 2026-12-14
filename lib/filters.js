'use strict';
// Shared title/location filters from search-filters.json (or the committed example), used by every scanner.

const fs = require('fs');
const path = require('path');
const store = require('./store');

const ROOT = path.join(__dirname, '..');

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

module.exports = { loadFilters, phraseRegex, titleFilter, locationFilter };
