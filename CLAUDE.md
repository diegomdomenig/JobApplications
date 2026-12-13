# Job Applications

A local, single-user job-hunt dashboard. Agents find jobs and add them, and the user reviews them in the dashboard and marks each one Applied or Passed.

- `data/jobs.json`: all jobs (a JSON array). Status is one of `new`, `applied` or `passed`. Change it only through `scripts/jobs.js` or the dashboard, never by hand.
- `job-preferences.md`: what kinds of jobs to look for. The user owns this file. It is gitignored; `job-preferences.example.md` is the committed template.
- `.claude/skills/find-jobs/SKILL.md`: how to search for jobs and add them (`/find-jobs`).
- `scripts/jobs.js`: CLI with `seen`, `add <file.json>` and `stats`.
- `server.js` + `lib/store.js` + `public/`: zero-dependency Node server and dashboard on http://localhost:4321 (`npm start`).

The GitHub repo is public. Personal data stays local and gitignored: `data/`, `job-preferences.md`, and any resume. Never commit those or force-add them.

No npm dependencies. Keep it that way unless there's a strong reason.
