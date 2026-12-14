---
name: find-jobs
description: Find as many well-matched open jobs as possible for the user, score each one for fit and interest, and add them to the local job dashboard. Runs a swarm of Sonnet subagents plus scripts that read company job-board feeds. Use when the user asks to find, add, fetch, refresh or rescore jobs, including "find more jobs on LinkedIn" or "check LinkedIn for new jobs".
---

# Find jobs (swarm)

You are the **orchestrator**. Your job is to keep the user's dashboard full of fresh, open, well-scored jobs. Be ambitious about coverage: the user wants the widest possible net, and the edge comes from finding jobs other people miss. Be cheap about it. Scripts do everything mechanical, and agents do what needs judgment.

You coordinate; the swarm does the reading. Don't browse job pages yourself except to spot-check.

## How the pieces fit

```
 Discover            Detect             Scan                 Score               Ingest
 agents find   ->   script finds  ->   script pulls    ->   agents read   ->    script adds to
 companies          each company's     every open job       each candidate,     jobs.json (shown in
 (VC portfolios,    job-board feed     from those feeds,    score fit and       the dashboard) or
 YC, lists...)      (Greenhouse,       filters by title     interest, write     rejected.json (never
                    Ashby, Lever)      and location         the description     shown again)
        \                                                       ^
         \__ Direct search: agents search job sites, custom ___/
             careers pages and quant/bank sites, and score as they go
```

**Files.** Everything is in `data/`, which is gitignored:
- `companies.json`: company registry
- `jobs.json`: the dashboard
- `rejected.json`: screened-out jobs
- `scan/`: candidate chunks
- `runs/<stamp>/`: agent outputs for one run

**Scripts.** Always use these. Never hand-edit data files.

| Command | What it does |
|---|---|
| `node scripts/companies.js add <file>` | Add or merge companies |
| `node scripts/companies.js stats` / `list [status]` | Registry overview |
| `node scripts/companies.js export <status> --chunk 40` | Split `unknown` or `custom` companies into files for agents |
| `node scripts/scan.js detect [--recheck]` | Probe Greenhouse, Ashby and Lever feeds for pending companies (thousands in minutes) |
| `node scripts/scan.js jobs` | Pull all postings from known feeds, filter with `search-filters.json`, skip known jobs, and write chunks to `data/scan/<stamp>/` |
| `node scripts/jobs.js add <file>` | Add scored jobs; skips duplicates |
| `node scripts/jobs.js reject <file>` | Record screened-out postings so they never come back |
| `node scripts/jobs.js unscored` / `score <file>` | List jobs without scores, or set their scores |
| `node scripts/jobs.js stats` / `seen` | Overview, or everything already known |

## Subagents

- **How to launch.** Use the Agent tool with `subagent_type: "general-purpose"`, `model: "sonnet"` and `effort: "medium"`, which is the user's explicit choice for this skill. Launch them in parallel, with all calls in one message, **up to 10 at a time**. If there's more work than that, run another wave once the first one finishes.
- **Prompts.** Build each prompt from a brief in `agents/`. Fill in the placeholders (`{{RUN_DIR}}` etc.) and paste the brief's whole text into the prompt, because the subagent only knows what you tell it.
- **Where output goes.** Every agent writes its output to `{{RUN_DIR}}`, which is `data/runs/<YYYY-MM-DD-HHMM>/` under the project. Create that folder at the start. Agents never run `add`, `reject` or `companies.js add` themselves. You run those one file at a time, so writes never collide.
- **Reports.** Agents report back only short summaries: counts, problems and blocked sources. The data stays in the files.

## Modes

