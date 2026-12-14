#!/usr/bin/env node
'use strict';
// LinkedIn jobs, read through the always-on browser (scripts/browser.js) while signed in to your own account.
//
//   node scripts/linkedin.js login                 Open the LinkedIn sign-in page in the always-on browser and wait
//                                                  until you've signed in by hand.
//   node scripts/linkedin.js check                 Exit 0 if signed in, 2 if not (or the browser isn't running).
//   node scripts/linkedin.js search [options]      Run the searches in search-filters.json "linkedin", open each new
//                                                  matching job, and write candidate chunks to data/scan/<stamp>-linkedin/
//                                                  in the same format as scripts/scan.js, for the scoring agents.
//     --query "..."   one search instead of the configured plan (with --location <key|name|geoId>, default nyc)
//     --collection n  one LinkedIn collection instead, e.g. recommended
//     --max N         open at most N job pages this run
//     --pages N       result pages per search (25 jobs each)
//     --dry           list matching jobs from the result pages without opening them
//     --fresh         search again even if jobs queued by an interrupted run are still waiting
//
// It reads only. It never clicks Apply, messages anyone, or changes anything on your account.
// It paces itself like a person browsing (randomized pauses, daily page-load cap in data/linkedin/state.json)
// and stops at once on a sign-in wall, security check or CAPTCHA: solve it yourself in the window, then rerun.
// If a run is interrupted, the jobs it queued are kept in data/linkedin/state.json and the next run opens them first.
// When something unexpected happens (LinkedIn changed its pages, a selector stopped matching, a crash), it saves a
// screenshot, the page HTML and the error to data/linkedin/debug/<stamp>/ and exits 5, so an agent can repair the
// page readers below (see .claude/skills/find-jobs/agents/linkedin-medic.md).
// Exit codes: 0 ok, 2 not signed in / browser not running, 3 stopped by a LinkedIn check, 4 daily cap reached,
// 5 script broke (diagnostics saved).

const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const registry = require('../lib/companies');
const { htmlToText } = require('../lib/ats');
const { loadFilters, titleFilter, locationFilter, companyFilter } = require('../lib/filters');
const { ENDPOINT, running } = require('./browser');

const STATE_FILE = path.join(store.DATA_DIR, 'linkedin', 'state.json');
const DEBUG_DIR = path.join(store.DATA_DIR, 'linkedin', 'debug');
// The real settings live in the "linkedin" section of search-filters(.example).json:
//   locations   { key: { name, geoId } }. LinkedIn's search ignores free-text locations; it needs the numeric
//               geoId (pick the place in LinkedIn's own search box and read geoId from the URL).
//   searches    [{ query, in: [location keys], pages }]. Queries can be plain English ("founding engineer at a
//               seed stage startup"): LinkedIn's AI search understands them, which is the best way to reach startups.
//   collections ["recommended", ...]: LinkedIn's own lists (jobs/collections/<name>/), e.g. "Top job picks for you".
const DEFAULTS = {
  locations: { nyc: { name: 'New York, NY', geoId: '102571732' } },
  searches: [{ query: 'software engineer', in: ['nyc'] }],
  collections: [],
  collectionPages: 2,
  postedWithinDays: 7,
  pagesPerSearch: 2,
  maxJobViewsPerRun: 120,
  maxPageLoadsPerDay: 300,
  delaySeconds: [4, 9],
  breakEvery: 40, // page loads between longer pauses
  breakSeconds: [60, 180],
};

class Stop extends Error {
  constructor(message, code) { super(message); this.code = code; }
}
class Broken extends Error {}

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? process.argv[i + 1] : fallback;
}
const flag = (name) => process.argv.includes('--' + name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);

/* ---------- state: daily page-load budget and job ids already opened ---------- */

function loadState() {
  const s = store.readJson(STATE_FILE, {});
  if (s.day !== today()) { s.day = today(); s.pageLoads = 0; }
  s.visited = s.visited || {};
  return s;
}
function saveState(s) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  // Forget opened job ids after 60 days so the file doesn't grow forever.
  const cutoff = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  for (const [id, day] of Object.entries(s.visited)) if (day < cutoff) delete s.visited[id];
  store.writeJson(STATE_FILE, s);
}

