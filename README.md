# Job Hunt

A local dashboard for a job search. A swarm of AI agents and scripts finds as many relevant open jobs as possible. Each job is scored for **fit** (how well you match it) and **interest** (how much you'd want it), and you go through them best-first, marking each **Applied** or **Pass**.

- Runs entirely on your machine. Data lives in `data/` as JSON, so there's no database and no accounts.
- Just Node.js. The dashboard and feed scanner have no dependencies; the optional LinkedIn source uses `playwright-core` (run `npm install`) to drive your installed Chrome.

## Run the dashboard

```sh
npm start            # opens http://localhost:4321
```

On Windows you can also double-click `start-dashboard.bat`.

Keyboard: `J`/`K` move · `O` open · `A` applied · `X` pass · `E` copy founder email · `U` undo · `S` sort · `/` search · `1`–`3` tabs.

**Founder emails.** For startup jobs, agents write one tailored sentence (`pitch`) that fills in your email template. Copy `email-template.example.md` to `email-template.md` and make it yours; that file stays local. The template's first line is `Subject: ...`, and the body uses `{{ROLE}}`, `{{COMPANY}}` and `{{PITCH}}`. Write links as `[text](url)`. On the dashboard, **Copy email** puts the filled-in email on your clipboard as formatted text, so links survive pasting into Gmail. The **Founder email** filter shows only jobs that have an email drafted.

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
| LinkedIn | script | `linkedin.js search` reads LinkedIn job searches through an always-on Chrome signed in to your account (see below) |
| Direct search | Sonnet agents | Indeed, Glassdoor, Built In, Wellfound, eFinancialCareers, and custom careers pages of quant firms, banks and startups |
| Score | Sonnet agents | Read each posting, then score fit and interest, write a short description, and add or reject |

Combined score = 0.6 × fit + 0.4 × interest. Rejected postings are remembered, so they never come back.

## LinkedIn

LinkedIn is read by a script that drives a separate, always-on Chrome window signed in to your account. This breaks LinkedIn's user agreement, and the realistic risk is that LinkedIn restricts the account; the script is built to keep that risk low.

```sh
npm install                          # once: installs playwright-core (uses your installed Chrome, no browser download)
npm run browser                      # start the always-on Chrome (own profile in data/browser-profile/)
node scripts/linkedin.js login       # sign in by hand in that window, once
node scripts/linkedin.js search      # or let /find-jobs run it
node scripts/linkedin.js search --query "quantitative researcher" --dry   # preview without opening jobs
```

- Searches, locations, pacing and caps are in the `linkedin` section of `search-filters.example.json`; override any of them in your own `search-filters.json`. Searches can be plain English ("founding engineer at a seed stage startup"): LinkedIn's AI search understands them, which is the best way to reach startups. Locations need LinkedIn's numeric `geoId`.
- It also reads LinkedIn's "Top job picks for you" (`collections`), which only has jobs once you've set job preferences in your LinkedIn account.
- Recruiting agencies (`skipCompanies`) and your own skip list (`mySkipCompanies` in `search-filters.json`) are skipped before any job page is opened.
- In Claude Code, say "find more jobs on LinkedIn" (or `/find-jobs linkedin`) to run just this source end to end: browser check, search, repair agent if needed, scoring, dashboard.
- It only reads: it never clicks Apply, messages anyone, or changes your account. Apply by hand.
- It pauses a few seconds between pages, caps page loads per day, and remembers jobs it has opened.
- It stops on any sign-in wall, security check or CAPTCHA. Handle those yourself in the window; it never tries to get around them.
- Use one connection and one signed-in device; no proxies. A single account appearing from changing IP addresses looks more automated, not less.
- When a job's apply link points to Greenhouse, Ashby or Lever, the company is added to the registry, so the free feed scan covers it from then on.

## Scripts

```sh
node scripts/scan.js detect | jobs
node scripts/browser.js start | status
node scripts/linkedin.js login | check | search [--query q] [--location key] [--collection name] [--max N] [--pages N] [--dry] [--fresh]
node scripts/companies.js add <file> | stats | list [status] | export <status>
node scripts/jobs.js seen | add <file> | reject <file> | unscored | score <file> | stats
```

Personal files (`data/`, `job-preferences.md`, `search-filters.json`, resume) are gitignored.
