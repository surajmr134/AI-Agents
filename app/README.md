# HT Syndicate Team App (code)

Node.js + Express server (TypeScript in `src/`) and a plain-JavaScript web page (`public/`, no build step).

## How the team uses it

- **Home**: the tools, plus clients who just filled the client form.
- **Foundation Builder**: client list → open a client → build the 9 parts in order (or "Build this and all remaining parts"). Each part sees the client's answers, every earlier part and the team's *decisions*. Building runs on the server, so closing the page doesn't stop it. Download the whole foundation as a Word file.
- **Questions**: the **client form link** to send to clients (they appear in the list as *New*), and the Google Form script if you prefer Google Forms.
- **Team** (admins): add people, set Admin or Team member, reset passwords.
- **Settings** (admins): the Claude API key (stored on the server, never shown to the team), model, thinking depth, web research level, and the frameworks.

Admins can do everything. Team members can add clients and build foundations, but can't change settings, frameworks or the team.

## Where things live

```
src/server.ts      all web addresses (/api/...), sign-in rules, the client form link
src/auth.ts        team accounts and sign-in (passwords are hashed; sessions are signed cookies)
src/settings.ts    model, thinking depth, research level, API key, client form link
src/pipeline.ts    the 9 Foundation Builder parts and how each prompt is built
src/llm.ts         the Claude call (streaming, web search, retries, friendly errors)
src/jobs.ts        builds run in the background; the page follows along live
src/store.ts       clients saved as JSON files in DATA_DIR/projects
src/export.ts      Word (.docx) and Markdown export
frameworks/        the agency's frameworks: what Claude follows for each part
intake/            the onboarding questions (questionnaire.json)
public/            the screens: index.html + app.js (team app), form.html + form.js (client form), styles.css
```

Data (`DATA_DIR`, `/data` on Render): `projects/`, `users.json`, `settings.json`, `frameworks/` (edits made in the app), `session-secret`. Render snapshots the disk daily.

## Changing things

- **How Claude thinks**: edit a file in `frameworks/` (for everyone, permanently), or use Settings → Frameworks in the app (saved on the server; "Reset to original" returns to the file in `frameworks/`).
- **The questions**: edit `intake/questionnaire.json`. The app, the client form and the Google Form script all use it.
- **A new tool**: add its API routes in `src/server.ts` (or a new file next to it), its screens in `public/app.js` (a new `view…` function and a route), and a card on the Home screen and a link in the top bar in `public/index.html`.

## Settings for the server (environment variables)

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key. Optional: admins can paste it in Settings instead. If set here, it wins. |
| `DATA_DIR` | Where data is saved. Must be on a persistent disk in production (`/data`). |
| `MOCK_LLM=1` | Practice mode: sample text instead of real Claude calls. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | Optional: create the first admin automatically. |
| `SESSION_SECRET` | Optional: fixed secret for sign-in cookies (otherwise one is generated and saved in DATA_DIR). |
| `CLAUDE_MODEL`, `CLAUDE_EFFORT` | Optional starting values; Settings in the app overrides them. |

## Commands

```bash
npm install
npm run dev        # development, http://localhost:3000
npm run build      # compile src/ to dist/
npm start          # run the compiled app
```
