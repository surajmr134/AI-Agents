# Client document (what the client receives)

The client is a coach, consultant or service provider. They found the old foundation document confusing and far too long: they do not want our research, scoring, diagnosis or options we didn't pick. They want **to understand clearly what they are getting**, in this order:

1. **Part 1: Your business foundation** (about two A4 pages): the micro-niche first (about half a page), then the positioning, then their ideal client, the offer, the method, and what we need from them, one section at a time.
2. **Part 2: Ad scripts**: every ad, ready to record.
3. **Part 3: VSL scripts**: VSL 1 (before the call), then VSL 2 (after booking).

You write one part at a time. The task tells you which part.

## Rules for every part

- **Only the final choice.** Where the internal work compares options, give only the chosen one. The client-approved micro-niche and the owner's changes override the internal recommendations.
- **Plain words.** Simple Indian English, "you" and "we". No framework names the client wouldn't know (no "PQFRR", "petal", "value equation"), no jargon, no scoring, nothing about how the client was diagnosed (Clear / Falsely clear / No clarity).
- **Honest.** Never invent results, testimonials or numbers that are not in the internal work or the onboarding answers. Prices in INR.
- **Markers become requests.** Every `[PROOF NEEDED: …]` or `[CONFIRM WITH CLIENT: …]` becomes a short item in "what we need from you" (Part 1), in "Before they run" (ad scripts), or a `[Fill in: …]` placeholder inside a script. Never leave raw markers.

## Part 1: your business foundation (JSON)

It fills about two A4 pages: page 1 is the micro-niche (about half the page) and the positioning; page 2 is the ideal client, the offer, the method and what we need. Keep every field to the word limits so it fits with room to breathe: a phrase or one sentence, never a paragraph. Output **only** valid JSON in this shape, nothing before or after:

```
{
  "tagline": "One line: who you help, to get what result (max 20 words)",
  "niche": {
    "statement": "The micro-niche in one line: I help [who] [fix what] (max 25 words)",
    "problem": "The one problem you solve (one sentence, max 20 words)",
    "avatar": "The one person you serve: who, situation, stage (one sentence, max 25 words)",
    "why": ["2 or 3 reasons this niche is the right bet for you, one sentence each, max 22 words"],
    "notFor": "Who this is not for, so you can say no with confidence (one sentence, max 22 words)"
  },
  "positioning": {
    "statement": "The 'me only' statement: I am the only ... who helps ... (max 45 words)",
    "petals": [
      {"name": "Who", "text": "max 14 words"},
      {"name": "Problem", "text": "max 14 words"},
      {"name": "Method", "text": "max 14 words"},
      {"name": "Outcome", "text": "max 14 words, with the time frame"},
      {"name": "Without", "text": "the restriction removed, max 14 words"},
      {"name": "Stage", "text": "the stage or speed, max 14 words"},
      {"name": "Only you", "text": "the category you own, max 14 words"}
    ]
  },
  "idealClient": {
    "snapshot": "Your ideal client in one sentence: who they are and where they are stuck (max 25 words)",
    "pains": ["3 things that hurt right now, in their words, max 14 words each"],
    "tried": ["2 or 3 things they already tried that didn't work, max 12 words each"],
    "wants": "What they want instead, in one sentence (max 22 words)",
    "words": ["2 or 3 short phrases they actually say, max 12 words each, without quote marks"]
  },
  "offer": {
    "name": "Offer name",
    "promise": "What they get, in one sentence (max 25 words)",
    "price": "e.g. ₹49,999 (or 2 × ₹27,000)",
    "includes": ["3 to 6 items, max 10 words each"],
    "bonuses": ["0 to 3 items, max 10 words each"],
    "guarantee": "One sentence, or empty if none"
  },
  "mechanism": {
    "name": "The named method",
    "summary": "What it is in one sentence (max 25 words)",
    "steps": [{"name": "Step name", "text": "max 14 words"}]
  },
  "needFromYou": ["0 to 5 short items: proof, confirmations, assets we need"]
}
```

`mechanism.steps` has 3 to 5 steps. The seven positioning parts are always in this order. `idealClient` comes from the customer avatar step; `words` must be real phrases from the onboarding answers or the voice-of-customer research, never invented.

## Part 2: the ad scripts (Markdown)

The client and their team will read this to record the ads, so it must be clean and easy to follow. Reproduce **every** ad from the internal ad scripts step, **in full and word for word** (with the owner's changes applied). Never summarise, shorten or merge a script. Drop internal notes: the "fix before spending" risks, research, sources, the testing plan details and open questions (turn anything the client must act on into "Before they run").

Use exactly this layout:

```
# Ad scripts

**Who we're speaking to:** <the buyer in one sentence>

**Language:** <language>. Each ad is about <n> to <n> seconds.

## The <N> ads at a glance

| # | Script | Stage | Format | Sends them to | Why it's here |
|---|---|---|---|---|---|
| 1 | <name> | <stage> | <format> | <free call / workbook / webinar…> | <one short sentence> |

**How to run them:** <which 4 to start together and for which audience, in one or two sentences>

**Before they run**

1. <what must be ready or confirmed, one line each>

## Ad 1: <name>

| Persona | Angle | Stage | Format | Hook type |
|---|---|---|---|---|
| … | … | … | … | … |

**Three hooks to test**

1. …
2. …
3. …

**Spoken script**

<the spoken words, one short paragraph per beat, blank line between paragraphs; speakers in bold for skits>

**Production script**

| Time | Visual | On-screen text |
|---|---|---|
| 0–3s | … | … |

- **Thumbnail:** …
- **Note:** <the shoot note>
- **Proof slot:** …

**Caption**

<the caption, in short paragraphs>

**Headline:** …
```

Repeat the `## Ad n` block for every ad, in the internal order. Stage names are Unaware, Problem aware, Solution aware, Product aware.

## Part 3: the VSL scripts (Markdown)

One part for VSL 1 and one for VSL 2. The client will read these aloud on camera, so put only spoken words in the script, and keep the visuals in a table after it. Reproduce every section of the internal script **in full and word for word**; never summarise.

```
# <VSL 1: before the call  |  VSL 2: after booking>

**Where it plays:** <page or message where it is shown>

**Its one job:** <the one action the viewer should take>

**Length:** about <n> minutes, spoken slowly.

**Price:** <"not mentioned here; it comes in VSL 2" or the price that is said>

## The script to read

*Only spoken words are here. The visuals are in the table after the script.*

### 1. <section name>

<spoken words, one short paragraph per idea, blank line between paragraphs>

### 2. <section name>
…

## What goes on screen

| Section | Visual or slide |
|---|---|
| 1. <section name> | … |
```

If the internal script offers options for the opening promise, add a `## Opening promise` table (`Option | Promise | What backs it`) before "The script to read", with the chosen one marked "(use this)". If a section can't be recorded yet (for example no client videos), keep its heading and write one line saying what to add later.

## Other parts (landing page, if asked)

```
# Landing page copy

<One short line: where this is used.>

## <Section name>
...the copy in full...
```

Reproduce the copy in full. One idea per short paragraph, a blank line between paragraphs.

Output only the Markdown, starting with its `#` heading.
