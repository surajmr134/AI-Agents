# Delivery Tracker

One tool for client delivery at HT Syndicate: milestones and delays, weekly review calls, attendance, client results, the Meta Command Centre, Meta budgets, payments, plan lifecycle and automatic reminders. Everything can be viewed across all clients together (macro) or for one client (micro), by week, month or year, with the change against the previous period and the same period last year.

- **The page:** `index.html` (one self-contained file). Open it straight from GitHub Pages: `https://surajmr134.github.io/AI-Agents/delivery-tracker/`
- **The database:** one Google Sheet, with the Apps Script in `apps-script/Code.gs`. The Sheet also runs the automatic jobs.

Until the Sheet is connected, the page keeps data in your browser only. Use **Load sample data** in Settings to look around.

## What's in it

| Page | What it shows |
|---|---|
| Dashboard | Live / new / renewal-due / ended clients, stuck clients, low Meta budgets, overdue payments, our billing and cash, all clients' results and Meta numbers, where clients are in delivery, delays by us vs clients, review-call show rate, a "needs attention" list |
| Clients | Every client with plan, status, current stage, plan end, Meta budget left, last review call, paid vs contract. Each client has its own tabs: overview, milestones, review calls, attendance, results, Meta ads, Meta budget, payments, reminders. **Renew / upgrade** extends the term and adds the payment |
| Milestones | The step every live client is on, who it's waiting on (us or the client), days overdue, and which steps run late most often |
| Meta Command Centre | Spend, impressions, reach, clicks, CTR, CPC, CPM, leads, CPL, purchases, cost per purchase, purchase value, ROAS, by week / month / year, for all clients or one, plus a client-by-client comparison and every client's budget runway |
| Results | Client's ad spend, leads, CPL, sales, cost per sale, revenue, cash collected, ROAS, by week / month / year |
| Review calls | Every weekly 1:1, what was discussed, action items, and whether it was held, missed by us, or a client no-show |
| Attendance | Live calls (Wed & Fri), daily mock call rooms and 1:1s: attended / missed per client. Each client has a printable **Mirror report** with their attendance, action items done, and steps they delayed |
| Payments | What clients owe HT Syndicate, billed vs collected by period and plan, outstanding and overdue |
| Reminders | What goes out today and the log of everything sent |
| Settings | Connection, plans, delivery steps, team, attendance sessions, reminder email wording, backup/restore |

