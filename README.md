# Job Hunt

A local dashboard for a job search. A swarm of AI agents and scripts finds as many relevant open jobs as possible. Each job is scored for **fit** (how well you match it) and **interest** (how much you'd want it), and you go through them best-first, marking each **Applied** or **Pass**.

- Runs entirely on your machine. Data lives in `data/` as JSON, so there's no database and no accounts.
- No dependencies, just Node.js.

## Run the dashboard

```sh
npm start            # opens http://localhost:4321
```

On Windows you can also double-click `start-dashboard.bat`.

Keyboard: `J`/`K` move · `O` open · `A` applied · `X` pass · `U` undo · `S` sort · `/` search · `1`–`3` tabs.

## Find jobs

1. Copy `job-preferences.example.md` to `job-preferences.md` and fill it in, including the "Scoring" section.
2. In Claude Code, from this folder, run `/find-jobs`. For a run that also discovers new companies, run `/find-jobs full`.

How a run works:

| Step | Done by | What happens |
|---|---|---|
| Discover | Sonnet agents | Collect companies from YC, VC portfolios and job boards, rankings, Hacker News "Who is hiring?" and quant-firm lists into `data/companies.json` |
| Detect | script | `scan.js detect` finds each company's public job-board feed (Greenhouse, Ashby, Lever). Thousands of companies take minutes. |
| Resolve | Sonnet agents | Find careers pages for companies the script couldn't place |
| Scan | script | `scan.js jobs` pulls every open posting from every known feed, filters by title and location, and skips anything already seen |
| Direct search | Sonnet agents | Indeed, Glassdoor, Built In, Wellfound, eFinancialCareers, and custom careers pages of quant firms, banks and startups |
| Score | Sonnet agents | Read each posting, then score fit and interest, write a short description, and add or reject |

Combined score = 0.6 × fit + 0.4 × interest. Rejected postings are remembered, so they never come back.

## Scripts

```sh
node scripts/scan.js detect | jobs
node scripts/companies.js add <file> | stats | list [status] | export <status>
node scripts/jobs.js seen | add <file> | reject <file> | unscored | score <file> | stats
```

Personal files (`data/`, `job-preferences.md`, `search-filters.json`, resume) are gitignored.