Choose a mode from the user's request:
- **Normal run** (default, e.g. daily): steps 0, 3, 4, 5, 6, 6b, 7.
- **Full run** ("full", "expand", "find more companies", or a registry under ~1,000 companies, or no discovery in the last 7 days): every step, 0–7 (including 6b).
- **Rescore** ("rescore", or `jobs.js stats` shows unscored jobs): step 5b only.
- **Founder emails** ("draft founder emails", "emails for the startups"): step 6b only, over every job still in To review.
- **LinkedIn run** ("linkedin", "find more jobs on LinkedIn", "anything new on LinkedIn?"): steps 0, 3b, 5, 6, 6b, 7 with LinkedIn only. Before 3b:
  1. `node scripts/browser.js status`. If it isn't running, start it with `node scripts/browser.js start`.
  2. `node scripts/linkedin.js check`. If it isn't signed in, run `node scripts/linkedin.js login` in the background and ask the user to sign in in the Chrome window that opens. Wait for it; never type credentials yourself.
  3. Run step 3b, then score its chunks in step 5. A typical run gives 50–150 new candidates: 2–4 scoring agents.

### 0. Preflight
1. Read `job-preferences.md`. If it is missing, copy `job-preferences.example.md` to it and ask the user to fill it in. If sections still say `TODO`, stop and ask.
2. Run `node scripts/jobs.js stats` and `node scripts/companies.js stats`.
3. Create `RUN_DIR`.
4. Tell the user in one line which mode you're running and roughly how many agents it will use.

### 1. Discover companies (full runs)
Split the discovery sources in `sources.md` into about 6–10 slices: for example, YC by batch range, top-tier VCs, fintech/crypto VCs, lists and rankings, quant firms, and Hacker News "Who is hiring?". Launch one agent per slice with `agents/discover-companies.md`. Each one writes `RUN_DIR/companies-<slice>.json`. When they finish, run `node scripts/companies.js add` on each file, one at a time.

Aim for thousands of companies across all runs. Registry growth compounds: every company with a feed gets scanned for free on every later run.

### 2. Detect feeds and resolve unknowns (full runs)
1. Run `node scripts/scan.js detect`. It is pure script and needs no agents.
2. Run `node scripts/companies.js export unknown --chunk 40`. Launch resolver agents with `agents/resolve-careers.md`, one per one or two chunks and at most 10 per wave. Each writes `RUN_DIR/resolved-<n>.json`.
3. Run `companies.js add` on each file.

Don't let resolving block the rest of the run. If there are hundreds of unknown companies, resolve up to ~400 per run and leave the rest for the next.

### 3. Scan feeds (every run)
Run `node scripts/scan.js jobs`. It prints how many new candidates it found and the chunk folder. It costs nothing, so always run it.

