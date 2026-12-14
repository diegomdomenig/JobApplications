'use strict';

const TABS = [
  { key: 'new', label: 'To review' },
  { key: 'applied', label: 'Applied' },
  { key: 'passed', label: 'Passed' },
];

const state = {
  jobs: [],
  tab: 'new',
  sort: localStorage.getItem('sort') === 'newest' ? 'newest' : 'score',
  emailOnly: localStorage.getItem('emailOnly') === '1',
  template: null,
  query: '',
  selectedId: null,
  undo: [],
  busy: false,
  signature: '',
  firstLoad: true,
};

const opened = new Set(JSON.parse(localStorage.getItem('openedJobs') || '[]'));

const $ = (sel) => document.querySelector(sel);
const els = {
  list: $('#list'), tabs: $('#tabs'), stats: $('#stats'), search: $('#search'),
  greeting: $('#greeting'), subline: $('#subline'), offline: $('#offline'), toast: $('#toast'),
};

const ICONS = {
  check: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  external: '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  mail: '<svg viewBox="0 0 24 24" width="15" height="15"><rect x="3.5" y="5.5" width="17" height="13" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M4.5 7l7.5 6 7.5-6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/* ---------- helpers ---------- */

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function safeUrl(u) {
  try { const url = new URL(u); return ['http:', 'https:'].includes(url.protocol) ? url.href : '#'; } catch { return '#'; }
}

function hue(s) {
  let h = 7;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

function timeAgo(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  const mins = (Date.now() - d) / 60000;
  if (mins < 1) return 'just now';
  if (mins < 60) return `${Math.floor(mins)}m ago`;
  const hrs = mins / 60;
  if (hrs < 24) return `${Math.floor(hrs)}h ago`;
  const days = hrs / 24;
  if (days < 2) return 'yesterday';
  if (days < 7) return `${Math.floor(days)}d ago`;
  if (days < 35) return `${Math.floor(days / 7)}w ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const statusOf = (j) => (j.status === 'applied' || j.status === 'passed' ? j.status : 'new');

/* ---------- data ---------- */

async function refresh() {
  if (state.busy) return;
  try {
    const res = await fetch('/api/jobs', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.statusText);
    const { jobs } = await res.json();
    els.offline.hidden = true;
    const sig = JSON.stringify(jobs);
    if (sig !== state.signature) {
      const known = new Set(state.jobs.map((j) => j.id));
      state.signature = sig;
      state.jobs = jobs;
      render(state.firstLoad ? null : new Set(jobs.filter((j) => !known.has(j.id)).map((j) => j.id)));
    }
    state.firstLoad = false;
  } catch {
    els.offline.hidden = false;
  }
}

async function patchJob(id, body) {
  const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return (await res.json()).job;
}

function visibleJobs(tab = state.tab) {
  const q = state.query.trim().toLowerCase();
  const list = state.jobs.filter((j) => statusOf(j) === tab && (!state.emailOnly || j.pitch));
  const filtered = q
    ? list.filter((j) => [j.title, j.company, j.location, j.description, j.source, j.pitch, ...(j.tags || [])].join(' ').toLowerCase().includes(q))
    : list;
  const newest = (a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')) ||
    String(b.postedAt || '').localeCompare(String(a.postedAt || ''));
  const score = (j) => (typeof j.score === 'number' ? j.score : -1);
  if (tab !== 'new') return filtered.sort((a, b) => String(b.decidedAt || '').localeCompare(String(a.decidedAt || '')));
  if (state.sort === 'score') return filtered.sort((a, b) => score(b) - score(a) || newest(a, b));
  return filtered.sort(newest);
}

function scoreClass(s) {
  return s >= 8 ? 'top' : s >= 6.5 ? 'good' : s >= 5 ? 'ok' : 'low';
}

/* ---------- founder email ---------- */

async function loadTemplate() {
  try {
    const res = await fetch('/api/email-template', { cache: 'no-store' });
    const t = res.ok ? await res.json() : null;
    const changed = JSON.stringify(t) !== JSON.stringify(state.template);
    state.template = t;
    if (changed && !state.firstLoad) render();
  } catch {}
}

// Fill the template for one job. Returns plain text and HTML; the HTML keeps [text](url) as a real link when pasted into Gmail.
function buildEmail(j) {
  const body = state.template.body
    .replaceAll('{{ROLE}}', j.title || '')
    .replaceAll('{{COMPANY}}', j.company || '')
    .replaceAll('{{PITCH}}', j.pitch || '');
  const link = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  const text = body.replace(link, '$1: $2');
  const inline = (s) => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`);
  const html = body.split(/\n{2,}/).map((p) => `<p>${p.split('\n').map(inline).join('<br>')}</p>`).join('');
  return { text, html: `<div>${html}</div>` };
}

async function copyEmail(id) {
  const job = state.jobs.find((j) => j.id === id);
  if (!job?.pitch || !state.template) return;
  const { text, html } = buildEmail(job);
  try {
    if (window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })]);
    } else {
      await navigator.clipboard.writeText(text);
    }
    toast(`Email for ${job.company} copied${state.template.subject ? ` · Subject: ${state.template.subject}` : ''}`, 'email');
  } catch (err) {
    toast(`Couldn't copy: ${err.message}`, 'error');
  }
}

