# Job Applications

A local, single-user job-hunt dashboard. A swarm of agents and scripts finds jobs, scores them for fit and interest, and adds them. The user reviews them in the dashboard and marks each one Applied or Passed.

## Data (all in `data/`, gitignored)
- `jobs.json`: dashboard jobs. Status is one of `new`, `applied` or `passed`. Each job has `fit` and `interest` scores (0–10), and `score` = 0.6·fit + 0.4·interest.
- `rejected.json`: postings agents screened out, so scans never re-surface them.
- `companies.json`: company registry. Status is one of `pending`, `ats`, `unknown`, `custom` or `none`; `ats` = {type, slug}.
- `scan/`, `runs/`, `companies-export/`: per-run working files. Safe to delete.

Change data only through the scripts or the dashboard, never by hand.

## Code
- `lib/store.js`: jobs, scores, and the rejected list
- `lib/companies.js`: the company registry
- `lib/ats.js`: Greenhouse, Ashby and Lever feed readers, plus slug probing
- `scripts/jobs.js`: `seen | add | reject | unscored | score | pitch | stats`
- `scripts/companies.js`: `add | stats | list | export`
- `scripts/scan.js`: `detect` (find feeds) and `jobs` (pull and filter postings into chunks)
- `lib/filters.js`: title and location filters shared by the scanners
- `scripts/browser.js`: starts the always-on Chrome (profile in `data/browser-profile/`, debugging port on 127.0.0.1)
- `scripts/linkedin.js`: `login | check | search`, reads LinkedIn jobs through that browser into scan chunks
- `server.js` + `public/`: zero-dependency dashboard on http://localhost:4321 (`npm start`)
- `search-filters.example.json`: coarse title and location filters for the scanner. A local `search-filters.json` overrides it.

## Agent workflow
`/find-jobs` (`.claude/skills/find-jobs/`) is the orchestrator playbook. Files:
- `SKILL.md`: the steps
- `scoring.md`: the scoring method
- `sources.md`: where to look
- `agents/*.md`: briefs for the Sonnet subagents (including `linkedin-medic.md`, which repairs the LinkedIn script when it breaks, and `founder-email.md`, which picks out startup jobs and writes the tailored sentence for the founder email)

## Privacy
The GitHub repo is public. These stay local and gitignored: `data/`, `job-preferences.md`, `search-filters.json`, `email-template.md`, and any resume. Never commit or force-add them, and keep personal details out of committed files (put them in `job-preferences.md` instead).

The only npm dependency is `playwright-core`, used by the browser-based sources (`scripts/browser.js`, `scripts/linkedin.js`). The dashboard, store and feed scanner must stay dependency-free.

LinkedIn runs signed in to the user's own account: keep it read-only (never apply, message or change anything), human-paced, with daily caps, and stop on any security check or CAPTCHA. No proxies or fingerprint spoofing.
