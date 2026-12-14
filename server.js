#!/usr/bin/env node
'use strict';
// Local dashboard server. No dependencies: `npm start` (or `node server.js`), then open http://localhost:4321
// Reads data/jobs.json on every request, so jobs added by agents show up without a restart.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const store = require('./lib/store');

const PORT = Number(process.env.PORT) || 4321;
const HOST = '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 1e6) { reject(new Error('body too large')); req.destroy(); }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function serveStatic(pathname, res) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.resolve(PUBLIC_DIR, rel);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return sendJson(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    // Only answer requests addressed to localhost (guards against DNS-rebinding tricks).
    const host = (req.headers.host || '').split(':')[0];
    if (!['localhost', '127.0.0.1'].includes(host)) return sendJson(res, 403, { error: 'forbidden host' });

    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/api/jobs' && req.method === 'GET') {
      return sendJson(res, 200, { jobs: store.load() });
    }

    // Founder-email template: email-template.md (local, gitignored), else the committed example.
    // First line "Subject: ..."; the rest is the body with {{ROLE}}, {{COMPANY}} and {{PITCH}} placeholders.
    if (url.pathname === '/api/email-template' && req.method === 'GET') {
      const file = ['email-template.md', 'email-template.example.md'].map((f) => path.join(__dirname, f)).find((f) => fs.existsSync(f));
      if (!file) return sendJson(res, 404, { error: 'no email template' });
      const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
      const m = raw.match(/^Subject:\s*(.*)\n+/i);
      return sendJson(res, 200, { subject: m ? m[1].trim() : '', body: (m ? raw.slice(m[0].length) : raw).trim(), example: file.endsWith('.example.md') });
    }

    const m = url.pathname.match(/^\/api\/jobs\/([\w-]+)$/);
    if (m && req.method === 'PATCH') {
      const patch = JSON.parse((await readBody(req)) || '{}');
      const job = store.updateJob(m[1], patch);
      return job ? sendJson(res, 200, { job }) : sendJson(res, 404, { error: 'job not found' });
    }

    if (req.method === 'GET') return serveStatic(url.pathname, res);
    sendJson(res, 405, { error: 'method not allowed' });
  } catch (err) {
    const badInput = err instanceof SyntaxError || /^invalid/.test(err.message);
    sendJson(res, badInput ? 400 : 500, { error: err.message });
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is busy. The dashboard is probably already running: http://localhost:${PORT}`);
    process.exit(0);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  const link = `http://localhost:${PORT}`;
  console.log(`Job dashboard running at ${link}  (data: ${store.DATA_FILE})`);
  if (process.argv.includes('--open')) {
    const cmd = process.platform === 'win32' ? `start "" "${link}"` : process.platform === 'darwin' ? `open ${link}` : `xdg-open ${link}`;
    exec(cmd);
  }
});
