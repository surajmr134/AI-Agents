# Foundation Builder

> **Quick start (no server needed):** open [`index.html`](index.html) in Chrome, Edge or Safari, go to **Settings**, paste your Anthropic API key, and start. It is one self-contained file: all code, styles, frameworks and the questionnaire are inside it. Clients are saved in that browser (use **Back up** to keep a copy or move to another computer). Edit the source in `single-file/` and rebuild with `npm install && node single-file/build.mjs`.
>
> The rest of this README describes the hosted web-app version (`src/`, `public/`), which does the same thing on a server.

A web app that turns a client's onboarding answers into the agency's complete marketing foundation, built strictly on the agency's own frameworks:

| # | Step | Framework file | Web research |
|---|---|---|---|
| 0 | Client diagnosis (Clear / Falsely clear / No clarity, gaps, questions for the onboarding call) | `frameworks/01-diagnosis.md` | – |
| 1 | Micro-niche (categories → subcategories → 6-point scoring with inverse competition → top 3 → pick) | `frameworks/02-micro-niche.md` | ✓ |
| 2 | Positioning (7-petal "me only" wheel, all 6 petals combined) | `frameworks/03-positioning.md` | ✓ |
| 3 | Customer avatar (PQFRR, 10 angles, 11 pm thoughts, voice-of-customer bank) | `frameworks/04-avatar.md` | ✓ |
| 4 | Offer (value equation, worked deep; INR pricing, guarantee, bonuses, MAGIC name) | `frameworks/05-offer.md` | ✓ |
| 5 | Ad scripts (12 scripts, 3 per awareness stage, each a different persona, angle and format; per script: 3 hooks, spoken script, production table, thumbnail, shoot note, proof slot, caption, headline; + testing plan) | `frameworks/06-ad-scripts.md` | ✓ |
| 6 | Landing page copy (FunnelFix call-booking framework, exact output template) | `frameworks/07-landing-page.md` | – |
| 7 | VSL 1 script (bold claim → … → CTA) | `frameworks/08-vsl1.md` | – |
| 8 | VSL 2 script (20–30 min post-booking pitch, slides, WhatsApp reminders) | `frameworks/09-vsl2.md` | – |

`frameworks/00-core.md` holds the rules that apply to every step (honesty, India/INR context, the three client types, tone).

## How it works

1. The client fills the Google Form (see **Onboarding questionnaire** below).
2. In the app: **New client** → upload the form's response CSV and pick their row, upload a filled-in Word document (.docx; single-file tool), or type the answers in. Paste call notes, transcripts, DMs and testimonials into **Extra notes**.
3. Generate the steps in order. Each step receives the intake **plus the output of every earlier step**, so the avatar is built for the chosen niche, the offer delivers the positioning, the ads use the avatar's 11 pm thoughts, and so on.
4. After each step, write **Your decisions** (e.g. "Go with niche #2, client confirmed passion 9"). Decisions override the draft and are passed to every later step. You can also **Regenerate with feedback**, edit the text directly, restore previous versions, and mark steps approved.
5. **Run this + all remaining** generates everything back to back, accepting each recommendation as-is. Useful for a first full draft; then refine step by step.
6. Export the whole foundation, or a single step, as **.docx** (opens in Google Docs/Word) or **.md**. For the client, the **Client document** (single-file tool) writes a clean version in this order: Part 1, the business foundation on 2 pages (micro-niche, positioning, ideal client, offer, method, what we need); Part 2, every ad script; Part 3, VSL 1 and VSL 2 (prompt: `frameworks/10-client-document.md`).

Generation runs on the server, so you can close the tab and come back. Steps that research show a live status ("Researching: …"), a summary of Claude's reasoning, and the list of sources used.

### How the three client types are handled

