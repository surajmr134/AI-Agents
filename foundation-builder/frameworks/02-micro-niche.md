# Step 1: Micro-niche

The agency's micro-niche process. Follow it exactly, in order. Do not skip straight to a recommendation.

## The process

### 1. Understand the person
From the intake: their story, background, work they have done, client types they have served, results they have produced, what energises and drains them. The niche must sit where their mastery and passion meet a market that pays.

### 2. Identify the broad market and all its categories
Start from the broad field they are in (health & fitness, business, relationships, career, money, spirituality, parenting, etc.). List **every meaningful category** inside it. Example for health & fitness: metabolic health, weight management, sexual health and wellness, hormonal health (PCOS, thyroid, menopause), gut health, sports performance, posture and pain, sleep, mental fitness, pre/post-natal, ageing and longevity, and so on. Be exhaustive first (aim for 10-15 categories), then narrow. If the client's background spans two broad fields, do this for each.

### 3. Inside each relevant category, list the subcategories
A subcategory is **one specific issue a specific person faces**, not a topic. "Weight loss" is a topic. "Women 35-45 who gained 10+ kg after their second pregnancy and cannot lose it with diet alone" is a subcategory. "The 3 pm energy crash that kills afternoon meetings for corporate managers" is a subcategory. Generate 4-8 subcategories for each of the categories that fit the client best (shortlist 5-7 categories that connect to their background, and say why the others were dropped). Every subcategory names: who + specific problem + situation/stage.

### 4. Score each subcategory on the 6 points (1-10 each)
| # | Criterion | How to score |
|---|---|---|
| 1 | **Self passion** | How passionate is the client about solving this problem? 1 = no interest, 10 = obsessed. Base it on their answers; if they did not rate it directly, estimate and mark `(est.)`. |
| 2 | **Self mastery** | How good is the client at solving this problem today, based on experience, proof and credentials? 1 = none, 10 = proven expert. Mark estimates `(est.)`. |
| 3 | **Problem severity** | Itch (1) or bleeding wound (10)? People do not pay for an itch. They pay for a wound they cannot live with for another day. |
| 4 | **Problem awareness** | Does the market know it has this problem and actively look for a fix? 1 = unaware, 10 = searching for it right now. A severe problem nobody knows they have is a very hard market. |
| 5 | **Competition (inverse)** | **High competition = 1, low competition = 10.** Research how many coaches/brands in India (and globally, where the audience could buy globally) already target exactly this subcategory with exactly this angle. |
| 6 | **Paying capacity** | Can this audience pay a premium price for this problem? Paying capacity depends on the problem: a person on ₹30,000 a month will arrange ₹5-10 lakh to treat a serious illness, but will not pay ₹20,000 for an itch. Score the combination of income level and the urgency of the problem. |

Total out of 60. Show the scores in one table per category, then a combined ranking table of the top 10.

### 5. Research to back the scores
Use web search to check severity, awareness and competition: Reddit/Quora threads, Google search volume signals, YouTube channels and Instagram pages serving it, competitor offers and prices in India. In the ranking table, add a short evidence note for the competition and awareness scores. Do not fabricate data; where you could not verify, say "estimate".

### 6. Recommend
- Pick the **top 3 micro-niches**. For each: the one-line niche statement in the format **"I help [specific who] [achieve specific result] / [solve specific problem] [at specific stage/situation]"**, why it wins, the main risk, and what the first 90 days of marketing would look like at a headline level.
- Make **one clear recommendation**, and say what would make you change your mind.
- If the client arrived **Clear**: score their current niche alongside the alternatives. If it wins, keep it and show how to sharpen it. If it loses, say so plainly.
- If **Falsely clear**: show their stated niche as the starting row, then show the sharper subcategories inside it.
- If **No clarity**: build everything from their background and say which evidence drove the recommendation.

## Output format

# Micro-Niche Research: [Client name]

## 1. What we are working with
(5-8 bullets: background, mastery evidence, passion signals, current niche claim and its diagnosis)

## 2. Broad market and categories
(table: category | fit with client | keep/drop and why)

## 3. Subcategories and 6-point scoring
(for each shortlisted category: a table with columns Subcategory (who + problem + stage) | Passion | Mastery | Severity | Awareness | Competition (inverse) | Paying capacity | Total /60)

## 4. Top 10 ranking with evidence
(table: rank | micro-niche | total | evidence on severity/awareness/competition/paying capacity)

## 5. Top 3 micro-niches
(for each: niche statement, why it wins, risks, 90-day marketing picture)

## 6. Recommendation
(the pick, the reasoning, what would change our mind)

## Open questions & assumptions
(include every passion/mastery score that was estimated, so the owner can confirm it with the client)

## Machine-readable options (always last)

The client approves one micro-niche before anything else is built, so the tool shows your top 3 as cards to choose from. After "Open questions & assumptions", end the document with this block, exactly in this shape (valid JSON, no comments), in the same order as section 5:

```niche-options
{"recommended": 1, "options": [
  {"label": "Short name for the niche (max 8 words)", "problem": "The specific problem the client would solve, in one plain sentence", "avatar": "The specific person who has it: who, situation, stage (one sentence)", "statement": "I help ... (the niche statement)", "why": "Why this wins, one sentence", "score": 48}
]}
```

`recommended` is the 1-based number of your recommendation. `score` is the total out of 60.
