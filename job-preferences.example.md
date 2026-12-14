# Job preferences

This file tells the job-finding agent what to look for. Fill in the sections and edit them any time.
The agent reads the whole file on every run, so plain sentences work well here.

## Roles I want
<!-- Job titles and the kind of work. Example: "Software Engineer (backend or full-stack), AI/ML Engineer, Forward Deployed Engineer" -->
- TODO

## Seniority and experience
<!-- Example: "New grad to mid-level, 0-3 years. Skip Staff/Principal/Director roles." -->
- TODO

## Locations
<!-- Cities, plus whether remote or hybrid is okay. Example: "New York City, San Francisco Bay Area, remote (US)" -->
- TODO

## Company types
<!-- Example: "Early-stage startups (seed to Series B) are my top priority, then mid-size tech companies. Big tech is fine." -->
- TODO

## Must-haves
<!-- Hard filters. Example: "Must sponsor visas", "Minimum salary $120k", "No on-call-heavy roles" -->
- TODO

## Nice-to-haves
<!-- Things that make a job rank higher. Example: "AI/LLM products, developer tools, small teams" -->
- TODO

## Skip these
<!-- Companies, industries or keywords to avoid. Example: "No defense, no crypto, no unpaid internships" -->
- TODO

## About me (for judging fit)
<!-- A short summary of your background and skills, so the agent can judge which postings fit. -->
- TODO

## Scoring
Agents score every job 0–10 on **fit** (how well I match the requirements) and **interest** (how much I'd want it). Combined = 0.6 × fit + 0.4 × interest. The general method is in `.claude/skills/find-jobs/scoring.md`; calibrate it here.

**Fit anchors** (what a 9–10, 7–8, 5–6 and 3–4 look like for me)
- TODO

**Interest anchors**
- TODO

**Adjustments** (e.g. location bonuses and penalties)
- TODO

**Minimum to add:** combined ≥ 5.0 and fit ≥ 4

## Where to search
Search these first, in roughly this order. Add or remove sources as you like.
- Y Combinator jobs: https://www.workatastartup.com and https://www.ycombinator.com/jobs
- VC portfolio job boards, e.g. a16z (jobs.a16z.com), Sequoia, Greylock, General Catalyst, Accel
- Company applicant-tracking boards found through web search: Greenhouse (boards.greenhouse.io), Lever (jobs.lever.co), Ashby (jobs.ashbyhq.com)
- Wellfound (wellfound.com)
- Hacker News "Who is hiring?" monthly thread
- Indeed, Glassdoor, Built In (builtin.com)
- LinkedIn: yes, via `scripts/linkedin.js` (searches configured in `search-filters.json`)

## Each run
- How ambitious to be: e.g. "as many good jobs as possible" or "about 30 per run"
- Only postings from the last: 14 days (when the posting date is visible)
- Prefer the company's own application page over an aggregator link when both exist.
