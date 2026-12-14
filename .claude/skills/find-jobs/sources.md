# Sources

The orchestrator splits these into slices, one slice per agent. Add sources that pay off, and note ones that don't. Also check "Where to search" in `job-preferences.md` for the user's own additions.

## A. Discovery: sources of companies (feeds the registry)

High yield first. Many of these list hundreds or thousands of companies.

**Y Combinator**
- Company directory: ycombinator.com/companies. It can filter to "is hiring", by batch and by location. The page is rendered by JavaScript; if fetching fails, try the community JSON mirror at github.com/yc-oss/api (check it's current).
- Work at a Startup (workatastartup.com) and ycombinator.com/jobs
- Slice YC by batch, for example W21–S22, W23–S24, F24–W26, and the newest batches.

**VC portfolios and VC job boards.** Many VC "jobs." sites run on Getro or Consider and list every portfolio company with its open jobs, which makes them double yield.
- Top-tier: a16z (a16z.com/portfolio, jobs.a16z.com), Sequoia, Greylock, General Catalyst, Founders Fund, Index Ventures, Lightspeed, Accel, Benchmark, Kleiner Perkins, GV, Thrive Capital, Khosla, Insight Partners, Bessemer, NEA, Redpoint, Felicis, IVP, Coatue
- Seed and early: First Round, Initialized, SV Angel, BoxGroup, Lux Capital, Conviction, Elad Gil, South Park Commons, Neo, Pear VC, Abstract, Haystack, Floodgate, Homebrew, Village Global, AI Grant
- Fintech, crypto and markets: Ribbit Capital, QED, Nyca, Paradigm, Haun Ventures, Multicoin, Pantera, Variant, Dragonfly, Electric Capital, Coinbase Ventures, Polychain, Framework
- New York focus: Union Square Ventures, Lerer Hippeau, RRE, Primary Venture Partners, Greycroft, FirstMark, Work-Bench, Notation, BoxGroup

**Lists and rankings**
- Forbes AI 50, Forbes Fintech 50, CNBC Disruptor 50, CB Insights AI 100 and Fintech 100
- a16z top 100 gen-AI consumer apps, Built In "Best places to work" (NYC, SF)
- Tech:NYC member list, the Startup Genome NYC ecosystem
- Prediction markets and trading-infrastructure companies: their ecosystem pages, partners and integrations

**Hacker News "Who is hiring?"**
- Each month's thread has hundreds of companies, one per top-level comment.
- Find the threads with the official Algolia API: `https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring`
- Read the comments with `https://hacker-news.firebaseio.com/v0/item/<id>.json`; its `kids` are the comments. Both APIs are public and reliable.

**Quant, trading and finance firms**
- Prop and market makers: Jane Street, Citadel Securities, Hudson River Trading, Jump Trading, Two Sigma Securities, Optiver, IMC, SIG (Susquehanna), DRW, Tower Research, Five Rings, Akuna, Old Mission, Virtu, Flow Traders, Radix, Headlands, XTX, Maven, Da Vinci, Quantlab, Chicago Trading Co, Wolverine, Peak6, GTS, Hehmeyer, Belvedere, TransMarket, Geneva Trading, Vatic Labs, 3Red Partners, Walleye
- Hedge funds: Citadel, Millennium, Point72 and Cubist, Balyasny, Schonfeld, ExodusPoint, D. E. Shaw, Two Sigma, Renaissance, AQR, Bridgewater, Man Group, Qube, Verition, Hudson Bay, Marshall Wace, Graham Capital, Engineers Gate, PDT Partners, Voleon, Arrowstreet, WorldQuant, Capula, Brevan Howard, Tudor, Garda, Jain Global, Freestone Grove
- Crypto trading: Wintermute, FalconX, Galaxy, Jump Crypto, Cumberland (DRW), GSR, Flowdesk, Keyrock
- Banks (sales and trading, quant strats): JPMorgan, Goldman Sachs, Morgan Stanley, Citi, BofA, Barclays, Deutsche Bank, UBS, BNP Paribas, Société Générale, Jefferies, Mizuho, RBC, Wells Fargo
- Lead lists: openquant.co (firm lists and jobs), kadoa.com/quant (pages per firm and per city)

## B. Direct search: sources of postings (agents check and score)

- **Indeed and Glassdoor.** Search role × city (New York, San Francisco, Miami, Remote), sorted by date, last 14 days. These sites often block automated fetching. If blocked after a couple of tries, report it; the always-on browser (`scripts/browser.js`) is the planned fix. When an Indeed or Glassdoor posting comes from a company that uses Greenhouse, Ashby or Lever, add the company to the registry too.
- **Built In NYC and SF** (builtinnyc.com, builtinsf.com): jobs filtered by category and experience level
- **Wellfound** (wellfound.com/jobs)
- **eFinancialCareers**: quant, trading and strats roles in New York, London and Zurich
- **Quant firm and bank careers sites** that have no public feed (registry status `custom`). Many banks use Workday or Oracle; look for the site's JSON search endpoint, and fall back to the HTML pages.
- **Startups with custom careers pages** (registry status `custom`): read `careersUrl` and pull matching roles.
- **Hacker News "Who is hiring?"** (this month): comments are the postings themselves. Score the relevant ones; the link is usually in the comment, otherwise use the HN comment URL.
- **LinkedIn**: handled by `scripts/linkedin.js` (step 3b), not by agents. Agents must not browse LinkedIn themselves.

## Job-board feeds (what the scanner reads)

| Feed | URL | Notes |
|---|---|---|
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/<slug>/jobs?content=true` | Slug from `boards.greenhouse.io/<slug>` or `job-boards.greenhouse.io/<slug>` links |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true` | Slug from `jobs.ashbyhq.com/<slug>`. Normal Ashby pages load content with JavaScript, so fetch the feed instead. |
| Lever | `https://api.lever.co/v0/postings/<slug>?mode=json` | Slug from `jobs.lever.co/<slug>` |

Other providers (Workable, SmartRecruiters, Recruitee, Rippling, BambooHR, Teamtailor, Personio, Workday) aren't scanned by script yet. Mark those companies `custom` with their `careersUrl`. If many companies turn out to use one provider, tell the user, because it's worth adding to `lib/ats.js`.

## Known blockers
- hudsonrivertrading.com and citadelsecurities.com return 403 to fetches. Use their feeds or other sources that recently showed the posting.
- Jane Street hides its job list from fetches.
- Search engines ignore `site:` filters and OR in queries, so they mostly return aggregator sites. Use search to find company names and board slugs, not as a source of postings.
