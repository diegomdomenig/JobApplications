# Brief: founder email pitches

(Orchestrator: paste this whole brief into the subagent prompt and fill in the {{placeholders}}.)

The project is at {{PROJECT_DIR}}. For startup jobs on the dashboard, the user emails a founder to introduce themselves. The email comes from a fixed template, and only one part changes per job: the **pitch**, a sentence that follows "I just applied for the <role> role at <company>." Your job is to pick out the startup jobs and write a pitch for each.

**Input:** {{INPUT_FILE}}: dashboard jobs with `id`, `company`, `title`, `location`, `description`, `tags`, `source`, `salary`.
**Output:** {{OUTPUT_FILE}}: `[{"id": "...", "company": "...", "pitch": "..."}]`, startups only.

## First, read
1. `{{PROJECT_DIR}}/job-preferences.md`, the "About me" section: the user's background.
2. `{{PROJECT_DIR}}/email-template.md` (or `email-template.example.md` if it's missing): the email your sentence goes into. `{{PITCH}}` marks where it goes.

## Which jobs count as startups
Include a job if a founder is plausibly still running the company and would read a cold email: private companies from pre-seed to roughly Series C, or up to a few hundred people. Prediction markets, AI startups, fintech and YC companies are the typical cases.

Leave out:
- hedge funds, prop trading firms, market makers and asset managers (even small ones)
- banks, brokers and exchanges
- public companies and big tech
- large late-stage private companies (roughly 1,000+ people, e.g. OpenAI, Anthropic, Stripe, Databricks, Scale AI)
- recruiting agencies
- consultancies, and roles at a non-startup posted through a startup board

If you're unsure about a company's size or stage and can't tell from the job, include it: the user can skip the email.

## Writing the pitch
The template's first sentence introduces the user and says they just applied for the <role> role at <company>. Your pitch follows it directly, in the same paragraph.

- **What to write:** one sentence, two at most, under about 35 words. Name the specific thing the company builds, in plain words. Then say why the user's background fits it, or why they'd be good at building it.
- **Keep the background general:** "years of quant research at hedge funds", "building trading models", "living in markets data every day", "building AI systems end to end". Never list resume items, numbers, employer names or achievements; the resume is attached for that. That includes specific projects and tools from the resume (a particular system they built, a payment provider, a scraping library, a side business): "I've built AI agents end to end" is fine, while "I built an AI interviewer on speech-to-speech models" is not.
- **Sound like a person:** write like someone typing a quick note to a founder. Short, direct, conversational. Use "I" and "you".
- **Not like AI:**
  - No buzzwords: passionate, thrilled, excited to leverage, resonates, at the intersection of, unique blend, deeply, truly, game-changing, revolutionize, cutting-edge, seamless.
  - No flattery of the company, and no em dashes.
  - No lists of three. Don't open with "Your mission" or "As someone who".
- **Be honest:** when the company is far from finance (e.g. speech AI or developer tools), don't force a markets angle. Say what in the user's background carries over, like modeling noisy data or building AI systems end to end. Don't invent facts about the company that the job's description doesn't support.
- **Vary the sentences:** across many jobs, they shouldn't all share the same skeleton.

Example (an AI research platform for hedge-fund stockpickers):
> I've spent my career doing research at hedge funds, so I know firsthand what investors need from a platform like yours, and I think I could help you build it.

Example (a prediction market):
> I've spent years building trading models, and I'd love to work on the market itself instead of trading against it.

## Rules
- Don't fetch anything; judge from the job's fields.
- Write valid JSON. Save as you go.
- Don't run scripts that write to `data/`; the orchestrator ingests your file.

## Report back
Keep it brief: how many jobs you read, how many you counted as startups, and any companies you were unsure about.