**3b. LinkedIn (every run, if set up).** Run `node scripts/linkedin.js search` (no agents; it drives the user's always-on browser, signed in to their account, at a person's pace, so it takes 15–30 minutes: run it in the background and do step 4 meanwhile). It writes candidate chunks to `data/scan/<stamp>-linkedin/`, in the same format as the feed scan, and adds companies whose apply links point to Greenhouse, Ashby or Lever to the registry. Score those chunks in step 5 like any other. What it searches is the `linkedin` section of `search-filters.json`: plain-English searches per city (LinkedIn's AI search handles "founding engineer at a seed stage startup", which is the best way to reach startups; keyword searches like "quantitative researcher" work best for hedge funds) plus LinkedIn's "Top job picks" collection. It skips recruiting agencies (`skipCompanies`) and the user's own skip list before opening any job. If the user asks for a one-off ("look for Rust jobs at crypto startups in NYC on LinkedIn"), run `node scripts/linkedin.js search --query "<their words>" --location nyc --pages 2` instead. Exit codes:
- `2`: the browser isn't running or the user isn't signed in. Skip LinkedIn and tell the user to run `npm run browser` and `node scripts/linkedin.js login`.
- `3`: LinkedIn showed a security check or CAPTCHA. Stop using LinkedIn for this run and tell the user; never try to get past it.
- `4`: daily page-load cap reached. Fine; the candidates found so far are saved.
- `5` (or any other non-zero exit): the script broke, usually because LinkedIn changed its layout. It saved a screenshot, the page HTML and the error to `data/linkedin/debug/<stamp>/`, and kept its queue of jobs. Launch **one** LinkedIn medic agent (`agents/linkedin-medic.md`, Sonnet, medium effort), passing the script's output and the debug folder. It repairs the page readers, tests with a tiny run, and resumes the search. Allow at most 2 medic attempts per run. If it reports a sign-in wall or a security check, stop LinkedIn for this run and tell the user.

### 4. Direct search (every run)
Launch about 3–5 agents with `agents/direct-search.md`, giving each one slice from the "direct search" part of `sources.md`. Typical slices:
- **(a)** Indeed and Glassdoor
- **(b)** Built In NYC/SF, Wellfound and eFinancialCareers
- **(c)** quant firms and banks with custom careers sites (registry `custom` companies tagged quant or bank, plus the list in `sources.md`)
- **(d)** startups with custom careers pages (`node scripts/companies.js export custom --chunk 40`)
- **(e)** Hacker News "Who is hiring?" job posts from this month

These agents check each posting, score it, and write `RUN_DIR/direct-<slice>-jobs.json`, `...-rejected.json` and `...-companies.json`. Any company they find that has a feed goes into the registry, so future scans cover it automatically.

You can launch steps 4 and 5 together, as long as the wave totals 10 agents or fewer.

### 5. Score candidates (every run)
Give each scoring agent 2–3 chunk files from the scan folder, which is 40–60 candidates. Use `agents/score-candidates.md`, at most 10 agents per wave. If there are more than ~600 candidates, score the newest ~600 this run. The rest stay unknown and reappear on the next scan, so nothing is lost.

**5b. Rescore existing jobs.** Write the output of `node scripts/jobs.js unscored` to `RUN_DIR/unscored.json` and split it into files of about 25. Launch agents with `agents/score-candidates.md` in **rescore mode**. Each writes `RUN_DIR/rescored-<n>.json`. Run `node scripts/jobs.js score <file>` on each.

### 6. Ingest
For every file in `RUN_DIR`, one at a time:
- `*-companies.json` / `resolved-*.json` → `node scripts/companies.js add <file>`
- `*-jobs.json` → `node scripts/jobs.js add <file>`
- `*-rejected.json` → `node scripts/jobs.js reject <file>`

If an agent's file fails to parse, fix the JSON yourself, but don't rewrite its content. If you can't fix it, skip the file and mention it in your report.

**6b. Founder emails.** For startup jobs, the user emails a founder using `email-template.md`, which is local and gitignored (`email-template.example.md` is the committed version). Each startup job only needs a `pitch`: the one tailored sentence the template fills in. The dashboard then shows a Copy email button on it.
1. Write the jobs this run added to `RUN_DIR/email-input-<n>.json`, about 250 per file, sorted by company. Those are the jobs with status `new`, no `pitch`, and `addedAt` after the run started. Include `id`, `company`, `title`, `location`, `description`, `tags`, `source` and `salary`.
2. Launch one agent per file with `agents/founder-email.md`. Each writes `RUN_DIR/pitches-<n>.json`.
3. Run `node scripts/jobs.js pitch <file>` on each.

### 7. Report to the user
Keep it short:
- **Counts:** companies added, feeds found, candidates scanned, jobs added, jobs rejected.
- **The 10 best new jobs:** score, company, title, location.
- **Source yield:** which sources produced added jobs and which produced only rejects.
- **Blocked sources:** sites that refused access, and what to try next (e.g. "Indeed blocked fetches; the always-on browser could read it").
- **Filter suggestions:** whether `search-filters.json` looks too tight or too loose. For example, if most candidates were rejected for seniority, suggest adding words to `titleExclude`.

Mention that the dashboard at http://localhost:4321 sorts by best match. If it isn't running, `npm start` starts it.

## Rules for every agent (repeat them in prompts)
- Never invent details. Leave out unknown fields. Don't guess salaries or dates.
- A job must be open. Feed candidates are open by definition. For anything else, open the posting and look for an Apply button or other proof that it's live.
- Score with `scoring.md`, and use the whole scale.
- Prefer the company's own posting or application URL over an aggregator copy.
- Respect sites that refuse automated access. If a site blocks you after a couple of tries, record it in the report and move on. Don't burn time on CAPTCHAs or login walls.
- Don't apply to anything, don't fill in forms, and don't create accounts.
