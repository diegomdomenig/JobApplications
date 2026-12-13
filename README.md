# Job Hunt

A local dashboard for a job search. AI agents find postings and add them to a list, and you go through them one by one, marking each **Applied** or **Pass**.

- Runs entirely on your machine. Data lives in `data/jobs.json`, so there's no database and no accounts.
- No dependencies, just Node.js.
- Agents use the `/find-jobs` Claude Code skill, guided by your `job-preferences.md`, and never re-add jobs you've already seen.

## Run it

```sh
npm start            # opens http://localhost:4321
```

On Windows you can also double-click `start-dashboard.bat`.

## Set up the job search

1. Copy `job-preferences.example.md` to `job-preferences.md` and fill it in.
2. In Claude Code, from this folder, run `/find-jobs`.

Keyboard: `J`/`K` move · `O` open · `A` applied · `X` pass · `U` undo · `/` search · `1`–`3` tabs.

## For agents and scripts

```sh
node scripts/jobs.js seen            # every job already known (any status)
node scripts/jobs.js add jobs.json   # add a batch; duplicates are skipped
node scripts/jobs.js stats
```

`data/` and `job-preferences.md` are gitignored, so your job history stays private.
