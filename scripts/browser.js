#!/usr/bin/env node
'use strict';
// The always-on browser that browser-based sources (LinkedIn) drive.
//
//   node scripts/browser.js start    Launch your installed Chrome with its own profile in data/browser-profile/
//                                    and a debugging port on 127.0.0.1, so scripts can attach to it.
//   node scripts/browser.js status   Is it running?
//
// It is a separate Chrome window from your everyday browser: sign in to sites there once and the session
// stays in data/browser-profile/ (gitignored, never committed). Close the window to stop it.
// Settings: CHROME_PATH (if Chrome isn't found), BROWSER_PORT (default 9222).

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const store = require('../lib/store');

const PORT = Number(process.env.BROWSER_PORT || 9222);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const PROFILE = path.join(store.DATA_DIR, 'browser-profile');

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

async function running() {
  try {
    const res = await fetch(`${ENDPOINT}/json/version`, { signal: AbortSignal.timeout(2000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function start() {
  const info = await running();
  if (info) { console.log(`Browser already running on ${ENDPOINT} (${info.Browser}).`); return; }
  const exe = chromePath();
  if (!exe) { console.error('Chrome not found. Install Google Chrome or set CHROME_PATH.'); process.exit(1); }
  fs.mkdirSync(PROFILE, { recursive: true });
  const child = spawn(exe, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    const ok = await running();
    if (ok) { console.log(`Browser started on ${ENDPOINT} (${ok.Browser}). Profile: ${PROFILE}`); return; }
  }
  console.error('Chrome started but the debugging port did not answer. Is another Chrome already using this profile?');
  process.exit(1);
}

async function status() {
  const info = await running();
  console.log(info ? `Running on ${ENDPOINT} (${info.Browser}).` : `Not running. Start it with: npm run browser`);
  process.exit(info ? 0 : 2);
}

module.exports = { ENDPOINT, PORT, running };

if (require.main === module) {
  const cmd = process.argv[2] || 'start';
  (cmd === 'start' ? start() : cmd === 'status' ? status() : Promise.reject(new Error('Usage: node scripts/browser.js <start|status>')))
    .catch((err) => { console.error(err.message || err); process.exit(1); });
}
