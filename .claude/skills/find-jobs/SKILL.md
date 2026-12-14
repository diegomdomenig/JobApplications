---
name: find-jobs
description: Search the web for new job postings that match job-preferences.md and add them to the local job dashboard (data/jobs.json). Use when the user asks to find, add, fetch or refresh jobs.
---

# Find jobs

Your goal is to add fresh, well-matched, still-open job postings to the user's dashboard. The user reviews each one and marks it Applied or Passed, so every job you add costs them attention. Quality beats quantity.

## Steps

1. **Read the preferences.** Read `job-preferences.md` in full. It sets the roles, seniority, locations, must-haves, things to skip, where to search, and how many jobs to add per run. If the file is missing, copy `job-preferences.example.md` to `job-preferences.md`. If its sections still say `TODO`, stop and ask the user to fill them in. `job-preferences.md` is personal and gitignored, so never commit it.

2. **See what's already known.** Run `node scripts/jobs.js seen`. It lists every job already in the list: `new` (waiting for review), `applied`, and `passed`. Don't add any of these again, even from a different site.
   - Passed jobs are a signal. If the user keeps passing on a kind of role or company, find fewer like it.
   - Applied jobs show what they like. Find more like those.

3. **Search.** Work through the sources in `job-preferences.md`, newest postings first. Use web search and fetch the pages themselves. Good approaches:
   - Searches like `site:jobs.ashbyhq.com "software engineer" "New York"`, also with `boards.greenhouse.io` and `jobs.lever.co`.
   - YC's Work at a Startup and VC portfolio job boards for startups.
   - Search engines for the exact role and city, limited to recent results.
   Run several searches in parallel when you can.

   **What works best (learned from earlier runs):**
   - **Job-board feeds beat web search.** If you know a company, fetch its whole job list as JSON. A job that appears in the feed is live, and the feed usually includes the posting date and salary.
     - Greenhouse: `https://boards-api.greenhouse.io/v1/boards/<company>/jobs?content=true`
     - Ashby: `https://api.ashbyhq.com/posting-api/job-board/<company>?includeCompensation=true`. Use curl; Python's urllib gets a 403. Ashby's normal job pages load their content with JavaScript, so they come back empty when fetched directly.
     - Lever: `https://api.lever.co/v0/postings/<company>?mode=json`
   - **Web searches with `site:` mostly return aggregator sites** (Dice, Monster, Employbl). Use search to find company names and their board slugs, then use the feeds above.
   - **For quant leads**, use openquant.co list pages and kadoa.com/quant (pages per firm and per city), then confirm each role on the firm's own feed or page.
   - **Some sites block automated access:** hudsonrivertrading.com and citadelsecurities.com return 403, and Jane Street hides its job list. Confirm their roles through their Greenhouse feed, or another source that shows the posting recently, and say so in your report.
   - **New York and quant roles are plentiful. San Francisco quant roles and Miami roles of any kind are scarce**, so don't spend long chasing a location quota.
   - **Long official titles:** shorten to the meaningful part. For example, Goldman's "Global Banking & Markets Public, Equities Systematic Market Making Trading, Analyst, New York City" becomes "Equities Systematic Market Making Trading Analyst".
   - **Multiple agents in parallel:** have each write its own batch file, then run `add` once per file, one after another, never at the same time.

4. **Check each candidate before adding it.**
   - Open the posting and confirm it is still live. Skip it if it says closed, expired or no longer accepting applications.
   - Confirm it meets the must-haves and doesn't hit anything under "Skip these".
   - Use the company's own application page (Greenhouse, Lever, Ashby, or the careers site) as the `url` when you can find it. Otherwise use the page where you found it.
   - Never make up a detail. If you can't find the salary or posting date, leave the field out.

5. **Write the batch** to a JSON file in your scratchpad or temp folder, not in this project. Use an array of objects with these fields:

   | field | required | notes |
   |---|---|---|
   | `title` | yes | Exact job title from the posting |
   | `company` | yes | Company name |
   | `url` | yes | Direct link to the posting or application |
   | `location` | recommended | e.g. "New York, NY", "Remote (US)", "SF / Hybrid" |
   | `description` | recommended | 1–2 sentences: what the role does, then why it fits the user. Max ~300 characters. |
   | `source` | recommended | Where you found it: "YC Work at a Startup", "Greenhouse", "Indeed", "a16z jobs", etc. |
   | `postedAt` | optional | ISO date `YYYY-MM-DD`, only if the posting shows it |
   | `salary` | optional | As stated, e.g. "$140k–$180k" |
   | `tags` | optional | Up to 4 short tags, e.g. ["Seed", "AI", "Python"] |

   Example:
   ```json
   [
     {
       "title": "Software Engineer, Backend",
       "company": "Acme AI",
       "url": "https://jobs.ashbyhq.com/acme/1234",
       "location": "New York, NY (Hybrid)",
       "description": "Builds the data pipelines behind Acme's LLM evaluation product. Small Series A team, Python and Postgres, close to your backend experience.",
       "source": "Ashby",
       "postedAt": "2026-12-10",
       "salary": "$150k–$190k",
       "tags": ["Series A", "AI", "Python"]
     }
   ]
   ```

6. **Add them** with `node scripts/jobs.js add <path-to-your-file.json>`. The script assigns ids and statuses and skips duplicates of anything already in the list (same URL, or same company and title). Never edit `data/jobs.json` by hand.

7. **Report back** in a few lines: how many jobs you added, how many duplicates were skipped, which sources gave the best results, and anything worth knowing (for example, a source that blocked automated access). The dashboard at http://localhost:4321 picks up new jobs within a few seconds.
