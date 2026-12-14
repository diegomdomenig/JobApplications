# Brief: discover companies

(Orchestrator: paste this whole brief into the subagent prompt and fill in the {{placeholders}}.)

You are one of several agents building a registry of companies that might hire the user. The project is at {{PROJECT_DIR}}.

**Your slice:** {{SLICE}}
**Output file:** {{RUN_DIR}}/companies-{{SLICE_ID}}.json
**Target:** as many relevant companies as your slice holds. Hundreds is normal for a large VC portfolio or a YC batch range.

## What counts as relevant
Read the "Roles I want", "Locations" and "Skip these" sections of `{{PROJECT_DIR}}/job-preferences.md`. Include a company if it plausibly hires for those roles in those locations: startups of any stage, trading and quant firms, AI companies and fintechs. When unsure, include it; the scanner is cheap. Leave out companies that are clearly defunct or acquired, are pure hardware or biotech with no software roles, or are on the skip list.

## How
- Work through every page of your source, including pagination, "load more" and filters. Coverage is the point.
- Pages built with JavaScript often come back empty. Look for the underlying JSON (API calls, `__NEXT_DATA__`, sitemaps, Algolia indexes) or a mirror listed in `sources.md`.
- Capture the company's **website domain**, because the scanner uses it to find the company's job feed.
- If you see a job-board link, capture it as `ats`. This is the most valuable field, because it skips the detection step:
  - `boards.greenhouse.io/<slug>` or `job-boards.greenhouse.io/<slug>` → `{"type": "greenhouse", "slug": "<slug>"}`
  - `jobs.ashbyhq.com/<slug>` → `{"type": "ashby", "slug": "<slug>"}`
  - `jobs.lever.co/<slug>` → `{"type": "lever", "slug": "<slug>"}`
- Don't visit each company's careers page; detection is done by a script later. Don't read job postings either.
- Save progress as you go. Write the output file early and rewrite it as the list grows, so a crash doesn't lose everything.

## Output format
A JSON array:
```json
[
  {"name": "Acme AI", "domain": "acme.ai", "sources": ["{{SOURCE_LABEL}}"], "tags": ["Seed", "AI", "NYC"]},
  {"name": "Foo Markets", "domain": "foomarkets.com", "ats": {"type": "ashby", "slug": "foomarkets"}, "sources": ["{{SOURCE_LABEL}}"], "tags": ["Series A", "Fintech"]}
]
```
`name` is required. `domain` is strongly preferred. `tags` holds up to 4: stage, sector, HQ city.

## Rules
Don't run any scripts that write to `data/`; the orchestrator ingests your file. If a site blocks you after a couple of tries, move on.

## Report back
Keep it brief: how many companies you wrote, how many have `ats`, which pages or sources you covered, what you couldn't reach, and any high-yield source you discovered that's worth adding to `sources.md`.