/* ---------- browser ---------- */

async function connect() {
  if (!(await running())) throw new Stop('The always-on browser is not running. Start it with: npm run browser', 2);
  let chromium;
  try { ({ chromium } = require('playwright-core')); } catch {
    throw new Stop('playwright-core is not installed. Run: npm install', 2);
  }
  const browser = await chromium.connectOverCDP(ENDPOINT);
  const context = browser.contexts()[0];
  return { browser, context };
}

// Any sign of a wall or a check: stop and hand control back to the person.
async function guard(page) {
  const url = page.url();
  if (/\/(login|uas\/login|authwall|signup)\b/.test(url)) throw new Stop('LinkedIn is asking you to sign in. Run: node scripts/linkedin.js login', 2);
  if (/\/checkpoint\//.test(url)) throw new Stop('LinkedIn showed a security check. Complete it in the browser window, then rerun.', 3);
  const challenged = await page.evaluate(() => {
    const t = (document.body && document.body.innerText || '').slice(0, 3000).toLowerCase();
    // LinkedIn loads an invisible reCAPTCHA v3 badge on ordinary pages; only a visible, challenge-sized frame counts.
    const shown = (el) => {
      if (el.closest('.grecaptcha-badge')) return false;
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width >= 200 && r.height >= 150 && st.visibility !== 'hidden' && st.display !== 'none';
    };
    const frames = [...document.querySelectorAll('iframe[src*="captcha" i], iframe[title*="captcha" i], iframe[src*="arkoselabs"], iframe[src*="funcaptcha"], #captcha-internal')];
    return frames.some(shown) ||
      t.includes("let's do a quick security check") || t.includes('unusual activity');
  }).catch(() => false);
  if (challenged) throw new Stop('LinkedIn showed a security check. Complete it in the browser window, then rerun.', 3);
}

// Evidence for whoever repairs the script: screenshot, HTML, URL and error.
async function saveDebug(page, reason, extra) {
  const dir = path.join(DEBUG_DIR, new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, 'screenshot.png') }).catch(() => {});
  const html = await page.content().catch(() => '');
  if (html) fs.writeFileSync(path.join(dir, 'page.html'), html);
  store.writeJson(path.join(dir, 'info.json'), { at: new Date().toISOString(), url: page.url(), reason, ...extra });
  return dir;
}

function makeNavigator(page, state, cfg) {
  const [lo, hi] = cfg.delaySeconds;
  let first = true;
  let sinceBreak = 0;
  return async function go(url) {
    if (state.pageLoads >= cfg.maxPageLoadsPerDay) throw new Stop(`Daily cap of ${cfg.maxPageLoadsPerDay} LinkedIn page loads reached; queued jobs are kept for the next run.`, 4);
    if (!first) await sleep((lo + Math.random() * (hi - lo)) * 1000);
    if (cfg.breakEvery && ++sinceBreak >= cfg.breakEvery) {
      sinceBreak = 0;
      const [blo, bhi] = cfg.breakSeconds || [60, 180];
      await sleep((blo + Math.random() * (bhi - blo)) * 1000);
    }
    first = false;
    state.pageLoads++;
    saveState(state);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await sleep(1500 + Math.random() * 1500);
    await guard(page);
  };
}

async function signedIn(page) {
  await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await sleep(1500);
  return !/\/(login|uas\/login|authwall|signup|checkpoint)\b/.test(page.url()) && /linkedin\.com\/(feed|jobs|in\/)/.test(page.url());
}

/* ---------- page readers (run inside the page) ---------- */

