'use strict';
// Readers for public job-board feeds. Each returns a company's open postings in one request,
// with full descriptions, so no agent has to visit the page. A posting in the feed is live.

const UA = 'Mozilla/5.0 (personal job-search script)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Returns parsed JSON, or null when the board doesn't exist (404/410).
// Throttling (429) and server errors are retried with backoff; if they persist, this throws,
// so callers can tell "no board" apart from "couldn't check".
async function getJson(url, timeoutMs = 20000, attempts = 5) {
  for (let i = 0; ; i++) {
    let res;
    try {
      res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      if (i >= attempts - 1) throw err;
      await sleep(1000 * 2 ** i);
      continue;
    }
    if (res.status === 404 || res.status === 410) return null;
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && i < attempts - 1) {
      const retryAfter = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * 2 ** i + Math.random() * 500);
      continue;
    }
    throw new Error(`HTTP ${res.status}`);
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
function decodeEntities(s) {
  return String(s || '').replace(/&(#x?[0-9a-f]+|[a-z]+|#39);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function htmlToText(html) {
  return decodeEntities(
    decodeEntities(html) // Greenhouse double-encodes its HTML
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|ul|ol|tr)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

const day = (v) => {
  if (!v) return undefined;
  const d = new Date(v);
  return isNaN(d) ? undefined : d.toISOString().slice(0, 10);
};
const joinLocs = (arr) => [...new Set(arr.filter(Boolean).map((s) => String(s).trim()))].join('; ');

const ADAPTERS = {
  greenhouse: {
    url: (slug) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
    parse: (d) =>
      Array.isArray(d?.jobs)
        ? d.jobs.map((j) => ({
            title: j.title,
            location: j.location?.name || '',
            url: j.absolute_url,
            postedAt: day(j.first_published || j.updated_at),
            text: htmlToText(j.content || ''),
          }))
        : null,
  },
  ashby: {
    url: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
    parse: (d) =>
      Array.isArray(d?.jobs)
        ? d.jobs
            .filter((j) => j.isListed !== false)
            .map((j) => ({
              title: j.title,
              location: joinLocs([j.location, ...(j.secondaryLocations || []).map((l) => l.location), j.isRemote && 'Remote']),
              url: j.jobUrl,
              postedAt: day(j.publishedAt),
              salary: j.compensation?.scrapeableCompensationSalarySummary || j.compensation?.compensationTierSummary || undefined,
              text: j.descriptionPlain || htmlToText(j.descriptionHtml || ''),
            }))
        : null,
  },
  lever: {
    url: (slug) => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
    parse: (d) =>
      Array.isArray(d)
        ? d.map((j) => ({
            title: j.text,
            location: joinLocs([j.categories?.location, ...(j.categories?.allLocations || []), j.workplaceType === 'remote' && 'Remote']),
            url: j.hostedUrl,
            postedAt: day(j.createdAt),
            salary: j.salaryRange?.min ? `${j.salaryRange.currency || ''} ${j.salaryRange.min}–${j.salaryRange.max}`.trim() : undefined,
            text: [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain]
              .filter(Boolean)
              .join('\n\n'),
          }))
        : null,
  },
};

/** Fetch postings for one board. Returns null if the board doesn't exist. */
async function fetchBoard(type, slug) {
  const a = ADAPTERS[type];
  if (!a) throw new Error('unsupported ATS: ' + type);
  const data = await getJson(a.url(slug));
  return data == null ? null : a.parse(data);
}

function domainRoot(domain) {
  return domain ? domain.split('.')[0] : '';
}

/** Likely board slugs for a company, most trustworthy first. */
function slugCandidates(c) {
  const out = [];
  const add = (s, strong) => {
    s = String(s || '').toLowerCase();
    if (s.length >= 2 && !out.some((o) => o.slug === s)) out.push({ slug: s, strong: strong && s.length > 3 });
  };
  const root = domainRoot(c.domain);
  const name = String(c.name || '').toLowerCase().replace(/&/g, 'and');
  add(root, true);
  add(name.replace(/[^a-z0-9]/g, ''), true);
  add(name.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), true);
  add(name.replace(/\b(inc|llc|ltd|corp|co|technologies|technology|labs|hq|ai|app|capital|group)\b\.?/g, ' ').replace(/[^a-z0-9]/g, ''), false);
  if (root) add(root.replace(/^(get|try|use|join|hello|go)(?=[a-z]{3,})/, ''), false);
  return out.slice(0, 5);
}

/**
 * Find which public board a company uses. Returns { type, slug, verified, jobCount } or null.
 * verified=false means the slug was a looser guess and might belong to a different company with the same name.
 */
async function probe(company) {
  // Check every feed type: companies often leave an old, empty board behind after switching providers,
  // so the live board is the one with the most postings.
  let errored = false;
  const hits = await Promise.all(
    Object.keys(ADAPTERS).map(async (type) => {
      for (const { slug, strong } of slugCandidates(company)) {
        let jobs;
        try { jobs = await fetchBoard(type, slug); } catch { errored = true; continue; }
        if (!jobs) continue;
        let verified = strong;
        // Greenhouse links usually point at the company's own site; use that as proof when we can.
        if (type === 'greenhouse' && company.domain && jobs.some((j) => String(j.url).includes(domainRoot(company.domain)))) verified = true;
        return { type, slug, verified, jobCount: jobs.length };
      }
      return null;
    })
  );
  const found = hits.filter(Boolean).sort((a, b) => b.jobCount - a.jobCount || b.verified - a.verified);
  if (found[0]) return found[0];
  // A miss only counts if every check got a definite answer; otherwise the caller should retry later.
  return errored ? { error: true } : null;
}

/** Run fn over items with at most n in flight. */
async function pool(items, n, fn) {
  const results = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

module.exports = { ADAPTERS, fetchBoard, probe, slugCandidates, pool, htmlToText };
