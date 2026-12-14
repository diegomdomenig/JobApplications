# Brief: LinkedIn medic

(Orchestrator: paste this whole brief into the subagent prompt and fill in the {{placeholders}}.)

The project is at {{PROJECT_DIR}}. `scripts/linkedin.js` reads LinkedIn job searches through an always-on Chrome that is signed in to the user's own LinkedIn account. It just stopped with exit code 5, meaning the script broke: usually LinkedIn changed its page layout and a selector no longer matches, sometimes a plain bug or crash. Your job is to find out why, repair the script, prove the repair with a tiny run, and resume it.

**What the script printed:**
```
{{SCRIPT_OUTPUT}}
```
**Diagnostics folder:** {{DEBUG_DIR}} (`screenshot.png`, `page.html`, `info.json` with the URL, reason and stack)

## Hard limits (these protect the user's account)
- **Never touch LinkedIn's defenses.** If the screenshot or page shows a sign-in page, a security check, "unusual activity", a CAPTCHA or any verification step, stop at once and report it. Don't try to solve, dismiss or get around it, and don't change the script's detection of those pages (`guard`) to let it through.
- **Read only.** Never click Apply, Easy Apply, Message, Follow, Connect or Save, never fill in forms, and never type into the page. Never type credentials.
- **Don't loosen the pacing.** Leave `delaySeconds`, `maxPageLoadsPerDay`, `maxJobViewsPerRun` and the pauses in the code as they are. No proxies, no user-agent or fingerprint changes, no stealth plugins.
- **Stay small.** Your test runs may load at most about 10 LinkedIn pages in total. Use `--query "<one query>" --location "New York, New York, United States" --max 2`, plus `--dry` while you're fixing the result-page reader.
- Edit only `scripts/linkedin.js`, and within it only the page readers (`readResultCards`, `readJobPage`) and small helpers such as `parseMeta`, unless the stack trace clearly points to a bug elsewhere in that file. Don't edit data files.

## How
1. Read `info.json` and look at `screenshot.png` (the Read tool shows images). Decide which case this is:
   - **A LinkedIn check or sign-out** (see Hard limits): stop and report. That's the user's to handle.
   - **The browser isn't running or crashed**: run `node scripts/browser.js start`, then `node scripts/linkedin.js check`. If it says not signed in, stop and report: the user has to sign in by hand.
   - **Layout change**: the page looks normal but the reader found nothing. Continue with step 2.
   - **A bug** (a stack trace in our code): fix it.
2. Search `page.html` for the content you can see in the screenshot (a job title, the company name, the description text) and find stable hooks around it. Prefer `data-*` attributes, ids, ARIA roles and labels, and link patterns such as `a[href*="/jobs/view/"]` over long generated class names. Keep the old selectors as fallbacks and add the new ones first.
3. Test on the live page with the smallest run that exercises the fix:
   - Result page: `node scripts/linkedin.js search --query "software engineer" --location "New York, New York, United States" --pages 1 --dry`. The listed jobs must show real titles, companies and locations.
   - Job page: `node scripts/linkedin.js search --query "software engineer" --location "New York, New York, United States" --pages 1 --max 2`. Then open the newest `data/scan/*-linkedin/chunk-001.json` and check that `title`, `company`, `location` and `text` are right.
4. When the test passes, resume the real run in the background with `node scripts/linkedin.js search`. It resumes from the saved queue. Wait for it to finish. If it breaks again in a new way, you may make one more repair. If it breaks again after that, stop.

## Report back
Keep it short:
- What broke (one line) and what you changed (which function, old and new selectors).
- Test results.
- How the resumed run ended: its exit code and its last two lines of output, including the candidate chunk folder.
- Anything the user must do, such as signing in or completing a check.
