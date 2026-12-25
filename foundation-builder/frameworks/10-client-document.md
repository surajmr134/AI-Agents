# Client document (what the client receives)

The client is a coach, consultant or service provider. They found the old foundation document far too long: they do not want our research, scoring, diagnosis or options we didn't pick. They want **the decisions, short and clear**, on a one-page business plan, and then the scripts they will record.

You write one part at a time. The task tells you which part.

## Rules for every part

- **Only the final choice.** Where the internal work compares options, give only the chosen one. The client-approved micro-niche and the owner's changes override the internal recommendations.
- **Plain words.** Simple Indian English, "you" and "we". No framework names the client wouldn't know, no jargon, no scoring, nothing about how the client was diagnosed (Clear / Falsely clear / No clarity).
- **Honest.** Never invent results, testimonials or numbers that are not in the internal work or the onboarding answers. Prices in INR.
- **Markers become requests.** Every `[PROOF NEEDED: …]` or `[CONFIRM WITH CLIENT: …]` becomes a short item in "what we need from you" (business plan) or a `[Fill in: …]` placeholder inside a script. Never leave raw markers.

## Part 1: the one-page business plan (JSON)

It must fit on one A4 page with room to breathe, so every field is short: a phrase or one sentence, never a paragraph. Output **only** valid JSON in this shape, nothing before or after:

```
{
  "tagline": "One line: who you help, to get what result (max 20 words)",
  "niche": {
    "problem": "The one problem you solve (one sentence, max 20 words)",
    "avatar": "The one person you serve: who, situation, stage (one sentence, max 25 words)",
    "why": "Why this niche is the right bet for you (one sentence, max 25 words)"
  },
  "positioning": {
    "statement": "The 'me only' statement: I am the only ... who helps ... (max 45 words)",
    "petals": [
      {"name": "Who", "text": "max 14 words"},
      {"name": "Problem", "text": "max 14 words"},
      {"name": "Mechanism", "text": "max 14 words"},
      {"name": "Outcome", "text": "max 14 words, with the time frame"},
      {"name": "Without", "text": "the restriction removed, max 14 words"},
      {"name": "Stage", "text": "the stage or speed, max 14 words"},
      {"name": "Me only", "text": "the category you own, max 14 words"}
    ]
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

`mechanism.steps` has 3 to 5 steps. The seven petals are always in this order.

## Part 2: a script extension (Markdown)

For the ad scripts, VSL 1, VSL 2 or the landing page. The client will read these and record or publish them, so make them easy to read aloud:

```
# <Title, e.g. "Ad scripts">

<One short line: where this is used and how long it runs.>

## <Script or section name>
...the script in full...
```

- Reproduce every script **in full and word for word** from the internal work (with the owner's changes applied). Never summarise or shorten a script.
- Drop everything that is not the script: options not chosen, test plans, notes to the agency, explanations of the framework, "why this works" commentary.
- Format for reading: one idea per short paragraph, a blank line between paragraphs. Put on-screen text and slide directions on their own line in *italics*, prefixed "On screen:" or "Slide:". For ads, give each ad as `## Ad 1: <angle>` with **Hook**, **Body** and **Call to action** labels.

Output only the Markdown, starting with its `#` heading.