/* ---------- rendering ---------- */

function render(newIds) {
  const counts = Object.fromEntries(TABS.map((t) => [t.key, state.jobs.filter((j) => statusOf(j) === t.key).length]));
  const weekAgo = Date.now() - 7 * 864e5;
  const appliedWeek = state.jobs.filter((j) => statusOf(j) === 'applied' && Date.parse(j.decidedAt) > weekAgo).length;

  // header stats
  els.stats.innerHTML = `
    <div class="stat good"><b>${appliedWeek}</b> applied this week</div>
    <div class="stat"><b>${counts.applied}</b> total applied</div>`;

  // greeting
  const h = new Date().getHours();
  els.greeting.textContent = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  els.subline.textContent =
    counts.new === 0 ? 'Nothing waiting for you right now.'
    : counts.new === 1 ? '1 new job waiting for a decision.'
    : `${counts.new} new jobs waiting for a decision.`;

  // tabs
  history.replaceState(null, '', state.tab === 'new' ? location.pathname : `#${state.tab}`);
  els.tabs.innerHTML = TABS.map((t) => `
    <button class="tab ${t.key === state.tab ? 'active' : ''}" role="tab" aria-selected="${t.key === state.tab}" data-tab="${t.key}">
      ${t.label}<span class="count">${counts[t.key]}</span>
    </button>`).join('');

  // sort toggle (only meaningful for the review tab)
  document.querySelectorAll('#sort [data-sort]').forEach((b) => b.classList.toggle('active', b.dataset.sort === state.sort));
  document.getElementById('sort').hidden = state.tab !== 'new';
  const emailToggle = document.getElementById('email-only');
  emailToggle.classList.toggle('active', state.emailOnly);
  emailToggle.setAttribute('aria-pressed', state.emailOnly);
  emailToggle.querySelector('.count').textContent = state.jobs.filter((j) => j.pitch && statusOf(j) === state.tab).length;

  // list
  const jobs = visibleJobs();
  if (!jobs.some((j) => j.id === state.selectedId)) state.selectedId = jobs[0]?.id ?? null;

  if (!jobs.length) {
    els.list.innerHTML = emptyState(counts);
    return;
  }
  els.list.innerHTML = jobs.map((j) => card(j, newIds?.has(j.id))).join('');
}

function emptyState(counts) {
  if (state.query) return `<div class="empty"><div class="big">🔍</div><h2>No matches</h2><p>Nothing in this tab matches “${esc(state.query)}”.</p></div>`;
  if (state.emailOnly) return `<div class="empty"><div class="big">✉️</div><h2>No founder emails here</h2><p>No job in this tab has a founder email drafted. Turn off the Founder email filter to see everything.</p></div>`;
  if (state.tab === 'new') {
    return counts.applied + counts.passed > 0
      ? `<div class="empty"><div class="big">🎉</div><h2>Inbox zero</h2><p>You've been through every job. Run <code>/find-jobs</code> in Claude Code to pull in fresh postings.</p></div>`
      : `<div class="empty"><div class="big">🧭</div><h2>No jobs yet</h2><p>Fill in <code>job-preferences.md</code>, then run <code>/find-jobs</code> in Claude Code. New postings will show up here on their own.</p></div>`;
  }
  if (state.tab === 'applied') return `<div class="empty"><div class="big">🚀</div><h2>No applications yet</h2><p>Jobs you mark as applied will collect here.</p></div>`;
  return `<div class="empty"><div class="big">🗂️</div><h2>Nothing passed</h2><p>Jobs you skip land here, so agents know not to suggest them again.</p></div>`;
}

