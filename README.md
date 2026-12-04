# HT Syndicate Team App

The team's web app. Everyone signs in at one address, works on the same clients, and Claude does the research and writing through the company's Claude API key.

**Tools inside**

| Tool | What it does |
|---|---|
| Foundation Builder | Turns a client's onboarding answers into the full marketing foundation (diagnosis, micro-niche, positioning, PQFRR avatar, offer, ad scripts, landing page, VSL 1, VSL 2) using the agency's frameworks. |

New tools are added inside the same app (see `app/README.md`).

## Put it online

The app runs on any small Linux server with Node.js 20+ and a persistent disk for its data (we use a Hostinger VPS). Step-by-step server setup will be added in `deploy/`. `app/Dockerfile` also works on any Docker host.

## Run it on your own computer

```bash
cd app
npm install
cp .env.example .env     # optional: add the API key, or set MOCK_LLM=1 to practise for free
npm run dev              # open http://localhost:3000
```