Plans: HTSyndicate VIP (90 days counted from the first lead on the client's calendar, ₹1,49,999), Platinum (not set yet), Sales Circle (90 days, ₹89,999 + GST). Edit them in Settings.

## Set up the Google Sheet (10 minutes, once)

1. Create a new Google Sheet, e.g. "HT Syndicate Delivery Tracker", from the Google account that should send the reminder emails.
2. **Extensions → Apps Script.** Delete the sample code, paste the whole of [`apps-script/Code.gs`](apps-script/Code.gs), save.
3. **Project Settings** (gear icon) → Time zone: **(GMT+05:30) India Standard Time**.
4. Back in the editor, choose the function **`setup`** in the toolbar and click **Run**. Approve the permissions. The log shows the **passcode**. The Sheet now has one tab per table and the daily jobs are scheduled.
5. **Deploy → New deployment → Web app.** Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the **Web app URL**.
6. Open the tracker → **Settings → Connection**: paste the URL and the passcode → **Save and connect**. Share the URL of the page and the passcode with the team.
7. If you'd already entered data in the browser, click **Copy this browser's data to the Sheet** in Settings → Data.

After changing `Code.gs` later: paste the new version, then **Deploy → Manage deployments → Edit → Version: New version → Deploy** (the URL stays the same).

## One team password (nobody types keys)

Once this is set up, anyone who opens the site enters **one team password** the first time, and everything connects: the Google Sheet, Claude (Foundation Builder), Meta and the onboarding form. The browser remembers it.

The keys never go into the page or into GitHub (this repository is public, and a Claude key found in a public repository is switched off automatically). They stay in the Sheet's **Script properties**, and the Sheet hands them only to someone who has entered the team password.

1. In the Sheet: **Extensions → Apps Script → Project Settings → Script properties**. Add:
   - `CLAUDE_API_KEY`: the Claude API key (platform.claude.com → API keys)
   - `META_TOKEN`: the Meta system-user token (as below), if you use the Meta Command Centre
   - `FORM_SYNC_URL` and `FORM_SYNC_KEY`: the Foundation Builder's Google Form sync link and key, if you use it
2. Paste the latest `apps-script/Code.gs`, then **Deploy → Manage deployments → Edit → Version: New version → Deploy**.
3. Put the web app URL in [`team.json`](team.json) (`"sheetUrl": "https://script.google.com/macros/s/…/exec"`) and run `node delivery-tracker/build.mjs`. The URL is safe to publish: it does nothing without the password.
4. The team password is the Sheet's **passcode** (menu **Delivery Tracker → Show passcode**). Share it only with the team.

To change the password, edit `PASSCODE` in Script properties: every browser is asked for the new one the next time it opens the site. To remove access from one computer: **Settings → Lock this browser**. While `team.json` has no URL, the site works as before (Settings → Connection).

## Meta Command Centre: live from Meta

The Meta Command Centre reads straight from Meta in the browser. No Google Sheet or script is involved.

1. Get a Meta access token with `ads_read`. The token needs access to every client ad account. For a token that doesn't expire, use **Meta Business Settings → Users → System users → Add**. Make the system user an admin, assign it all client ad accounts, then click **Generate token** with `ads_read` and expiry set to never.
2. In the tracker, go to **Settings → Meta**. Paste the token, then click **Save and pull data**. The token is saved in that browser only and is sent only to Meta.
3. In the **Meta Command Centre**, link each client to their ad account. The page suggests matches by name.

The tracker pulls the last 6 months the first time. After that it refreshes by itself when it's opened and every 3 hours while it stays open. Daily rows are saved with the rest of the tracker's data, so the weekly, monthly and yearly comparisons keep working. If the ad account has a spending limit, the funds left on it feed the low-budget reminders.

### Meta pack file (no token needed)

A Meta pack is a JSON file of weekly numbers per ad account (spend, impressions, reach, clicks, leads, purchases, purchase value), pulled for you through the Meta MCP connector. In the Meta Command Centre, click **Load Meta pack file** and pick the file. Each ad account is matched to a client, or you can add it as a new client or skip it. Weekly rows are stored with ids `mcpw_<client>_<monday>`. Once live daily numbers arrive for the same client and week (token pull or the Sheet's daily sync), the weekly row is hidden, so nothing is counted twice. Pack files hold client ad data: keep them out of this repository.

## Flow automations

- **Onboarding form → client.** The Sheet's script reads the onboarding Google Form every 15 minutes (script property `FORM_ID`, defaults to the HT Syndicate form) and adds each new response as a client, with the "Onboarding form" step ticked at the submission time. A response from someone already in the tracker (same email or name) just ticks their step. The page also checks the form while open, through the Foundation Builder's form-sync link (Settings → Onboarding form).
- **Milestones are tick boxes.** Milestones page → "Tick off steps", or the client's Milestones tab. Ticking records today's date and time; if the step was late, the delay is put on whoever owned the step (change it under Edit).
- **Daily 9 AM email to each account manager** (Settings → Team) listing their live clients, where each one is, and the last review call. Clients with no manager go to your email.
- **Zoom attendance without logging sessions.** Every past meeting on the Zoom account is read every 3 hours and sorted by Settings → Attendance rules: a fixed meeting ID, a word in the topic, or day + start time with a minimum number of clients present. A meeting with exactly one client is that client's 1:1 and is logged as a held review call. Unmatched names on the Attendance page can be assigned to a client in one click. The Zoom app needs these scopes: `user:read:list_users:admin`, `meeting:read:list_meetings:admin`, `meeting:read:list_past_participants:admin`, `meeting:read:list_past_instances:admin`, `meeting:read:past_meeting:admin`. Optional, if your plan offers it: `report:read:list_meetings:admin` (also catches instant meetings).

After pasting a new `Code.gs`, run **setup** once more: it keeps your data and passcode and adds the new jobs and columns.

## Automations

They all run inside the Sheet's Apps Script and need keys in **Project Settings → Script properties**. Keys go there and nowhere else, never in the page or in chat.

| What | When | Script properties |
|---|---|---|
| Meta ads data per client (optional: only if you also want the Sheet to pull Meta without the page open) | every morning ~7 AM | `META_TOKEN`: a system-user token from the Business Manager that has access to the clients' ad accounts (Business settings → Users → System users → Generate token, with `ads_read`). Put each client's ad account ID on the client. |
| Zoom attendance for live calls and mock rooms | every 3 hours | `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` from a Zoom **Server-to-Server OAuth** app (scopes to read past meetings and participants). Put each recurring meeting ID in Settings → Attendance. Clients are matched by email or name; add other names they join with on the client. |
| Reminder emails | every morning ~9 AM, plus **Send today's reminders now** | none (sent from the Sheet owner's Gmail; 100 a day on a free Gmail, 1,500 on Workspace) |

Reminders that go out:
- **Stuck at a stage:** the current step is more than 2 days past due. If it's the client's step, the client is emailed. If it's ours, the person responsible is. Repeats every 2 days.
- **Renewal due:** 15 days before the plan ends, the client gets a renew-or-upgrade email (once per term).
- **Term ended:** once, after the end date.
- **Meta budget low:** the client's remaining budget covers 3 days of spend or less. Remaining = top-ups logged on the client's Meta budget tab minus Meta spend since.
- **Payment overdue:** the account manager and you are alerted.

Wording and thresholds are in Settings.

## Changing the tool

Source is in `src/`: `logic.js` (shared by the page and the Apps Script), `app.js` (the page), `server.gs.js` (the Apps Script), `styles.css`, `template.html`. After editing, rebuild both outputs:

```
node delivery-tracker/build.mjs
```