The diagnosis step classifies the client from the substance of their answers (not their self-rating) using the diagnostic block in section 4 of the questionnaire. The micro-niche and positioning steps then:
- **Clear:** stress-test and sharpen their niche/positioning, scored against alternatives.
- **Falsely clear:** show why it's "me too", then generate sharper options close to their direction.
- **No clarity:** generate options from scratch from their background, proof and passions.

## Onboarding questionnaire

- Readable version (sections, exact question text, field types, required flags): [`docs/onboarding-questionnaire.md`](docs/onboarding-questionnaire.md)
- **Build the Google Form automatically:** open [script.google.com](https://script.google.com) → New project → paste [`intake/create-google-form.gs`](intake/create-google-form.gs) → run `createFoundationForm` → approve. The log prints the edit link and the link to send clients.
- In the form's **Responses** tab, link it to a Google Sheet. To start a client: File → Download → CSV, then import it in the app. Or connect the form once with [`intake/form-sync.gs`](intake/form-sync.gs) (steps inside the file, and in the tool under Settings → Google Form sync): new responses then appear as clients automatically.
- The questions live in [`intake/questionnaire.json`](intake/questionnaire.json). After editing it, run `npm run build:form` to regenerate the Markdown and the Apps Script. The in-app form uses the JSON directly. Old CSVs still import fine: answers are stored as question/answer pairs.

## Run it locally

Requires Node 20+.

```bash
npm install
cp .env.example .env      # add ANTHROPIC_API_KEY and APP_PASSWORD
npm run dev               # http://localhost:3000
```

Set `MOCK_LLM=1` to click through the whole app without calling the API.

## Deploy

It's a standard Node web server with a `Dockerfile`. In the `AI-Agents` repo it lives in the `foundation-builder/` folder, so set the host's **root directory** to `foundation-builder`. It needs a host that allows long requests (a full research step can take several minutes) and a **persistent disk** for `DATA_DIR`, where client projects are saved as JSON files. Good fits: Render (Web Service + Disk mounted at `/data`), Railway (with a Volume), Fly.io, or any VPS. Serverless hosts with short time limits (e.g. Vercel functions) are not a good fit.

Environment variables (see `.env.example`):

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key |
| `APP_PASSWORD` | Password prompt for the whole app. **Set this before deploying**; the browser asks for it (any username). |
| `CLAUDE_MODEL` | Default `claude-opus-5-5` |
| `CLAUDE_EFFORT` | `low` … `max`, default `high` (deeper thinking costs more) |
| `DATA_DIR` | Where projects are stored (`/data` in Docker) |
| `ALLOW_FRAMEWORK_EDITS` | `0` disables editing frameworks from the browser |

## Changing how the tool thinks

Every framework is a plain Markdown file in `frameworks/`. Edit them in GitHub (permanent) or in the app's **Frameworks** page (applies immediately; on hosts that reset files on deploy, copy your changes back into the repo). Step order, research limits and per-step task lines are in `src/pipeline.ts`.

**VSL 1** follows the agency's section framework as written (sections 5, 6, 7 and 12 are intentionally skipped). **VSL 2** follows the 14-part post-booking structure in `frameworks/09-vsl2.md`; edit that file to change it.

## Cost

Each step is one Claude call (Opus, adaptive thinking, with web search on research steps). Token use is shown under each step. As a rough estimate, a full 9-step foundation costs a few US dollars to around ten, depending on intake length, research depth and `CLAUDE_EFFORT`.

## Code map

```
frameworks/          the agency's frameworks (prompts) – edit these
intake/              questionnaire.json (source of truth) + generated Google Apps Script
docs/                generated questionnaire document
src/server.ts        Express API, password protection, SSE streaming, exports
src/pipeline.ts      step definitions and prompt assembly (intake + earlier steps + decisions)
src/llm.ts           Claude call: streaming, adaptive thinking, web search, refusal fallback, pause/resume
src/jobs.ts          background runs, "run all", stop
src/export.ts        Markdown and .docx export
src/store.ts         JSON-file project storage
public/              the web UI (no build step)
```