async function readResultCards(page) {
  // The result list loads cards as you scroll it; scroll its container to the bottom in steps.
  await page.waitForSelector('[componentkey^="job-card-component-ref-"], [data-occludable-job-id], [data-job-id]', { timeout: 20000 }).catch(() => null);
  await page.evaluate(async () => {
    const card = document.querySelector('[componentkey^="job-card-component-ref-"], [data-occludable-job-id], [data-job-id]');
    let box = card && card.parentElement;
    while (box && box !== document.body && !(box.scrollHeight > box.clientHeight + 20 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    const target = box && box !== document.body ? box : document.scrollingElement;
    for (let i = 0; i < 15; i++) {
      target.scrollBy(0, 400);
      await new Promise((r) => setTimeout(r, 250 + Math.random() * 250));
    }
  });
  return page.evaluate(() => {
    const out = [];
    const seen = new Set();
    const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
    // Layout as of Dec 2026 (/jobs/search-results/): each card has componentkey="job-card-component-ref-<jobId>";
    // its <p> elements are title, company, location in order (the visible copy is the aria-hidden span).
    for (const el of document.querySelectorAll('[componentkey^="job-card-component-ref-"]')) {
      const id = el.getAttribute('componentkey').replace('job-card-component-ref-', '');
      if (!/^\d+$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      const ps = [...el.querySelectorAll('p')].map((p) => {
        const visible = p.querySelector(':scope > span[aria-hidden="true"]');
        return clean(visible ? visible.textContent : p.textContent);
      }).filter(Boolean);
      const posted = [...el.querySelectorAll('span')].map((x) => clean(x.textContent)).find((t) => /^posted\s/i.test(t));
      out.push({ id, title: clean(ps[0]).replace(/\s*\(verified job\)$/i, ''), company: ps[1], location: ps[2], posted });
    }
    // Older layout (/jobs/search/), kept as a fallback.
    for (const el of document.querySelectorAll('[data-occludable-job-id], [data-job-id]')) {
      const id = el.getAttribute('data-occludable-job-id') || el.getAttribute('data-job-id');
      if (!id || seen.has(id) || !/^\d+$/.test(id)) continue;
      seen.add(id);
      const link = el.querySelector('a[href*="/jobs/view/"]');
      const strong = link && link.querySelector('strong');
      const title = clean((strong && strong.textContent) || (link && link.getAttribute('aria-label')) || (link && link.textContent)).replace(/\s+with verification$/i, '');
      const sub = el.querySelector('.artdeco-entity-lockup__subtitle');
      const cap = el.querySelector('.artdeco-entity-lockup__caption');
      out.push({ id, title, company: clean(sub && sub.textContent), location: clean(cap && cap.textContent) });
    }
    return out;
  });
}

async function readJobPage(page) {
  await page.waitForSelector('[data-testid="expandable-text-box"], #job-details, .jobs-description__content', { timeout: 20000 }).catch(() => null);
  return page.evaluate(() => {
    const clean = (t) => String(t || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    const textOf = (el) => clean(el ? el.innerText || el.textContent : '');
    const q = (...sels) => { for (const s of sels) { const el = document.querySelector(s); if (el && textOf(el)) return el; } return null; };
    const main = document.querySelector('main') || document.body;

    // Title and company: the page title is "Job title | Company | LinkedIn" (layout as of Dec 2026, no <h1>).
    let title = '';
    let company = '';
    const parts = document.title.replace(/^\(\d+\)\s*/, '').split(' | ');
    if (parts.length >= 3 && /linkedin/i.test(parts[parts.length - 1])) {
      company = parts[parts.length - 2].trim();
      title = parts.slice(0, -2).join(' | ').trim();
    }
    title = title || textOf(q('.job-details-jobs-unified-top-card__job-title h1', '.jobs-unified-top-card__job-title', 'h1'));
    if (!company) {
      const a = [...main.querySelectorAll('a[href*="/company/"]')].find((x) => textOf(x));
      company = textOf(a);
    }

    // "New York, NY · Reposted 3 days ago · Over 100 people clicked apply"
    const metaEl = [...main.querySelectorAll('p')].find((p) => /·/.test(p.textContent) && /\bago\b/.test(p.textContent)) ||
      q('.job-details-jobs-unified-top-card__tertiary-description-container', '.jobs-unified-top-card__primary-description');
    const meta = textOf(metaEl).replace(/\s*·\s*/g, ' · ');

    // Description: the expandable text box under the "About the job" heading.
    let descEl = null;
    const heading = [...main.querySelectorAll('h2')].find((h) => /about the job/i.test(h.textContent));
    for (let box = heading; box && box !== main && !descEl; box = box.parentElement) descEl = box.querySelector('[data-testid="expandable-text-box"]');
    descEl = descEl || q('#job-details', '.jobs-description__content', '.jobs-box__html-content', '[data-testid="expandable-text-box"]');
    const description = textOf(descEl);

    const salary = (textOf(metaEl && metaEl.parentElement && metaEl.parentElement.parentElement).match(/\$[\d,.]+K?(?:\/(?:yr|hr))?\s*[-–]\s*\$[\d,.]+K?(?:\/(?:yr|hr))?/) || [])[0];

    // External apply link: LinkedIn wraps it as /safety/go/?url=<encoded>. Older pages embedded companyApplyUrl.
    let applyUrl;
    const go = main.querySelector('a[href*="/safety/go/"]');
    if (go) { try { applyUrl = new URL(go.href).searchParams.get('url') || undefined; } catch {} }
    if (!applyUrl) {
      const m = document.documentElement.innerHTML.match(/companyApplyUrl(?:&quot;|")\s*:\s*(?:&quot;|")(.*?)(?:&quot;|")/);
      if (m) applyUrl = m[1].replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
    }
    const easyApply = [...main.querySelectorAll('button, a')].some((b) => /^\s*easy apply\s*$/i.test(b.textContent));
    const closed = /no longer accepting applications/i.test(main.textContent);
    return { title, company, meta, description, salary, applyUrl, easyApply, closed };
  });
}

/* ---------- helpers ---------- */

const ATS_URL = [
  [/(?:boards|job-boards)\.greenhouse\.io\/(?:embed\/job_app\?for=)?([a-z0-9_-]+)/i, 'greenhouse'],
  [/jobs\.ashbyhq\.com\/([a-z0-9_.%-]+)/i, 'ashby'],
  [/jobs\.lever\.co\/([a-z0-9_.-]+)/i, 'lever'],
];
function atsFromUrl(u) {
  for (const [re, type] of ATS_URL) {
    const m = String(u || '').match(re);
    if (m && !['embed', 'v1'].includes(m[1].toLowerCase())) return { type, slug: decodeURIComponent(m[1]) };
  }
  return null;
}

function cleanApplyUrl(u) {
  try {
    const url = new URL(u);
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|gh_src$|src$|source$|ref$|refid$|trk|lever-source|lever-origin)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch { return undefined; }
}

// "New York, NY · 3 days ago · Over 100 applicants" -> { location, postedAt }
function parseMeta(meta) {
  const parts = String(meta || '').split('·').map((s) => s.trim()).filter(Boolean);
  const out = {};
  for (const p of parts) {
    const m = p.match(/(?:reposted\s+)?(\d+)\s+(minute|hour|day|week|month)s?\s+ago/i);
    if (m) {
      const ms = { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[m[2].toLowerCase()];
      out.postedAt = new Date(Date.now() - Number(m[1]) * ms).toISOString().slice(0, 10);
    } else if (!out.location && !/applicant|people clicked|promoted|responses managed/i.test(p)) {
      out.location = p;
    }
  }
  return out;
}

function searchUrl(query, location, cfg, page) {
  const p = new URLSearchParams({ keywords: query, sortBy: 'DD' });
  if (location && location.geoId) p.set('geoId', String(location.geoId));
  if (cfg.postedWithinDays) p.set('f_TPR', `r${Math.round(cfg.postedWithinDays * 86400)}`);
  if (page) p.set('start', String(page * 25));
  return `https://www.linkedin.com/jobs/search-results/?${p}`;
}

function collectionUrl(name, page) {
  return `https://www.linkedin.com/jobs/collections/${encodeURIComponent(name)}/${page ? `?start=${page * 25}` : ''}`;
}

// --location accepts a location key ("nyc"), part of a configured name, or a raw geoId.
function pickLocations(cfg, want) {
  const all = Object.entries(cfg.locations || {}).map(([key, l]) => ({ key, ...l }));
  if (!want) return all;
  if (/^\d+$/.test(want)) return [{ key: want, name: want, geoId: want }];
  const w = want.toLowerCase();
  const hit = all.filter((l) => l.key.toLowerCase() === w || l.name.toLowerCase().includes(w));
  if (!hit.length) throw new Stop(`No configured location matches "${want}". Use a key from search-filters.json, or a geoId.`, 1);
  return hit;
}

// Every result page to read this run: [{ label, url(page), pages }].
function buildPlan(cfg) {
  const pagesArg = arg('pages');
  if (arg('query')) {
    return pickLocations(cfg, arg('location') || 'nyc').map((l) => ({
      label: `"${arg('query')}" in ${l.name}`, url: (p) => searchUrl(arg('query'), l, cfg, p), pages: Number(pagesArg || 1),
    }));
  }
  if (arg('collection')) {
    return [{ label: `collection ${arg('collection')}`, url: (p) => collectionUrl(arg('collection'), p), pages: Number(pagesArg || cfg.collectionPages) }];
  }
  const plan = [];
  for (const name of cfg.collections || []) {
    plan.push({ label: `collection ${name}`, url: (p) => collectionUrl(name, p), pages: Number(pagesArg || cfg.collectionPages) });
  }
  for (const s of cfg.searches || []) {
    const where = s.in ? s.in.map((k) => { const l = (cfg.locations || {})[k]; if (!l) throw new Stop(`Unknown location key "${k}" in linkedin.searches.`, 1); return { key: k, ...l }; }) : pickLocations(cfg);
    for (const l of where) plan.push({ label: `"${s.query}" in ${l.name}`, url: (p) => searchUrl(s.query, l, cfg, p), pages: Number(pagesArg || s.pages || cfg.pagesPerSearch) });
  }
  return plan;
}

// Writes candidates to data/scan/<stamp>-linkedin/chunk-NNN.json as each chunk fills, so a long run can be
// scored while it continues and nothing is lost if it stops. The last, partial chunk is written by flush().
function chunkWriter(f) {
  const size = Number(f.chunkSize || 20);
  let dir = null;
  let n = 0;
  let buf = [];
  const write = () => {
    if (!buf.length) return;
    if (!dir) {
      dir = path.join(store.DATA_DIR, 'scan', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '-linkedin');
      fs.mkdirSync(dir, { recursive: true });
    }
    const file = path.join(dir, `chunk-${String(++n).padStart(3, '0')}.json`);
    store.writeJson(file, buf);
    console.log(`  wrote ${file} (${buf.length})`);
    buf = [];
  };
  return {
    add(c) { buf.push(c); if (buf.length >= size) write(); },
    flush: write,
    count: () => n,
    dir: () => dir,
  };
}

/* ---------- commands ---------- */

async function login() {
  const { context } = await connect();
  const page = await context.newPage();
  if (await signedIn(page)) { console.log('Already signed in to LinkedIn in the always-on browser.'); return; }
  await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  console.log('Sign in to LinkedIn in the browser window (including any verification step). Waiting up to 10 minutes...');
  const deadline = Date.now() + 10 * 6e4;
  while (Date.now() < deadline) {
    await sleep(3000);
    if (/linkedin\.com\/(feed|jobs|in\/|mynetwork)/.test(page.url())) { console.log('Signed in. Session saved in data/browser-profile/.'); return; }
  }
  throw new Stop('Timed out waiting for sign-in.', 2);
}

async function check() {
  const { context } = await connect();
  const page = await context.newPage();
  try {
    const ok = await signedIn(page);
    console.log(ok ? 'Signed in to LinkedIn.' : 'Not signed in. Run: node scripts/linkedin.js login');
    if (!ok) process.exitCode = 2;
  } finally { await page.close().catch(() => {}); }
}

async function search() {
  const f = loadFilters();
  const cfg = { ...DEFAULTS, ...(f.linkedin || {}) };
  const titleOk = titleFilter(f);
  const locationOk = locationFilter(f);
  const companyOk = companyFilter(f);
  const plan = buildPlan(cfg);
  const maxViews = Number(arg('max', cfg.maxJobViewsPerRun));
  const dry = flag('dry');

  const state = loadState();
  const known = store.knownIndex();
  const { context } = await connect();
  const page = await context.newPage();
  const go = makeNavigator(page, state, cfg);

  const stats = { searches: 0, cards: 0, title: 0, location: 0, skipped: 0, known: 0, opened: 0, closed: 0, candidates: 0 };
  const queue = new Map(); // job id -> card
  const candidates = [];
  const companies = [];
  const out = chunkWriter(f);
  let stopped = null;
  let misreads = 0;
  const persistQueue = !arg('query') && !arg('collection') && !dry;
  const pending = (state.queue || []).filter((c) => !state.visited[c.id]);
  const resume = persistQueue && !flag('fresh') && pending.length > 0;
  if (resume) {
    for (const c of pending) queue.set(c.id, c);
    console.log(`Resuming: ${queue.size} job(s) queued by an earlier run (use --fresh to search again instead).`);
  }

  try {
    // 1. Result pages: collect job cards, filter by title/location, skip what we already know.
    if (!resume) {
      const views = plan.reduce((n, x) => n + x.pages, 0);
      console.log(`Plan: ${plan.length} searches/collections, up to ${views} result pages, then up to ${maxViews} job pages.`);
    }
    if (!resume) outer: for (const item of plan) {
      {
        for (let p = 0; p < item.pages; p++) {
          await go(item.url(p));
          stats.searches++;
          const cards = await readResultCards(page);
          stats.cards += cards.length;
          if (!cards.length) {
            const empty = await page.evaluate(() => /no matching jobs|no results found|we couldn.t find|no jobs found/i.test(document.body.innerText)).catch(() => false);
            if (!empty) throw new Broken('A result page showed no job cards and no "no results" message: the result-page reader (readResultCards) probably no longer matches LinkedIn\'s layout.');
            break;
          }
          if (cards.every((c) => !c.title)) throw new Broken('Result cards were found but none had a title: readResultCards needs new title selectors.');
          for (const c of cards) {
            if (queue.has(c.id) || state.visited[c.id]) continue;
            if (c.title && !titleOk(c.title)) { stats.title++; continue; }
            if (c.location && !locationOk(c.location)) { stats.location++; continue; }
            if (c.company && !companyOk(c.company)) { stats.skipped++; continue; }
            if (c.title && c.company && known.has({ url: `https://www.linkedin.com/jobs/view/${c.id}`, company: c.company, title: c.title })) { stats.known++; continue; }
            queue.set(c.id, c);
          }
          process.stderr.write(`\r  searches: ${stats.searches}, cards: ${stats.cards}, new matches: ${queue.size}   `);
          if (cards.length < 20) break; // last page of results
          if (!dry && queue.size >= maxViews * 2) break outer;
        }
      }
    }
    process.stderr.write('\n');
    if (persistQueue) { state.queue = [...queue.values()]; saveState(state); }

    if (dry) {
      for (const c of queue.values()) console.log(`  ${c.title} | ${c.company} | ${c.location} | https://www.linkedin.com/jobs/view/${c.id}/`);
      console.log(`${queue.size} new matching job(s) (dry run, nothing opened or saved).`);
      return;
    }

    // 2. Job pages: read the full posting and the company's own apply link.
    for (const c of queue.values()) {
      if (stats.opened >= maxViews) break;
      const linkedinUrl = `https://www.linkedin.com/jobs/view/${c.id}/`;
      await go(linkedinUrl);
      stats.opened++;
      state.visited[c.id] = today();
      const d = await readJobPage(page);
      if (d.closed) { stats.closed++; continue; }
      if (!d.title || !d.description) {
        if (++misreads >= 3) throw new Broken(`Three job pages in a row had no ${!d.title ? 'title' : 'description'}: readJobPage probably no longer matches LinkedIn\'s layout.`);
        continue;
      }
      misreads = 0;
      const meta = parseMeta(d.meta);
      const title = d.title || c.title;
      const company = d.company || c.company;
      const loc = meta.location || c.location;
      if (!title || !company) continue;
      if (!titleOk(title)) { stats.title++; continue; }
      if (!companyOk(company)) { stats.skipped++; continue; }
      const applyUrl = d.applyUrl && cleanApplyUrl(d.applyUrl);
      const cand = {
        company,
        title,
        location: loc || undefined,
        url: applyUrl || linkedinUrl,
        linkedinUrl,
        postedAt: meta.postedAt || parseMeta(c.posted).postedAt || (c.postedAt ? String(c.postedAt).slice(0, 10) : undefined),
        salary: d.salary || undefined,
        source: 'LinkedIn',
        companyVerified: true,
        easyApply: d.easyApply || undefined,
        text: htmlToText(d.description || '').slice(0, f.maxDescriptionChars || 3500),
      };
      if (known.has(cand) || known.has({ ...cand, url: linkedinUrl })) { stats.known++; continue; }
      candidates.push(cand);
      out.add(cand);
      stats.candidates++;
      const board = atsFromUrl(applyUrl);
      if (board) companies.push({ name: company, ats: { ...board, verified: true }, sources: ['LinkedIn'] });
      saveState(state);
    }
  } catch (err) {
    if (err instanceof Stop) {
      if (err.code === 3) err.message += ` Screenshot: ${await saveDebug(page, err.message)}`;
      stopped = err;
    } else {
      const dir = await saveDebug(page, err.message, { stack: String(err.stack || '').split('\n').slice(0, 8) });
      stopped = new Stop(`Script broke: ${err.message}\nDiagnostics: ${dir}\nQueued jobs are kept; rerun to resume after fixing.`, 5);
    }
  } finally {
    if (persistQueue && state.queue) state.queue = state.queue.filter((c) => !state.visited[c.id]);
    saveState(state);
    await page.close().catch(() => {});
  }

  // 3. Save what we got (even if a check stopped us part-way).
  if (companies.length) {
    const r = registry.addCompanies(companies);
    console.log(`Registry: ${r.added} new and ${r.merged} known compan${r.added + r.merged === 1 ? 'y' : 'ies'} with a job board, from apply links (scanned automatically from now on).`);
  }
  console.log(`LinkedIn: ${stats.searches} result page(s), ${stats.cards} cards, opened ${stats.opened} job(s). ` +
    `Dropped: title ${stats.title}, location ${stats.location}, agency/skip list ${stats.skipped}, already known ${stats.known}, closed ${stats.closed}. ` +
    `Page loads today: ${state.pageLoads}/${cfg.maxPageLoadsPerDay}.`);
  if (candidates.length) {
    out.flush();
    console.log(`New candidates: ${candidates.length}, in ${out.count()} chunk(s):`);
    console.log(`  ${out.dir()}`);
  } else {
    console.log('No new candidates.');
  }
  if (stopped) throw stopped;
}

module.exports = { connect, readResultCards, readJobPage, searchUrl, parseMeta, guard };

const cmd = process.argv[2];
const commands = { login, check, search };
if (require.main === module) (async () => {
  if (!commands[cmd]) {
    console.log('Usage: node scripts/linkedin.js <login | check | search [--query q] [--location l] [--max N] [--pages N] [--dry]>');
    process.exit(cmd ? 1 : 0);
  }
  await commands[cmd]();
  process.exit(process.exitCode || 0);
})().catch((err) => {
  console.error(err.message || err);
  process.exit(err instanceof Stop ? err.code : 1);
});
