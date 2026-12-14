# Scoring guide

Every job gets two scores from 0 to 10. Use decimals when helpful, and use the whole range: a list where everything scores 7 is useless.

**Calibrate on the user's own file first.** Read `job-preferences.md` in full before scoring: "About me", "Roles I want", and especially **"Scoring"**. That section holds the user's own examples of what scores high, location adjustments, and the minimum score to add. It overrides the general defaults below. The user's resume PDF is in the project root (gitignored) if you need more detail.

The script computes **combined = 0.6 × fit + 0.4 × interest**. Fit counts a bit more.

## Fit: how well the user matches what the job asks for

Compare the posting's requirements and responsibilities with the user's actual background: years of experience, domain, skills and education.

| Score | Meaning |
|---|---|
| 9–10 | Near-exact match on domain and level, meeting every hard requirement |
| 7–8 | Strong overlap, meets the requirements, one modest gap (adjacent domain, different asset class, unfamiliar but learnable stack) |
| 5–6 | Credible, but stretching: asks a year or two more than the user has, a production stack the user hasn't used, or a domain needing ramp-up |
| 3–4 | Big gaps: far more experience required, a required degree the user lacks, or deep specialist experience the user doesn't have |
| 0–2 | Wrong field or level |

**Default experience rule** (the user's file may refine it): if the posting asks for no more years than the user has, no penalty. Up to about 1.5 years more, take off about 1. Far more (for example "5+" when the user has 2–3), cap fit at 4.

## Interest: how much the user would want this job

| Score | Meaning |
|---|---|
| 9–10 | The user's top-priority kind of role, company and location (see "Scoring" in `job-preferences.md`) |
| 7–8 | Clearly in one of the user's target tracks, at a good company, in a preferred location |
| 5–6 | In a target track but less exciting, or in a lower-priority location |
| 3–4 | Mostly off target |
| 0–2 | Something the user said to skip, or below their pay floor |

Apply the user's location and company adjustments from `job-preferences.md`.

## Add or reject?
- **Add** if the posting is open and real, and it meets the minimum in `job-preferences.md` (default: combined ≥ 5.0 and fit ≥ 4).
- **Reject** everything else, with a short reason, e.g. "5+ yrs required", "Chicago only", "closed", "sales role", "wrong company for this board".
- Reject companies the user listed under "Skip these".
- If a feed candidate has `companyVerified: false`, check that the text describes the company named. If it doesn't, reject it with the reason "wrong company for this board".

## The fields you write
- `description`: 1–2 sentences, up to about 300 characters. What the role is, then why it fits the user.
- `scoreNote`: up to about 140 characters. The main reason for the score, plus the main concern, e.g. "Vol desk = direct match; asks 3–5 yrs".
- `tags`: up to 4 short tags, e.g. stage or firm type, domain, key tech.