function card(j, isNew) {
  const status = statusOf(j);
  const url = safeUrl(j.url);
  const initial = esc((j.company || '?').trim().charAt(0).toUpperCase());

  const meta = [`<span class="company">${esc(j.company)}</span>`];
  if (j.location) meta.push(esc(j.location));
  if (j.source) meta.push(esc(j.source));
  if (j.postedAt) meta.push(`posted ${esc(timeAgo(j.postedAt))}`);
  else if (status === 'new' && j.addedAt) meta.push(`found ${esc(timeAgo(j.addedAt))}`);

  let badge = '';
  if (status === 'applied') badge = `<span class="badge applied">Applied ${esc(timeAgo(j.decidedAt))}</span>`;
  else if (status === 'passed') badge = `<span class="badge passed">Passed ${esc(timeAgo(j.decidedAt))}</span>`;
  else if (opened.has(j.id)) badge = `<span class="badge opened">Opened</span>`;

  const hasScore = typeof j.score === 'number';
  const scoreTip = hasScore ? `Fit ${j.fit}/10 · Interest ${j.interest}/10${j.scoreNote ? ' — ' + j.scoreNote : ''}` : '';
  const scorePill = hasScore
    ? `<span class="score ${scoreClass(j.score)}" title="${esc(scoreTip)}">${j.score.toFixed(1)}</span>`
    : '';

  const tags = [];
  if (hasScore) tags.push(`<span class="tag subscores" title="${esc(scoreTip)}">Fit <b>${esc(j.fit)}</b> · Interest <b>${esc(j.interest)}</b></span>`);
  if (j.salary) tags.push(`<span class="tag salary">${esc(j.salary)}</span>`);
  for (const t of j.tags || []) tags.push(`<span class="tag">${esc(t)}</span>`);

  const email = j.pitch && state.template
    ? `<button class="btn subtle email" data-action="email" title="Copy founder email (E)">${ICONS.mail} Copy email</button>`
    : '';
  const open = `<a class="btn subtle" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-action="open" title="Open posting (O)">${ICONS.external} Open</a>`;
  const actions =
    status === 'new'
      ? `${email}${open}
         <button class="btn pass icon" data-action="passed" title="Pass (X)" aria-label="Pass">${ICONS.x}</button>
         <button class="btn apply" data-action="applied" title="I applied (A)">${ICONS.check} Applied</button>`
      : `${email}${open}
         <button class="btn subtle" data-action="new" title="Move back to To review">${ICONS.back} Move back</button>`;

  return `
    <article class="card ${j.id === state.selectedId ? 'selected' : ''} ${isNew ? 'enter' : ''}" data-id="${esc(j.id)}">
      <div class="avatar" style="--h:${hue(j.company || '')}">${initial}</div>
      <div class="body">
        <div class="title-row">${scorePill}<h3 class="title">${esc(j.title)}</h3>${badge}</div>
        <div class="meta">${meta.join('<span class="sep">·</span>')}</div>
        ${j.description ? `<p class="desc">${esc(j.description)}</p>` : ''}
        ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
        ${j.scoreNote ? `<p class="score-note">${esc(j.scoreNote)}</p>` : ''}
        ${j.pitch ? `<p class="pitch" title="The tailored sentence in this job's founder email">${ICONS.mail}<span>${esc(j.pitch)}</span></p>` : ''}
      </div>
      <div class="actions">${actions}</div>
    </article>`;
}

function select(id, scroll) {
  state.selectedId = id;
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('selected', c.dataset.id === id));
  if (scroll) document.querySelector(`.card[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/* ---------- actions ---------- */

async function setStatus(id, status, { recordUndo = true } = {}) {
  const job = state.jobs.find((j) => j.id === id);
  if (!job || statusOf(job) === status || state.busy) return;
  const prev = statusOf(job);

  const list = visibleJobs();
  const idx = list.findIndex((j) => j.id === id);
  const next = list[idx + 1] || list[idx - 1];

  const el = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  state.busy = true;
  el?.classList.add(status === 'applied' ? 'out-right' : status === 'passed' ? 'out-left' : 'out-up');

  try {
    const [updated] = await Promise.all([patchJob(id, { status }), wait(el ? 240 : 0)]);
    Object.assign(job, updated);
    state.signature = JSON.stringify(state.jobs);
  } catch (err) {
    el?.classList.remove('out-right', 'out-left', 'out-up');
    state.busy = false;
    toast(`Couldn't save: ${err.message}`, 'error');
    return;
  }
  state.busy = false;

  if (next) state.selectedId = next.id;
  render();

  if (recordUndo) {
    state.undo.push({ id, prev });
    const verb = status === 'applied' ? 'Marked as applied' : status === 'passed' ? 'Passed on' : 'Moved back to review';
    toast(`${verb}: ${job.title} at ${job.company}`, status, true);
  }
}

