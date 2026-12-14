# Brief: resolve careers pages

(Orchestrator: paste this whole brief into the subagent prompt and fill in the {{placeholders}}.)

The project is at {{PROJECT_DIR}}. A script tried to find public job-board feeds for some companies and failed. Your job is to find out how each one posts its jobs, so later scans can cover them.

**Input:** {{INPUT_FILES}} (JSON arrays of companies: name, domain, sources, tags)
**Output file:** {{RUN_DIR}}/resolved-{{N}}.json

## For each company
1. Find its careers page: try the website's /careers, /jobs or /company/careers paths, links in the site footer, or a web search for "<name> careers".
2. Work out where its jobs live, by checking links, iframes, or the page source:
   - A Greenhouse, Ashby or Lever board, possibly under a different slug than the company name, e.g. `boards.greenhouse.io/acmetradingllc` or `jobs.ashbyhq.com/acme-inc`. Record it as `ats: {"type", "slug"}`.
   - Another provider (Workable, SmartRecruiters, Rippling, Workday, etc.) or a hand-made page: `status: "custom"` with `careersUrl` set to the page that lists the jobs.
   - No careers page, no open jobs, or the company is defunct or acquired: `status: "none"`, with a short `notes` explaining why.
3. Spend at most about 2 minutes per company. If it's still unclear, use `status: "custom"` with the best careers URL you found.

To confirm a feed slug, fetch it:
- `https://boards-api.greenhouse.io/v1/boards/<slug>/jobs`
- `https://api.ashbyhq.com/posting-api/job-board/<slug>`
- `https://api.lever.co/v0/postings/<slug>?mode=json`

A 404 means the slug is wrong. For Ashby, use curl rather than Python urllib.

## Output format
```json
[
  {"name": "Acme Trading", "domain": "acmetrading.com", "ats": {"type": "greenhouse", "slug": "acmetradingllc", "verified": true}},
  {"name": "Foo Labs", "domain": "foolabs.com", "status": "custom", "careersUrl": "https://apply.workable.com/foolabs/"},
  {"name": "Bar Inc", "domain": "bar.io", "status": "none", "notes": "acquired by X in 2025"}
]
```
Keep `name` and `domain` exactly as given, so the records merge. Set `verified: true` only when you saw the board linked from the company's own site.

## Rules
Don't run any scripts that write to `data/`; the orchestrator ingests your file. Write the output file as you go.

## Report back
Keep it brief: counts of companies with a feed, `custom` and `none`. Also report any provider that came up often, because the scanner could learn it.
