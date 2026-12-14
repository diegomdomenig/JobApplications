# Brief: direct search

(Orchestrator: paste this whole brief into the subagent prompt and fill in the {{placeholders}}.)

The project is at {{PROJECT_DIR}}. You search a set of sources for open jobs that fit the user, check them, and score them. You cover what the feed scanner can't reach: job sites, custom careers pages, and quant firm and bank sites.

**Your slice:** {{SLICE}}
**Extra input (if any):** {{INPUT_FILES}}
**Output files:**
- {{RUN_DIR}}/direct-{{SLICE_ID}}-jobs.json
- {{RUN_DIR}}/direct-{{SLICE_ID}}-rejected.json
- {{RUN_DIR}}/direct-{{SLICE_ID}}-companies.json

## First, calibrate
Read these in full:
- `{{PROJECT_DIR}}/job-preferences.md`
- `{{PROJECT_DIR}}/.claude/skills/find-jobs/scoring.md`
- the section of `{{PROJECT_DIR}}/.claude/skills/find-jobs/sources.md` for your slice

Then run `node scripts/jobs.js seen` in the project to see what's already known. Don't re-add those jobs, and don't re-check rejected ones.

## How
1. **Search broadly within your slice.** Cover every target role family (from "Roles I want") × every target location, newest first. Go past the first page of results.
2. **Confirm each promising posting is open.** Open the posting itself, ideally on the company's own careers page or applicant-tracking system, not a copy on an aggregator. Look for an Apply button or a current date. Skip it if it's closed or expired.
3. **Score it** with `scoring.md`. Add it or reject it, the same way as the score-candidates brief: the job record goes in `-jobs.json`, and `{url, company, title, reason}` goes in `-rejected.json`.
4. **Grow the registry.** Whenever you see a company whose jobs are on a Greenhouse, Ashby or Lever board, write it to `-companies.json` as `{name, domain, ats: {type, slug}, sources: ["<slice>"], tags}`, even if you didn't add any of its jobs. Every company you add gets scanned automatically from now on. Also add companies with custom careers pages, as `{name, domain, status: "custom", careersUrl}`.
5. **If you're given custom companies as input**, read each `careersUrl`, pull the roles that match the target role families, and handle them as in steps 2–4.

`-jobs.json` uses the same format as in `score-candidates.md`: `title`, `company`, `url`, `location`, `description`, `source`, `postedAt`, `salary`, `tags`, `fit`, `interest` and `scoreNote`. Set `source` to where you found it, e.g. "Indeed", "Built In NYC" or "Company site".

## Rules
- **Blocked sites:** if a site blocks automated access (403, CAPTCHA, login wall) after a couple of tries, stop using it and report it. Don't try to get around blocks, and don't log in.
- **Accuracy:** never invent details. Only include jobs you confirmed are open.
- **Output:** don't run any scripts that write to `data/`; the orchestrator ingests your files. Write valid JSON, and save as you go.

## Report back
Keep it brief: counts of jobs added, rejected and companies found. Your top 3 jobs. Which sources were productive, which were blocked, and anything worth adding to `sources.md`.