async function undo() {
  const last = state.undo.pop();
  if (!last) return;
  await setStatus(last.id, last.prev, { recordUndo: false });
  const job = state.jobs.find((j) => j.id === last.id);
  if (job) {
    state.tab = statusOf(job);
    state.selectedId = job.id;
    render();
    select(job.id, true);
  }
  hideToast();
}

function markOpened(id) {
  opened.add(id);
  localStorage.setItem('openedJobs', JSON.stringify([...opened]));
  setTimeout(render, 50);
}

function openJob(id) {
  const job = state.jobs.find((j) => j.id === id);
  if (!job) return;
  const url = safeUrl(job.url);
  if (url !== '#') window.open(url, '_blank', 'noopener');
  markOpened(id);
}

/* ---------- toast ---------- */

let toastTimer;
function toast(message, kind = 'applied', withUndo = false) {
  clearTimeout(toastTimer);
  els.toast.className = `toast ${kind === 'error' ? 'error' : ''}`;
  els.toast.innerHTML = `<span class="dot ${esc(kind)}"></span><span>${esc(message)}</span>${withUndo ? '<button data-undo>Undo</button>' : ''}`;
  els.toast.hidden = false;
  toastTimer = setTimeout(hideToast, 5000);
}
function hideToast() { els.toast.hidden = true; }

/* ---------- events ---------- */

els.tabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tab]');
  if (!btn) return;
  state.tab = btn.dataset.tab;
  state.selectedId = null;
  render();
});

els.list.addEventListener('click', (e) => {
  const cardEl = e.target.closest('.card');
  if (!cardEl) return;
  const id = cardEl.dataset.id;
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'open') return markOpened(id);
  if (action === 'email') return copyEmail(id);
  if (action) return setStatus(id, action);
  select(id);
});

els.toast.addEventListener('click', (e) => { if (e.target.closest('[data-undo]')) undo(); });

function setSort(sort) {
  state.sort = sort;
  localStorage.setItem('sort', sort);
  state.selectedId = null;
  render();
}
document.getElementById('sort').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sort]');
  if (b) setSort(b.dataset.sort);
});

document.getElementById('email-only').addEventListener('click', () => {
  state.emailOnly = !state.emailOnly;
  localStorage.setItem('emailOnly', state.emailOnly ? '1' : '0');
  state.selectedId = null;
  render();
});

els.search.addEventListener('input', () => { state.query = els.search.value; render(); });

document.addEventListener('keydown', (e) => {
  if (e.target === els.search) {
    if (e.key === 'Escape') { els.search.value = ''; state.query = ''; els.search.blur(); render(); }
    if (e.key === 'Enter') els.search.blur();
    return;
  }
  if (e.metaKey || e.altKey || (e.ctrlKey && e.key.toLowerCase() !== 'z')) return;

  const jobs = visibleJobs();
  const idx = jobs.findIndex((j) => j.id === state.selectedId);
  const key = e.key.toLowerCase();

  if (key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); if (jobs[idx + 1]) select(jobs[idx + 1].id, true); }
  else if (key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); if (jobs[idx - 1]) select(jobs[idx - 1].id, true); }
  else if ((key === 'o' || e.key === 'Enter') && state.selectedId) openJob(state.selectedId);
  else if (key === 'e' && state.selectedId) copyEmail(state.selectedId);
  else if (key === 'a' && state.selectedId && state.tab === 'new') setStatus(state.selectedId, 'applied');
  else if ((key === 'x' || key === 'p') && state.selectedId && state.tab === 'new') setStatus(state.selectedId, 'passed');
  else if (key === 'u' || (e.ctrlKey && key === 'z')) { e.preventDefault(); undo(); }
  else if (e.key === '/') { e.preventDefault(); els.search.focus(); }
  else if (key === 's' && state.tab === 'new') setSort(state.sort === 'score' ? 'newest' : 'score');
  else if (['1', '2', '3'].includes(e.key)) { state.tab = TABS[Number(e.key) - 1].key; state.selectedId = null; render(); }
});

// Remember the tab in the URL (#applied, #passed) so it survives a reload.
const hashTab = location.hash.slice(1);
if (TABS.some((t) => t.key === hashTab)) state.tab = hashTab;

// Pick up jobs that agents add while the page is open.
window.addEventListener('focus', () => { refresh(); loadTemplate(); });
setInterval(refresh, 8000);
loadTemplate().then(refresh);
