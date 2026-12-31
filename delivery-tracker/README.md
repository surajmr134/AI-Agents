# Delivery Tracker

One tool for client delivery at HT Syndicate: milestones and delays, weekly review calls, attendance, client results, the Meta Command Centre, Meta budgets, payments, plan lifecycle and automatic reminders. Everything can be viewed across all clients together (macro) or for one client (micro), by week, month or year, with the change against the previous period and the same period last year.

- **The page:** `index.html` (one self-contained file). Open it straight from GitHub Pages: `https://surajmr134.github.io/AI-Agents/delivery-tracker/`
- **The database:** one Google Sheet, with the Apps Script in `apps-script/Code.gs`. The Sheet also runs the automatic jobs.

Until the Sheet is connected, the page keeps data in your browser only. Use **Load sample data** in Settings to look around.

## What's in it

| Page | What it shows |
|---|---|
| HTSyndicate | Company executive dashboard (top of the menu): daily / weekly / monthly funnel from ad spend to cash in ₹, function views with the owner User ID, Pawan's HTS Sales Tracker, and Call Analyser practice KPIs (hours, reps, C3 scores, feedback applied) at group and client level |
| Dashboard | Live / new / renewal-due / ended clients, stuck clients, stalled pre-launch (past Day 14), low Meta budgets, overdue payments, our billing and cash, all clients' results and Meta numbers, where clients are in delivery, delays by us vs clients, review-call show rate, a "needs attention" list |
| Needs action | What is overdue today: stalled pre-launch clients and the bottleneck they are stuck on (Foundation, Ad/VSL Shoot, Tech/Funnel, Ads Live), overdue steps, overdue action items, and payments on the Day -3 / 0 / +2 / +3 / +5 / +7 ladder. Assign a tracked reminder to a User ID, or open WhatsApp, mark items done, log a follow-up |
| Clients | **Working with us / Archived / All** switch. Archived lists everyone not working with us now (archived, churned, cancelled); nothing is deleted, and **Archive / Restore to active** sits on each client's page. Every client with plan, status, current stage, plan end, Meta budget left, last review call, paid vs contract. Each client has its own tabs: overview, milestones, review calls, attendance, results, Meta ads, Meta budget, payments, reminders. **Renew / upgrade** extends the term and adds the payment |
| Milestones | The step every live client is on, who it's waiting on (us or the client), days overdue, launch day, bottleneck, and which steps run late most often |
| Meta integration | Connect Meta (token), see which clients are linked, live, or missing fresh data, and link each client to their ad account. Also the Meta pack file, the Sheet's daily sync and CSV / by-hand entry |
| Meta Command Centre | Opens on weekly: spend, impressions, reach, frequency, clicks, CTR, leads and CPL for the chosen week with the change vs the week before, a bar chart for each one over the last 12 weeks (value on every bar), a week-by-week table, a client-by-client comparison, a **Client results from the ads** block (Meta spend and leads next to the sales, revenue and cash from Client results, with CPL, cost per sale, ROAS and cash ROAS, by week and by client) and every client's budget runway. Purchases, CPC, CPM and ROAS sit in a fold below. Monthly and yearly views work the same way |
| Client results | Every deal clients closed (date, type, deal value, amount received, note), day by day for the last 30 days, all clients ranked, plus ad spend, leads, CPL, sales, cost per sale, revenue, cash collected and ROAS by week / month / year. **+ Add deal** logs a new one |
| Review calls | Every weekly 1:1, a 2-line preview of what was discussed, full notes in a drawer, action items, and whether it was held, missed by us, or a client no-show |
| Attendance | Live calls (Wed & Fri), daily mock call rooms and 1:1s: attended / missed per client. Each client has a printable **Mirror report** with their attendance, action items done, and steps they delayed |
| Payments | What clients owe HT Syndicate, billed vs collected by period and plan, outstanding and overdue, with the late-payment ladder badges and filter chips |
| Reminders | What goes out today, Assign Reminder to a User ID, and the log of everything sent |
| Team | Actionables only: assign to a User ID, pending stages, completion audit, team and per-person SLA metrics |
| Settings | Connection, plans, delivery steps, Users directory (USR-001…), team, attendance sessions, reminder email wording, HTS Sales Tracker Sheet ID, backup/restore |

