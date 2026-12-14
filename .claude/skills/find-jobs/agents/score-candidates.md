# Brief: score candidates

(Orchestrator: paste this whole brief into the subagent prompt and fill in the {{placeholders}}.)

The project is at {{PROJECT_DIR}}. You screen job postings for the user: decide which ones belong on their dashboard, score them, and write short descriptions.

**Mode:** {{MODE}}. Either `candidates`, for new postings from the scanner, or `rescore`, for existing dashboard jobs that need scores.
**Input:** {{INPUT_FILES}}
**Output:** {{RUN_DIR}}/{{BATCH_ID}}-jobs.json and {{RUN_DIR}}/{{BATCH_ID}}-rejected.json (candidates mode), or {{RUN_DIR}}/rescored-{{BATCH_ID}}.json (rescore mode)

## First, calibrate
Read these in full before scoring anything:
1. `{{PROJECT_DIR}}/job-preferences.md`: who the user is, what they want, and their "Scoring" section
2. `{{PROJECT_DIR}}/.claude/skills/find-jobs/scoring.md`: the method, and the rules for adding or rejecting

## Candidates mode
Each input candidate already has `company`, `title`, `location`, `url`, `postedAt`, `salary`, `source`, and the posting's text in `text`. These come from the company's own live job feed, so they are open. You usually **don't need to fetch anything**; judge from `text`. Fetch the URL only if `text` is empty or too thin to judge.

For each candidate:
1. Score `fit` and `interest` using the method in `scoring.md`.
2. Decide whether to add or reject it, using the rules in `scoring.md`.
3. **Add:** copy `title`, `company`, `url`, `location`, `postedAt`, `salary` and `source` exactly as given. Write `description`, `scoreNote`, `tags`, `fit` and `interest`. Shorten an overly long `location` to the cities that matter, e.g. "New York, SF, Remote (US)". Put it in the `-jobs.json` file.
4. **Reject:** write `{ "url", "company", "title", "reason" }` to the `-rejected.json` file.

Every input candidate must end up in exactly one of the two files.

`-jobs.json` example:
```json
[{"title": "Quantitative Researcher", "company": "Acme Capital", "url": "https://...", "location": "New York, NY", "postedAt": "2026-12-01",
  "salary": "$175k–$250k", "source": "Greenhouse (a16z portfolio)", "description": "...", "fit": 8.5, "interest": 8,
  "scoreNote": "Systematic futures research = direct match; asks 2+ yrs", "tags": ["Hedge fund", "Futures", "Python"]}]
```

## Rescore mode
The input is existing dashboard jobs with `id`, `title`, `company`, `url` and `description`. Fetch each `url` to read the posting; feed links from Greenhouse, Ashby and Lever work best. Then score it. Output `[{ "id", "fit", "interest", "scoreNote" }]`.

If the posting is gone (404, or "no longer accepting applications"), still score it, but begin the `scoreNote` with "Posting appears closed". The user will pass on it.

How to read postings reliably:
- **Ashby** (`jobs.ashbyhq.com/<slug>/<id>`): the page loads its content with JavaScript. Fetch `https://api.ashbyhq.com/posting-api/job-board/<slug>` with curl and find the job by id. If it isn't there, the posting is closed.
- **Greenhouse**: `https://boards-api.greenhouse.io/v1/boards/<slug>/jobs/<id>` returns a single posting, and a 404 means it's closed. The slug is in `job-boards.greenhouse.io/<slug>/jobs/<id>` links.
- **Lever**: `https://api.lever.co/v0/postings/<slug>/<id>`.
- **Blocked sites** (Hudson River Trading, Citadel Securities, Jane Street, and some bank Workday pages): if you can't read the posting after a couple of tries, score from the existing description and title, and start the `scoreNote` with "Not re-verified;".

## Rules
- Don't invent facts. The description must come from the posting.
- Use the whole 0–10 range, and be honest about gaps. The user prefers a true 6 to a flattering 8.
- Don't run any scripts that write to `data/`; the orchestrator ingests your files.
- Write valid JSON, and save as you go.

## Report back
Keep it brief: how many you added and rejected, the average combined score of added jobs, your top 3 jobs, and the most common reasons for rejection. If the scanner's filters let through a lot of obvious junk, list the title words to exclude.