Plans: HTSyndicate VIP (90 days counted from the first lead on the client's calendar, ₹1,49,999), Platinum (not set yet), Sales Circle (90 days, ₹89,999 + GST). Edit them in Settings.

## Deals and archived clients

- **Deals** are rows in the `performance` table with an id starting `deal_`: `weekStart` holds the deal date, `sales` 1 for a counted close (0 for a part payment, summary or unclear post), `revenue` the deal value, `cash` the amount received and `notes` "Type · note". They carry no ad spend or leads. Deal value counts only counted closes; cash counts every post. In a week where a client has deals, the deals are that week's sales: a weekly row's sales, revenue and cash are left out of the totals (its ad spend and leads still count), so nothing is counted twice. No new Sheet tab or script deploy is needed.
- **Archived** is client status `inactive` (Sheet and script already treat it as "left the program": no reminders, no Call Analyser access). The page shows it as Archived.

## Set up the Google Sheet (10 minutes, once)

1. Create a new Google Sheet, e.g. "HT Syndicate Delivery Tracker", from the Google account that should send the reminder emails.
2. **Extensions → Apps Script.** Delete the sample code, paste the whole of [`apps-script/Code.gs`](apps-script/Code.gs), save.
3. **Project Settings** (gear icon) → Time zone: **(GMT+05:30) India Standard Time**.
4. Back in the editor, choose the function **`setup`** in the toolbar and click **Run**. Approve the permissions. The log shows the **passcode**. The Sheet now has one tab per table and the daily jobs are scheduled.
5. **Deploy → New deployment → Web app.** Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the **Web app URL**.
6. Open the tracker → **Settings → Connection**: paste the URL and the passcode → **Save and connect**. Share the URL of the page and the passcode with the team.
7. If you'd already entered data in the browser, click **Copy this browser's data to the Sheet** in Settings → Data.

### If someone else owns the Sheet (standalone script)

Only the person who created a web-app deployment can update it. If the Sheet belongs to someone else, run the tracker from your own Apps Script project instead:

1. Make sure your Google account can **edit** the Sheet.
2. Go to **script.google.com → New project**, name it (e.g. "HT Tracker"), paste the whole of `Code.gs`, save.
3. **Project Settings** → Time zone **India Standard Time**, then **Script properties → Add**: `SHEET_ID` = the Sheet's ID (the long part of its URL between `/d/` and `/edit`). Add your other keys here too (Zoom, Cashfree), since a new project starts with none.
4. Run **`setup`** and approve. There's no "Delivery Tracker" menu in the Sheet in this mode; use the tracker's buttons instead, and **View → Logs** (or run `showPasscode`) to see the passcode.
5. **Deploy → New deployment → Web app** (Execute as **Me**, access **Anyone**). This gives a **new web app URL**: reconnect in Settings → Connection, then copy a fresh team link from Settings → Team access and re-share your keys there. On the live site, change `TEAM_URL` in `src/app.js` too and add the start of the old URL to `OLD_URLS`: then the plain tracker address keeps working for everyone.

After changing `Code.gs` later: paste the new version, then **Deploy → Manage deployments → Edit → Version: New version → Deploy** (the URL stays the same).

## Team logins (one per person)

Each team member logs in with their **own name and password** and sees only their department's pages. The Apps Script checks the password and sends their browser only the tables those pages use, and accepts writes only to those tables. Admins see and change everything.

| Department | Pages |
|---|---|
| Admin | everything, including Settings |
| Marketing | Needs action, Clients, Milestones, Build foundation, Meta Command Centre, Meta integration, Client results, Review calls |
| Tech & funnel | Everything, like an admin: all pages, Settings and the saved keys (script version 18) |
| Business coach & accounts | Dashboard, Needs action, Clients, Milestones, Payments, Review calls, Attendance, Client results, Reminders |
| Sales | HTSyndicate |

- An admin sets each person's department and password in **Settings → Team & access → Team logins**. People change their own password from the side menu.
- Passwords are stored hashed in the Apps Script's Script properties (`USER_LOGINS`), never in the Sheet or this repo. Logins last 30 days; six wrong tries lock that name for 15 minutes.
- The team password still works as the **admin key**. Once everyone has a personal login, change the team password (at least 10 characters) and keep it with the admins only. Changing it logs out everyone who logged in with the old one.
- From script version 11, the browser swaps the team password for a 30-day login and doesn't keep the password, and the page never puts a login in a web address. Ten different wrong team passwords lock it for 15 minutes; people already logged in and personal logins are not affected.
- From script version 13, a login answer also carries the data, the script opens the Sheet once per request, and a department login only reads the tables it may see. The page keeps its browser copy one table at a time and skips the redraw when a refresh brings nothing new.
- Shared keys (Meta token, form sync, Claude key) are removed from a browser when it logs out, except keys typed in only there. When someone leaves the team, also replace the keys at Meta and Anthropic: a removed copy can still have been written down.
- Needs the new `Code.gs` deployed (script version 6). Until then the page shows the old team-password login only.

### Sign-up without an invite email

The login page has a **Sign up** link: a full name, a department, a user name and a password, or a Google account and a department. **With the special word** (script version 17) a new person gets in at once, in the department they pick, without approval:

- **Email and password**: they type the word, get a 6-digit code by email (15 minutes, 5 tries), type it and are in.
- **Google**: the word only. Google has already checked the address.

An admin sets the word in **Settings → Team & access → Special word for sign-up**. It is kept in Script property `TEAM_WORD` and must never be written in this public repository. Capitals and spaces don't matter. **Tech has a word of its own** (`TECH_WORD`), because Tech sees and changes everything: the team's word doesn't work for Tech, and until an admin saves a Tech word nobody can sign up as Tech. After 15 wrong words sign-up closes until 6 hours pass without another, or until an admin saves the word again. The word is checked before any email is sent, at most 25 codes go out an hour, and the emails count towards Google's daily limit. Change the word when someone leaves.

Signing up never makes anyone an admin. Someone whose email is already on the team list gets their own place there, with the department an admin gave them. A name on the list is linked only if that person is not an admin and has no login or other email.

**Without a word**, the form asks for a user name instead of an email, and a sign-up opens nothing by itself. It waits in **Settings → Team & access → Waiting for approval** (admins also see a notice on the Dashboard) until an admin checks the department (the one the person picked is filled in) and approves it, as a new person or as someone already on the team list. Requests are kept 30 days, 20 at most, in Script property `SIGNUPS`. Needs script version 9; with an older script the link stays hidden.

### Saved keys in Settings

The GHL token and the Sheet's Meta token are shown in their boxes, and the team password behind an eye button. Meta integration shows the Sheet's Meta token when the browser has none of its own. The page asks for them (`getSavedKeys`) only for an admin; the script refuses every other login. They are kept in memory, not in browser storage. If the script doesn't answer, the page tries three times and then says the keys couldn't be loaded, with a **Try again** button. Needs script version 14.

### Sign everyone out once

Change `LOGIN_EPOCH` in `src/server.gs.js`, rebuild, and deploy the new `Code.gs`. Everyone has to log in again the next time they open the page; accounts and passwords stay. The team password also stays the same, so change it in Settings if only admins should have it.

### Sign in with Google

Shows on the login page once a Google client ID is saved in **Settings → Team & access → Sign in with Google**. Create it in Google Cloud Console as an OAuth client ID of type **Web application** with the authorised JavaScript origin `https://surajmr134.github.io`. A Google account whose email is on the team list gets straight in; any other account signs up first (see above).

## Meta Command Centre: live from Meta

The Meta Command Centre reads straight from Meta in the browser. No Google Sheet or script is involved.

1. Get a Meta access token with `ads_read`. The token needs access to every client ad account. For a token that doesn't expire, use **Meta Business Settings → Users → System users → Add**. Make the system user an admin, assign it all client ad accounts, then click **Generate token** with `ads_read` and expiry set to never.
2. In the tracker, open **Meta integration** (under Performance in the menu). Paste the token, then click **Save and pull data**. The token is saved in that browser only and is sent only to Meta.
3. On the same page, link each client to their ad account. The page suggests an account only when a whole, distinctive word fits that one client and no other, and the filters show who is not linked yet or has no fresh data.

The tracker pulls the last 6 months the first time. After that it refreshes by itself when it's opened and every 3 hours while it stays open. Daily rows are saved with the rest of the tracker's data, so the weekly, monthly and yearly comparisons keep working. Each pull also asks Meta for the reach of every Monday-to-Sunday week (kept in that browser), because adding up daily reach counts a person once per day. The Command Centre's weekly reach and frequency (impressions ÷ reach) use those weekly figures; monthly and yearly reach still add up daily reach. If the ad account has a spending limit, the funds left on it feed the low-budget reminders.

### Meta pack file (no token needed)

A Meta pack is a JSON file of weekly numbers per ad account (spend, impressions, reach, clicks, leads, purchases, purchase value), pulled for you through the Meta MCP connector. On the Meta integration page, click **Load Meta pack file** and pick the file. Each ad account is matched to a client, or you can add it as a new client or skip it. Weekly rows are stored with ids `mcpw_<client>_<monday>`. Once live daily numbers arrive for the same client and week (token pull or the Sheet's daily sync), the weekly row is hidden, so nothing is counted twice. Pack files hold client ad data: keep them out of this repository.

## Flow automations

- **Onboarding form → client.** The Sheet's script reads the onboarding Google Form every 15 minutes (script property `FORM_ID`, defaults to the HT Syndicate form) and adds each new response as a client, with the "Onboarding form" step ticked at the submission time. A response from someone already in the tracker (same email or name) just ticks their step. The page also checks the form while open, through the Foundation Builder's form-sync link (Settings → Onboarding form).
- **Small questions in the same form.** Run `splitBigQuestions` once from the Apps Script toolbar. In the current Google Form it gives every question a professional, numbered wording and turns each big question into a topic heading with small sub-questions such as 2.1a and 2.1b (`foundation-builder/intake/small-questions.json`). No question is deleted, so earlier responses keep their answers; they are also copied to the Sheet tab `form_backup` first and compared afterwards. If it stops for time, run it again: it carries on. The Foundation Builder joins the small answers back under the original question. Google still limits the size of one response: 30,000 characters in all answers together went through in a test, 45,000 did not (measured 2026-12-30).
- **Questionnaire in 4 forms.** Google rejects a response when the whole form's text gets too long, so the questionnaire is split into 4 linked forms. Run `buildOnboardingForms` once from the Apps Script toolbar (source: `src/forms.gs.js`): it copies the current form 4 times, trims the sections, links everything to one Sheet, tests each form through its public link with 1,000 characters in every long answer, deletes the test entries and saves the ids in script property `FORM_PARTS`. Results are in the "Form setup log" tab of the responses Sheet. A client's 4 parts are matched by email (then by exact full name). The client is added after Part 1; the "Onboarding form" step is ticked once all 4 parts are in. The Foundation Builder reads the same merged answers through the tracker's web app, so deploy a new version after pasting.
- **Milestones are tick boxes.** Milestones page → "Tick off steps", or the client's Milestones tab. Ticking records today's date and time; if the step was late, the delay is put on whoever owned the step (change it under Edit).
- **Daily 9 AM email to each account manager** (Settings → Team) listing their live clients, where each one is, and the last review call. Clients with no manager go to your email.
- **Zoom attendance without logging sessions.** Every past meeting on the Zoom account is read every 3 hours and sorted by Settings → Attendance rules: a fixed meeting ID, a word in the topic, or day + start time with a minimum number of clients present. A meeting with exactly one client is that client's 1:1 and is logged as a held review call. Unmatched names on the Attendance page can be assigned to a client in one click. The Zoom app needs these scopes: `user:read:list_users:admin`, `meeting:read:list_meetings:admin`, `meeting:read:list_past_participants:admin`, `meeting:read:list_past_instances:admin`, `meeting:read:past_meeting:admin`. Optional, if your plan offers it: `report:read:list_meetings:admin` (also catches instant meetings).

After pasting a new `Code.gs`, run **setup** once more: it keeps your data and passcode and adds the new jobs and columns.

### HTS Sales Tracker (Pawan)

Since 27 December 2026 this sheet is **no longer synced**. The HTSyndicate page takes sales from GoHighLevel, cash from Cashfree and ads from Meta, every hour or with **Sync All Now**. The old import is still in the script (`syncSales`) and runs only if someone starts it by hand: it reads the workbook set as the Sales Tracker Sheet ID, which must be shared with the Google account that owns the script. It copies `Data - *`, `Sales - *`, `Leads`, `HTS - Call Booking`, `Cashfree - *` and `*Optin Form` into `hts_*` tabs. Blank daily rows (all spend / leads / calls / closes / revenue / cash empty) are skipped so end-of-month placeholders do not flatten the totals. The original 12 delivery tabs stay as they are. Until the Sheet is connected, **Load sample data** fills invented numbers so every view works.

### Sales Call Analyser (client practice)

Each client gets a unique access code (`HTS-` plus 8 characters) on the **Sales Practice** tab. They sign in to [call-analyser.apps.grok.bot](https://call-analyser.apps.grok.bot) with **their own email + that code**. That is not the Delivery Tracker team password, and not a Grok account. Failed logins return a generic `Access denied`. Send a `session_id` with each practice log so a retry does not count the same call twice.

The Call Analyser checks access on this Sheet's web app **without** the team passcode. Use **POST** only, so the access code is not written into the URL:

- `POST` `action=checkClientAccess` with `email` + `code` (or `client_id` + `code`). Returns `{ allowed: true, client_id, client_name, email, status }` only while the client is active. Paused, cancelled, churned, dropped, inactive, term-ended, or manually revoked clients get `{ allowed: false, reason: "Client status is …", status }` so access drops automatically.
- `POST` `action=logCallAnalyser` with the same login plus `activity_type` (`mock_call` | `call_audit` | `feedback_applied`), `call_type`, `duration_minutes`, `score`, `feedback_applied`, `feedback_total`, `prospect_type`, `blind_spots`, and optional `session_id`. Rows land in `call_analyser_logs` and show on HTSyndicate → Call Analyser and on each client's Sales Practice card.

After pasting a new `Code.gs`, run **setup** once more so the `call_analyser_logs` tab and the `analyser_code` / `analyser_access` columns are added.

Hourly `syncAllSources` pulls Cashfree (see below) and:
- **GoHighLevel** opportunities + notes for location `jx2ii2eT5tFVIa9Hi8Lt`, pipeline `VSU3QJFyvf0qTEPZNZYw` (`location_id`, `pipeline_id`, `getNotes=true`). Set `GHL_API_TOKEN` in Apps Script Script properties or HTSyndicate → Settings. Never commit the token.
- **Meta Ads** for HTSyndicate account `act_852524426835843` only (never GRYD CO `act_230070519735025`): daily spend, impressions, reach, clicks, CPC, leads and CPL into `hts_daily`. Needs `META_TOKEN`.

## Automations

They all run inside the Sheet's Apps Script and need keys in **Project Settings → Script properties**. Keys go there and nowhere else, never in the page or in chat.

| What | When | Script properties |
|---|---|---|
| Meta ads data per client (optional: only if you also want the Sheet to pull Meta without the page open) | every morning ~7 AM | `META_TOKEN`: a system-user token from the Business Manager that has access to the clients' ad accounts (Business settings → Users → System users → Generate token, with `ads_read`). Put each client's ad account ID on the client. HTSyndicate marketing uses `act_852524426835843` only. |
| GHL opportunities, setter/closer notes, HTS Meta ads and Cashfree | every hour (`syncAllSources`) | `GHL_API_TOKEN`, optional `GHL_LOCATION_ID` / `GHL_PIPELINE_ID`, `META_TOKEN`, Cashfree keys (see below). |
| Zoom attendance for live calls and mock rooms | every 3 hours | `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` from a Zoom **Server-to-Server OAuth** app (scopes to read past meetings and participants). Put each recurring meeting ID in Settings → Attendance. Clients are matched by email or name; add other names they join with on the client. |
| Reminder emails | every morning ~9 AM, plus **Send today's reminders now** | none (sent from the Sheet owner's Gmail; 100 a day on a free Gmail, 1,500 on Workspace) |

Reminders that go out:
- **Stuck at a stage:** the current step is more than 2 days past due. If it's the client's step, the client is emailed. If it's ours, the person responsible is. Repeats every 2 days.
- **Renewal due:** 15 days before the plan ends, the client gets a renew-or-upgrade email (once per term).
- **Term ended:** once, after the end date.
- **Meta budget low:** the client's remaining budget covers 3 days of spend or less. Remaining = top-ups logged on the client's Meta budget tab minus Meta spend since.
- **Payment ladder:** Day -3, Day 0 and Day +2 the client gets a payment reminder. Day +3 Pawan is asked to call (48-hour grace). Day +5 flags Delivery / Ads / 1:1 Pause. Day +7 flags VIP Group Pause.

Wording and thresholds are in Settings.

## Tabs shared with the team's own lists

Google ignores capitals in tab names. If the Sheet already has a tab called "Payments" or "Settings", the tracker's `payments` / `settings` table goes into that same tab, right of the team's columns. From script version 15 the tracker finds its rows by the `id` column wherever it is and leaves the team's rows alone. With an older script those rows can't be read back: Payments looks empty, saved settings are forgotten, and the hourly Cashfree job adds the same payment again and again. Copies already in the Sheet are ignored, not deleted.

## Saving at the same time

The page sends only the fields someone changed, with the values those fields had when it loaded them. If another person changed the same field meanwhile, the save is refused, the page says so and loads the latest version. Changes to different fields of one record are both kept. The timed jobs use the same lock as the page. From script version 16, saving tokens and starting a sync don't wait for that lock, and the syncs write only the rows that changed, so they hold it briefly. When the lock is still taken, the page tries again up to three times. This needs script version 8 or later; with an older script the page still works, but whole rows are written as before.

All settings are one cell. When someone changed a different setting meanwhile, or this browser's copy was old, the page loads the latest settings, puts only your change on top and saves again. If both sides changed the same setting, the Sheet's version stays and you get a message.

## Changing the tool

Never put real figures or client details in this repository, including in the sample data.

Source is in `src/`: `logic.js` (shared by the page and the Apps Script), `app.js` (the page), `server.gs.js` (the Apps Script), `styles.css`, `template.html`. After editing, rebuild both outputs:

```
node delivery-tracker/build.mjs
```

## Cashfree payments

The Sheet's script pulls every successful Cashfree payment (payment links, forms, checkout) once an hour, using Cashfree's PG Reconciliation API, and marks it against the client's unpaid charges, oldest first. Clients are matched by email, then phone, then exact name (or an alias saved on the client). A name that is only similar, or shared by two clients, is never credited: the payment waits at the top of the Payments page with the similar client as a suggestion, and you pick the client.

If a pull fails, the Payments page says so with Cashfree's error, the "last sync" time stays at the last pull that worked, and the next hourly run asks for the missed days again.

**Refunds** are taken off the payment they belong to (script version 11). On a client's fee they also appear under **Refunds to check** on the Payments page: choose **Still owed** or **Nothing more owed**. No payment reminder goes out for that fee until someone chooses. If the paid amount was changed by hand before the refund arrived, the tracker leaves it alone and only asks you to check. Refunds older than 45 days on the first pull are not picked up. Disputes and chargebacks are not handled.

Set up once:
1. Cashfree dashboard → Developers → API keys (Payment Gateway, **production**): generate a key pair.
2. Apps Script → Project settings → Script properties: add `CASHFREE_CLIENT_ID` and `CASHFREE_CLIENT_SECRET`. Never put them in this repo.
3. Payments page → "Pull from Cashfree now". The first pull looks back 45 days; after that it runs on its own every hour.
