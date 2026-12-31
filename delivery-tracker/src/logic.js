// Shared logic: used by the web page AND copied into the Google Apps Script backend by build.mjs.
// Plain JavaScript only (no DOM, no browser APIs), so it runs in both places.

var SCHEMA = {
  clients: ["id", "name", "business", "email", "phone", "aliases", "plan", "manager", "startDate", "firstLeadDate", "endDate", "contractValue", "adAccountId", "metaFundsLeft", "metaFundsAt", "status", "notes", "createdAt", "formResponseId", "whatsappSince", "whatsappUntil", "analyser_code", "analyser_access"],
  milestones: ["id", "clientId", "order", "stage", "owner", "assignee", "dueDate", "doneDate", "doneAt", "delayBy", "delayReason", "notes"],
  calls: ["id", "clientId", "date", "status", "attendees", "discussed", "notes"],
  actions: ["id", "clientId", "callId", "text", "owner", "dueDate", "done", "assignedToId", "assignedById", "assignedAt", "completedById", "completedAt", "pendingStage", "kind", "note"],
  payments: ["id", "clientId", "kind", "description", "amount", "dueDate", "paidAmount", "paidDate", "method", "notes", "slots"],
  performance: ["id", "clientId", "weekStart", "adSpend", "leads", "sales", "revenue", "cash", "source", "notes"],
  meta: ["id", "clientId", "date", "spend", "impressions", "reach", "clicks", "leads", "purchases", "purchaseValue"],
  budgets: ["id", "clientId", "date", "amount", "note"],
  sessions: ["id", "type", "date", "title", "source", "meetingId", "participants", "unmatched", "people"],
  attendance: ["id", "sessionId", "clientId", "date", "type", "minutes", "joinedAs"],
  reminders: ["id", "sentAt", "type", "clientId", "refId", "to", "subject", "status"],
  settings: ["id", "json"],
  users: ["id", "name", "shortName", "role", "function", "email", "phone", "active", "createdAt"],
  hts_daily: ["id", "date", "adSpend", "leads", "cpl", "impressions", "reach", "clicks", "cpc", "lpConv", "autoCalls", "costPerAuto", "callsBooked", "costPerCall", "tsTaken", "ssBooked", "ssTaken", "offered", "triageNoShows", "salesNoShows", "cancelled", "closes", "cpa", "revenue", "newCash", "recurring", "clients"],
  hts_sales: ["id", "date", "outcome", "name", "contact", "email", "source", "closer", "grading", "salesNotes", "loopingNotes", "looping", "tShowed", "sBooked", "sShowed", "closed", "quality", "recording", "comment", "last_note"],
  hts_leads: ["id", "submittedAt", "name", "phone", "email", "callBooked", "contacted", "fit", "grade", "remarks", "challenge", "recording", "notes", "last_note"],
  hts_bookings: ["id", "opportunity", "contact", "phone", "email", "pipeline", "stage", "leadValue", "source", "assigned", "createdOn", "updatedOn", "status", "notes", "tags", "last_note"],
  hts_cashfree: ["id", "time", "orderId", "amount", "phone", "mode", "status", "failure", "refunded", "txnAmount", "captured"],
  hts_optins: ["id", "name", "phone", "email", "utmSource", "utmMedium", "utmCampaign", "utmContent", "utmTerm", "paymentStatus", "submittedAt"],
  call_analyser_logs: ["id", "client_id", "client_name", "client_email", "activity_type", "call_type", "duration_minutes", "score", "feedback_applied", "feedback_total", "prospect_type", "blind_spots", "created_at"],
};

var DEFAULT_SETTINGS = {
  activation: { pre: ["Ritesh", "Joevita", "Pawan"], post: "Pawan" }, // who leads the account before / after "Ads live"
  agencyName: "HT Syndicate",
  ownerEmail: "",
  timezone: "Asia/Kolkata",
  currency: "₹",
  renewalDays: 15,
  stuckGraceDays: 2,
  budgetDaysWarn: 3,
  repeatDays: 2,
  newClientDays: 30,
  whatsappSetupFee: 1000,
  whatsappMonthlyFee: 2000,
  cashfreeMinAmount: 5000,
  cashfreeClientMinAmount: 1000,
  metaApiVersion: "v26.0",
  // Link put in the daily email to account managers.
  trackerUrl: "https://surajmr134.github.io/AI-Agents/",
  googleClientId: "",
  // termDays: length of the plan. startsAt "first_lead" = the term starts on the client's first lead (VIP); "start" = on the start date.
  plans: [
    { name: "HTSyndicate VIP", price: 149999, termDays: 90, startsAt: "first_lead" },
    { name: "Platinum", price: 0, termDays: 90, startsAt: "start" },
    { name: "Sales Circle", price: 89999, termDays: 90, startsAt: "start" },
  ],
  stages: [
    { name: "Onboarding form", days: 3, owner: "client" },
    { name: "Kickoff call", days: 2, owner: "us" },
    { name: "Foundation (niche, offer, avatar)", days: 7, owner: "us" },
    { name: "Foundation approval", days: 3, owner: "client" },
    { name: "Ad scripts", days: 4, owner: "us" },
    { name: "Ad shoot (client records)", days: 5, owner: "client" },
    { name: "Landing page & VSL", days: 7, owner: "us" },
    { name: "Funnel build & tech setup", days: 5, owner: "us" },
    { name: "Ads live", days: 3, owner: "us" },
    { name: "Optimisation (ongoing)", days: 0, owner: "us" },
  ],
  team: [
    { name: "Suraj", email: "", phone: "" },
    { name: "Pawan", email: "", phone: "" },
    { name: "Ritesh", email: "", phone: "" },
    { name: "Joevita", email: "", phone: "" },
    { name: "Shivani", email: "", phone: "" },
    { name: "Prananjay", email: "", phone: "" },
    { name: "Anjali", email: "", phone: "" },
    { name: "Riddhi", email: "", phone: "" },
  ],
  salesSheetId: "1hOrC--NZopzKrAg8Pld4M1FJYQ-FdJnt1Op_JL-JF0c",
  ghlLocationId: "jx2ii2eT5tFVIa9Hi8Lt",
  ghlPipelineId: "VSU3QJFyvf0qTEPZNZYw",
  htsMetaAccount: "act_852524426835843",
  launchDays: 14,
  // Sessions whose attendance is tracked. Every past Zoom meeting on the account is checked and sorted into one of these
  // (first match wins): a fixed meeting ID, a word in the meeting topic, or the day + start time (with at least
  // minClients clients present). oneToOne: a meeting with exactly one client in it (the weekly 1:1 reviews).
  sessionTypes: [
    { key: "live", label: "Live calls (Wed & Fri)", zoomMeetingId: "", topic: "", days: "Wed,Fri", time: "18:00", minClients: 3, oneToOne: "" },
    { key: "mock", label: "Mock call rooms (daily)", zoomMeetingId: "", topic: "mock", days: "", time: "", minClients: 1, oneToOne: "" },
    { key: "review", label: "1:1 review calls", zoomMeetingId: "", topic: "", days: "", time: "", minClients: 1, oneToOne: "yes" },
  ],
  templates: {
    stuck_client: {
      subject: "Quick nudge: {{stage}} is waiting on you",
      body: "Hi {{client}},\n\nWe're ready to move your project forward, but the \"{{stage}}\" step has been waiting on your side for {{days}} days (it was due on {{dueDate}}).\n\nCould you finish it today so we can keep your launch on schedule? Just reply here if you're stuck on anything.\n\nTeam {{agency}}",
    },
    stuck_team: {
      subject: "[Stuck] {{client}}: {{stage}} is {{days}} days overdue",
      body: "Hi {{assignee}},\n\n{{client}} has been stuck at \"{{stage}}\" for {{days}} days past the due date ({{dueDate}}). This step is ours to deliver.\n\nPlease finish it or update the tracker with the reason for the delay.\n\n{{agency}} Delivery Tracker",
    },
    renewal_due: {
      subject: "Your {{plan}} plan ends on {{endDate}}",
      body: "Hi {{client}},\n\nYour {{plan}} plan with {{agency}} ends on {{endDate}} ({{days}} days from today).\n\nTo keep your ads, funnel and weekly reviews running without a break, let's lock in your renewal now. If you're ready to scale, this is also the right time to move up to a bigger plan.\n\nReply to this email or book a quick call with {{manager}} and we'll sort it out.\n\nTeam {{agency}}",
    },
    term_ended: {
      subject: "Your {{plan}} plan has ended",
      body: "Hi {{client}},\n\nYour {{plan}} plan with {{agency}} ended on {{endDate}}.\n\nWe'd love to keep growing your results together. Reply to this email to renew or upgrade, and we'll restart everything right away.\n\nTeam {{agency}}",
    },
    budget_low: {
      subject: "Action needed: your Meta ad budget runs out in about {{daysLeft}} days",
      body: "Hi {{client}},\n\nYour Meta ad budget has about {{remaining}} left, which at your current spend lasts roughly {{daysLeft}} more days.\n\nPlease add funds today so your ads don't stop and your leads keep coming in.\n\nTeam {{agency}}",
    },
    daily_log: {
      subject: "Today's tracker update: {{count}} clients",
      body: "Hi {{member}},\n\nPlease update the delivery tracker for your clients today ({{date}}):\n\n{{list}}\n\nTick each milestone that is finished, log today's review calls and their action items, and add this week's results.\n\nOpen the tracker: {{url}}\n\n{{agency}} Delivery Tracker",
    },
    payment_overdue: {
      subject: "[Payment overdue] {{client}}: {{amount}} was due on {{dueDate}}",
      body: "{{client}} has {{amount}} outstanding for \"{{description}}\", due on {{dueDate}} ({{days}} days ago).\n\nPlease follow up.\n\n{{agency}} Delivery Tracker",
    },
    payment_reminder: {
      subject: "Payment reminder: {{amount}} due on {{dueDate}}",
      body: "Hi {{client}},\n\nA quick reminder that {{amount}} for \"{{description}}\" is due on {{dueDate}}.\n\nPlease complete the payment and share the UTR once it is done.\n\nTeam {{agency}}",
    },
    payment_plus2: {
      subject: "Payment overdue: {{amount}} was due on {{dueDate}}",
      body: "Hi {{client}},\n\n{{amount}} for \"{{description}}\" was due on {{dueDate}} and is still pending ({{days}} days overdue).\n\nPlease clear it today and share the UTR.\n\nTeam {{agency}}",
    },
    payment_pawan: {
      subject: "[Pawan call] {{client}}: {{amount}} is {{days}} days overdue",
      body: "Hi Pawan,\n\n{{client}} still has {{amount}} outstanding for \"{{description}}\", due on {{dueDate}} ({{days}} days ago). Please call them in the next 48 hours to close this.\n\n{{agency}} Delivery Tracker",
    },
    payment_pause: {
      subject: "[Pause] {{client}}: Delivery / Ads / 1:1 Pause",
      body: "{{client}} has {{amount}} outstanding for \"{{description}}\", due on {{dueDate}} ({{days}} days ago).\n\nAs per the payment ladder, Delivery / Ads / 1:1s are paused until this is cleared.\n\n{{agency}} Delivery Tracker",
    },
    payment_vip: {
      subject: "[VIP pause] {{client}}: VIP Group Pause",
      body: "{{client}} has {{amount}} outstanding for \"{{description}}\", due on {{dueDate}} ({{days}} days ago).\n\nAs per the payment ladder, VIP group access is paused until this is cleared.\n\n{{agency}} Delivery Tracker",
    },
  },
};

// ---------- dates (ISO yyyy-mm-dd strings, no time zones) ----------
function d2n(s) { var p = String(s).slice(0, 10).split("-"); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5); }
function n2d(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
function addDays(s, k) { return n2d(d2n(s) + k); }
function daysBetween(a, b) { return d2n(b) - d2n(a); }
function addMonths(s, k) {
  var p = String(s).slice(0, 10).split("-");
  var d = new Date(Date.UTC(+p[0], +p[1] - 1 + k, +p[2]));
  return d.toISOString().slice(0, 10);
}
function termEnd(start, days) { return addDays(start, (num(days) || 90) - 1); }
function planOf(S, name) { return (S.plans || []).filter(function (p) { return p.name === name; })[0] || { name: name, price: 0, termDays: 90, startsAt: "start" }; }
// When the current term starts: the first-lead date for plans counted from the first lead, else the start date. "" = not started yet.
function termStart(c, S) { var p = planOf(S, c.plan); return p.startsAt === "first_lead" ? normDate(c.firstLeadDate) : normDate(c.startDate); }
function autoEnd(c, S) { var s = termStart(c, S); return s ? termEnd(s, planOf(S, c.plan).termDays) : ""; }
var WEEK_OF = {}, WEEK_N = 0; // the same few hundred dates are asked for thousands of times
function weekStart(s) {
  s = String(s).slice(0, 10); var hit = WEEK_OF[s]; if (hit) return hit;
  var n = d2n(s); var dow = (new Date(n * 864e5).getUTCDay() + 6) % 7, w = n2d(n - dow);
  if (++WEEK_N > 20000) { WEEK_OF = {}; WEEK_N = 0; }
  return (WEEK_OF[s] = w);
}
function isDate(s) { return /^\d{4}-\d{2}-\d{2}/.test(String(s || "")); }
function normDate(v) {
  if (!v) return "";
  if (Object.prototype.toString.call(v) === "[object Date]") {
    if (isNaN(v)) return "";
    return new Date(v.getTime() - v.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  }
  var s = String(v);
  return isDate(s) ? s.slice(0, 10) : s;
}

function periodKey(s, g) { return g === "day" ? normDate(s) : g === "week" ? weekStart(s) : g === "month" ? String(s).slice(0, 7) : String(s).slice(0, 4); }
function shiftPeriod(k, g, by) {
  if (g === "day") return addDays(k, by);
  if (g === "week") return addDays(k, 7 * by);
  if (g === "month") { var p = k.split("-"); var m = +p[0] * 12 + (+p[1] - 1) + by; return Math.floor(m / 12) + "-" + ("0" + ((m % 12) + 1)).slice(-2); }
  return String(+k + by);
}
function periodLabel(k, g) {
  var M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  if (g === "week") { var p = k.split("-"); return "Wk of " + (+p[2]) + " " + M[+p[1] - 1] + (" '" + p[0].slice(2)); }
  if (g === "month") { var q = k.split("-"); return M[+q[1] - 1] + " " + q[0]; }
  return k;
}
function periodRange(k, g) {
  if (g === "day") return [k, k];
  if (g === "week") return [k, addDays(k, 6)];
  if (g === "month") return [k + "-01", addDays(shiftPeriod(k, "month", 1) + "-01", -1)];
  return [k + "-01-01", k + "-12-31"];
}
function inPeriod(date, k, g) { return !!date && periodKey(normDate(date), g) === k; }

function num(v) { var x = parseFloat(v); return isFinite(x) ? x : 0; }
function blank(v) { return v === "" || v === null || v === undefined; }
function truthy(v) { return v === true || v === "TRUE" || v === "true" || v === 1 || v === "1"; }

// ---------- settings ----------
function mergeSettings(saved) {
  var s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  saved = saved || {};
  for (var k in saved) {
    if (k === "templates") { for (var t in saved.templates) s.templates[t] = saved.templates[t]; }
    else s[k] = saved[k];
  }
  // settings saved before the Zoom rules existed: fill in the new fields from the defaults, add the 1:1 type
  var defs = DEFAULT_SETTINGS.sessionTypes;
  s.sessionTypes = (s.sessionTypes || []).map(function (t) {
    var d = defs.filter(function (x) { return x.key === t.key; })[0] || {}, o = {};
    for (var k in d) o[k] = d[k];
    var old = !("days" in t);
    for (k in t) if (t[k] !== undefined && !(old && t[k] === "" && k in d)) o[k] = t[k];
    return o;
  });
  if (!s.sessionTypes.some(function (t) { return truthyStr(t.oneToOne); })) s.sessionTypes.push(JSON.parse(JSON.stringify(defs[2])));
  s.team = ensureTeam(s.team);
  s.users = ensureUsers(s.users, s.team);
  s.team = syncTeamFromUsers(s.team, s.users);
  if (s.launchDays === undefined || s.launchDays === "") s.launchDays = DEFAULT_SETTINGS.launchDays;
  if (!s.salesSheetId) s.salesSheetId = DEFAULT_SETTINGS.salesSheetId;
  if (!s.ghlLocationId) s.ghlLocationId = DEFAULT_SETTINGS.ghlLocationId;
  if (!s.ghlPipelineId) s.ghlPipelineId = DEFAULT_SETTINGS.ghlPipelineId;
  if (!s.htsMetaAccount) s.htsMetaAccount = DEFAULT_SETTINGS.htsMetaAccount;
  return s;
}
// Keep the saved team as-is. Only fill missing email / phone fields so a removed name stays removed.
function ensureTeam(team) {
  return (team || []).map(function (t) {
    var o = {}; for (var k in t) o[k] = t[k];
    if (o.phone === undefined) o.phone = "";
    if (o.email === undefined) o.email = "";
    return o;
  });
}
function settingsFrom(db) {
  var row = (db.settings || []).filter(function (r) { return r.id === "main"; })[0];
  var saved = null;
  try { saved = row && row.json ? JSON.parse(row.json) : null; } catch (e) { saved = null; }
  return mergeSettings(saved);
}

// ---------- clients ----------
// While the page draws, CLIENT_IDX is a Map (table array -> rows by client), so a page that asks for every client's rows
// goes through each table once instead of once per client. It is null the rest of the time, when rows can change.
var CLIENT_IDX = null;
function byClient(db, table, cid) {
  var rows = db[table] || [];
  if (!CLIENT_IDX) return rows.filter(function (r) { return r.clientId === cid; });
  var idx = CLIENT_IDX.get(rows);
  if (!idx) { idx = new Map(); rows.forEach(function (r) { var l = idx.get(r.clientId); if (l) l.push(r); else idx.set(r.clientId, [r]); }); CLIENT_IDX.set(rows, idx); }
  return (idx.get(cid) || []).slice();
}
function leftProgram(c) {
  var s = String(c && c.status || "").trim().toLowerCase();
  return s === "churned" || s === "cancelled" || s === "canceled" || s === "dropped" || s === "inactive";
}
function lifecycle(c, today, S) {
  if (c.plan === "Internal") return "Our business"; // HT Syndicate's own entry (our ad account), never a live client
  if (leftProgram(c)) {
    var left = String(c.status || "").trim().toLowerCase();
    if (left === "inactive") return "Archived"; // archived: not working with us now (kept for the record, never deleted)
    return left === "cancelled" || left === "canceled" ? "Cancelled" : "Churned";
  }
  if (String(c.status || "").trim().toLowerCase() === "paused") return "Paused";
  if (c.startDate && daysBetween(today, c.startDate) > 0) return "Starting soon";
  if (c.endDate) {
    var left = daysBetween(today, c.endDate);
    if (left < 0) return "Term ended";
    if (left <= num(S.renewalDays)) return "Renewal due";
  }
  if (c.startDate && daysBetween(c.startDate, today) < num(S.newClientDays)) return "New";
  return "Active";
}
// ---------- ad account name matching ----------
// Words that say nothing about whose ad account it is.
var ACCT_COMMON = " ad ads account accounts new old read only the and for with from my by of to in on at pvt ltd llp opc inc private limited company business agency digital marketing media sales system systems building funnel paid leads lead coach coaches coaching coached leadership training trainer solutions academy institute healing center centre health fitness yoga studio club group team online official india life mind mindset syndicate ht hts vip client dr mr mrs ms ";
// Whole words only ("and" must not match "Sandra"); doubled letters count as one, so "Dipa" matches "Dipaa".
function acctWords(s) {
  var out = {};
  normName(s).split(/[^a-z0-9]+/).forEach(function (w) { if (w.length > 2 && !/^\d+$/.test(w) && ACCT_COMMON.indexOf(" " + w + " ") < 0) out[w.replace(/(.)\1+/g, "$1")] = 1; });
  return out;
}
function acctScore(c, a) {
  var cw = acctWords([c.name, c.business || "", c.aliases || ""].join(" ")), aw = acctWords(a.name + " " + (a.biz || "")), n = 0;
  for (var w in cw) if (aw[w]) n++;
  return n;
}
// Ad account per unlinked client: { clientId: account }. Only when the two are each other's single best match, so a name
// that fits two clients or two accounts is left for a person to pick. taken: accounts already linked { act_...: [...] }.
function suggestAccounts(clients, accounts, taken) {
  var out = {}, free = (accounts || []).filter(function (a) { return !(taken || {})[a.id]; });
  // Already linked clients compete too: their second ad account is not offered to a namesake.
  var best = function (list, score) {
    var top = 0, hit = null;
    list.forEach(function (x) { var n = score(x); if (n > top) { top = n; hit = x; } else if (n && n === top) hit = null; });
    return hit;
  };
  (clients || []).forEach(function (c) {
    if (c.adAccountId) return;
    var a = best(free, function (x) { return acctScore(c, x); });
    if (a && best(clients, function (x) { return acctScore(x, a); }) === c) out[c.id] = a;
  });
  return out;
}
// Weekly rows loaded from a Meta pack (id "mcpw_...", dated the Monday) give way to live daily rows for the same client and week.
function dedupeMeta(rows) {
  var daily = {};
  rows.forEach(function (r) { if (String(r.id).indexOf("mcpw_") !== 0) daily[r.clientId + "|" + weekStart(normDate(r.date))] = true; });
  return rows.filter(function (r) { return String(r.id).indexOf("mcpw_") !== 0 || !daily[r.clientId + "|" + normDate(r.date)]; });
}
function isLive(c, today, S) { var l = lifecycle(c, today, S); return l !== "Churned" && l !== "Cancelled" && l !== "Archived" && l !== "Term ended" && l !== "Our business"; }

// ---------- milestones ----------
function clientMilestones(db, cid) {
  return byClient(db, "milestones", cid).sort(function (a, b) { return num(a.order) - num(b.order); });
}
function currentMilestone(ms) { for (var i = 0; i < ms.length; i++) if (!ms[i].doneDate) return ms[i]; return null; }
function delayDays(m, today) {
  if (!m.dueDate) return 0;
  var end = m.doneDate ? normDate(m.doneDate) : today;
  return Math.max(0, daysBetween(normDate(m.dueDate), end));
}
function milestoneStatus(m, today, current) {
  var late = delayDays(m, today);
  if (m.doneDate) return late > 0 ? { key: "late", text: "Done " + late + "d late" } : { key: "done", text: "Done on time" };
  if (current && m.id === current.id) return late > 0 ? { key: "overdue", text: "Overdue " + late + "d" } : { key: "active", text: "In progress" };
  return { key: "upcoming", text: "Upcoming" };
}
function stuckInfo(db, c, today, S) {
  var cur = currentMilestone(clientMilestones(db, c.id));
  if (!cur || !cur.dueDate) return null;
  var d = daysBetween(normDate(cur.dueDate), today);
  return d > num(S.stuckGraceDays) ? { milestone: cur, days: d } : null;
}
// Delay ownership: an open overdue step counts against whoever owns it; a finished late step counts against delayBy (or the owner if not set).
function delayBreakdown(db, clients, today) {
  var out = { us: { days: 0, count: 0 }, client: { days: 0, count: 0 } };
  var ids = {}; clients.forEach(function (c) { ids[c.id] = 1; });
  (db.milestones || []).forEach(function (m) {
    if (!ids[m.clientId]) return;
    var d = delayDays(m, today); if (!d) return;
    var who = m.delayBy || m.owner || "us"; if (who !== "client") who = "us";
    out[who].days += d; out[who].count += 1;
  });
  return out;
}

// ---------- attendance ----------
function normName(s) { return String(s || "").toLowerCase().replace(/^sample:\s*/, "").replace(/\(.*?\)/g, "").replace(/[^a-z0-9@.\s]/g, " ").replace(/\s+/g, " ").trim(); }
// Index of every way a client can show up in a participant list: email, full name, aliases.
function clientMatcher(db) {
  var idx = {};
  (db.clients || []).forEach(function (c) {
    var keys = [c.email, c.name].concat(String(c.aliases || "").split(","));
    keys.forEach(function (k) { k = normName(k); if (k) idx[k] = c.id; });
  });
  return function (name, email) {
    var e = normName(email), n = normName(name);
    if (e && idx[e]) return idx[e];
    if (n && idx[n]) return idx[n];
    for (var k in idx) if (k.indexOf("@") < 0 && k.length > 4 && n && (n.indexOf(k) >= 0 || k.indexOf(n) >= 0) && n.length > 4) return idx[k];
    return null;
  };
}
// Names that are never a client: the team (Settings → Team, owner email), the Zoom account's own users
// (the host), names hidden as "Not a client", and notetaker bots. Checked BEFORE client matching, so a host
// whose email or name also sits on a client record (e.g. a test form entry) can't be counted as that client.
var BOT_RE = /notetaker|fireflies|read\.ai|fathom|otter\.ai|tl;?dv|avoma|presenter|recorder|\bbot\b/i;
function teamMatcher(S, hosts) {
  var names = {}, emails = {};
  (S.team || []).forEach(function (t) { if (t.name) names[normName(t.name)] = 1; if (t.email) emails[normName(t.email)] = 1; });
  if (S.ownerEmail) emails[normName(S.ownerEmail)] = 1;
  (S.ignoreNames || []).forEach(function (n) { if (n) names[normName(n)] = 1; });
  (hosts || []).forEach(function (u) {
    if (u.email) emails[normName(u.email)] = 1;
    [u.display_name, [u.first_name, u.last_name].filter(Boolean).join(" ")].forEach(function (n) { if (n && normName(n).length > 2) names[normName(n)] = 1; });
  });
  return function (name, email) {
    var n = normName(name), e = normName(email);
    if (BOT_RE.test(String(name || ""))) return true;
    if (e && emails[e]) return true;
    if (n && names[n]) return true;
    return false;
  };
}
// Who was expected at a group session: clients live on that date (started, not ended, not churned/paused).
function expectedAt(c, date) {
  if (leftProgram(c) || String(c.status || "").trim().toLowerCase() === "paused") return false;
  if (c.startDate && normDate(c.startDate) > date) return false;
  if (c.endDate && normDate(c.endDate) < date) return false;
  return true;
}
function attendanceStats(db, c, type, from, to) {
  var ses = (db.sessions || []).filter(function (s) { var d = normDate(s.date); return s.type === type && (!from || d >= from) && (!to || d <= to) && expectedAt(c, d); });
  var ids = {}; ses.forEach(function (s) { ids[s.id] = 1; });
  var came = {}; byClient(db, "attendance", c.id).forEach(function (a) { if (ids[a.sessionId]) came[a.sessionId] = 1; });
  var attended = Object.keys(came).length;
  var lastSeen = null; ses.forEach(function (s) { if (came[s.id] && (!lastSeen || normDate(s.date) > lastSeen)) lastSeen = normDate(s.date); });
  return { expected: ses.length, attended: attended, missed: ses.length - attended, pct: ses.length ? attended / ses.length : null, lastSeen: lastSeen, sessions: ses, came: came };
}

// ---------- saving without overwriting other people's changes ----------
// The page sends, next to each record, the values its changed fields had when it last loaded them ("was"). The script
// writes only those fields, and only if nobody has changed them in the meantime. was = null means a new record.
var AUTO_FIELDS = { metaFundsLeft: 1, metaFundsAt: 1 }; // written by the Meta syncs: the newest number simply wins
function cellText(v) {
  if (v === undefined || v === null) return "";
  if (Object.prototype.toString.call(v) === "[object Date]") return normDate(v);
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}
// Same value, allowing for how a Sheet cell can change it (TRUE / true, "5000" / 5000, a date-time shown as a date).
function sameCell(a, b) {
  a = cellText(a).replace(/\r\n/g, "\n").trim(); b = cellText(b).replace(/\r\n/g, "\n").trim();
  if (a === b) return true;
  if (/^(true|false)$/i.test(a) && a.toLowerCase() === b.toLowerCase()) return true;
  var n = /^[+-]?\d{1,15}(\.\d+)?$/;
  if (n.test(a) && n.test(b)) return Number(a) === Number(b);
  if (/^\d{4}-\d{2}$/.test(a) && b === a + "-01" || /^\d{4}-\d{2}$/.test(b) && a === b + "-01") return true; // a month, stored as its first day
  if (/^\d{1,2}:\d{2}$/.test(a) && /^18(99|00)-/.test(b) || /^\d{1,2}:\d{2}$/.test(b) && /^18(99|00)-/.test(a)) return true; // a time, stored on the Sheet's day zero
  var d = /^\d{4}-\d{2}-\d{2}$/;
  return (d.test(a) && b.slice(0, 10) === a && isDate(b)) || (d.test(b) && a.slice(0, 10) === b && isDate(a));
}
// The fields of rec that differ from the last loaded copy, as {field: old value}; null when there is no loaded copy (new).
function rowChanges(table, base, rec) {
  if (!base) return null;
  var was = {};
  SCHEMA[table].forEach(function (k) { if (k !== "id" && rec[k] !== undefined && cellText(base[k]) !== cellText(rec[k])) was[k] = cellText(base[k]); });
  return was;
}
// What to write for one record. cur: the row as it is now, or null. Returns {status: "new" | "write" | "same" | "conflict" | "gone", set}.
function planSave(table, cur, rec, was) {
  var set = {}, clash = false, any = false, k;
  if (!was) {
    if (!cur) return { status: "new", set: rec };
    if (/^p_wa_/.test(String(rec.id))) return { status: "same", set: {} }; // this automatic charge is already there, maybe already paid
    for (k in rec) if (k !== "id" && cellText(rec[k]) !== "" && !sameCell(cur[k], rec[k])) {
      if (table !== "meta" && !AUTO_FIELDS[k] && cellText(cur[k]) !== "") clash = true;
      set[k] = rec[k]; any = true;
    }
  } else {
    if (!cur) return { status: "gone", set: {} };
    for (k in was) {
      if (cellText(cur[k]) === cellText(rec[k])) continue;
      if (table !== "meta" && !AUTO_FIELDS[k] && !sameCell(cur[k], was[k]) && !sameCell(cur[k], rec[k])) clash = true;
      set[k] = rec[k]; any = true;
    }
  }
  return clash ? { status: "conflict", set: {} } : { status: any ? "write" : "same", set: set };
}

// ---------- budgets ----------
function budgetInfo(db, cid, today) {
  var tops = byClient(db, "budgets", cid);
  var c = (db.clients || []).filter(function (x) { return x.id === cid; })[0] || {};
  // Funds left as read from the Meta ad account itself (balance / spend cap), written by the Meta sync.
  if (!blank(c.metaFundsLeft) && c.metaFundsAt && daysBetween(normDate(c.metaFundsAt), today) <= 3) {
    var l7 = 0, ld = null;
    byClient(db, "meta", cid).forEach(function (r) { var d = normDate(r.date), age = daysBetween(d, today); if (age >= 0 && age < 7) l7 += num(r.spend); if (!ld || d > ld) ld = d; });
    var a = l7 / 7, rem = num(c.metaFundsLeft);
    return { total: null, spent: null, remaining: rem, avgDaily: a, daysLeft: a > 0 ? Math.max(0, rem / a) : null, from: null, lastData: ld || normDate(c.metaFundsAt), source: "meta" };
  }
  if (!tops.length) return null;
  var total = 0, from = null;
  tops.forEach(function (t) { total += num(t.amount); var d = normDate(t.date); if (!from || d < from) from = d; });
  var spent = 0, last7 = 0, lastDate = null;
  byClient(db, "meta", cid).forEach(function (r) {
    var d = normDate(r.date);
    if (d >= from) spent += num(r.spend);
    var age = daysBetween(d, today);
    if (age >= 0 && age < 7) last7 += num(r.spend);
    if (!lastDate || d > lastDate) lastDate = d;
  });
  var avg = last7 / 7;
  var remaining = total - spent;
  return { total: total, spent: spent, remaining: remaining, avgDaily: avg, daysLeft: avg > 0 ? Math.max(0, remaining / avg) : null, from: from, lastData: lastDate };
}

// ---------- payments ----------
// WhatsApp automation: a one-time setup fee on the day it is switched on, then a monthly fee from one month later,
// every month until "WhatsApp stopped on" is set or the client leaves/pauses. Returns only charges not yet in payments.
function whatsappCharges(db, S, today) {
  var have = {}; (db.payments || []).forEach(function (p) { have[p.id] = 1; });
  var out = [], setup = num(S.whatsappSetupFee), monthly = num(S.whatsappMonthlyFee);
  (db.clients || []).forEach(function (c) {
    var since = normDate(c.whatsappSince); if (!since || since > today) return;
    var until = normDate(c.whatsappUntil) || (leftProgram(c) || String(c.status || "").trim().toLowerCase() === "paused" ? today : "");
    var add = function (id, desc, amount, due) { if (!have[id] && amount > 0) out.push({ id: id, clientId: c.id, kind: "whatsapp", description: desc, amount: amount, dueDate: due, paidAmount: "", paidDate: "", method: "", notes: "Added automatically" }); };
    add("p_wa_" + c.id + "_setup", "WhatsApp automation setup", setup, since);
    for (var k = 1; k < 120; k++) {
      var due = addMonths(since, k);
      if (due > today || (until && due > until)) break;
      add("p_wa_" + c.id + "_" + due.slice(0, 7), "WhatsApp automation · " + due.slice(0, 7), monthly, due);
    }
  });
  return out;
}
// ---------- Cashfree → payments ----------
// txns: successful Cashfree payments [{id, amount, date, name, email, phone, orderId, mode}].
// Each is matched to a client by email, then phone (last 10 digits), then exact name, and applied to that client's oldest
// unpaid charge(s); anything left over becomes its own paid row. Unmatched ones become a row with no client, so the
// team can pick the client on the Payments page. Returns the payment rows to save.
// Is this name one client's name? Exact (name or alias, one client only) gives {id}; a partial or shared name gives only
// {maybe}, a suggestion for a person to check. Money is never credited on a "maybe".
function clientNameMatch(db) {
  var idx = {};
  (db.clients || []).forEach(function (c) {
    [c.name].concat(String(c.aliases || "").split(",")).forEach(function (k) { k = normName(k); if (!k) return; idx[k] = idx[k] || []; if (idx[k].indexOf(c.id) < 0) idx[k].push(c.id); });
  });
  var loose = clientMatcher(db);
  return function (name) {
    var hit = idx[normName(name)] || [];
    if (hit.length === 1) return { id: hit[0], maybe: "" };
    return { id: "", maybe: hit[0] || loose(name, "") || "" };
  };
}
// A Cashfree row still waiting for a person to pick the client: at or above the minimum, or with a suggested client.
function cashfreeSuggestion(p) { var m = String(p.notes || "").match(/Possible client: (.*?) \(please check\)/); return m ? m[1] : ""; }
function cashfreeWaiting(p, min) { return !p.clientId && /^p_cf_/.test(String(p.id)) && p.kind !== "ignored" && (num(p.amount) >= min || !!cashfreeSuggestion(p) || /\(refund /.test(String(p.notes || ""))); }
function phone10(v) { var d = String(v || "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : ""; }
function cashfreeApply(db, txns, S) {
  var nameMatch = clientNameMatch(db), byName = function (n) { return nameMatch(n).id; }, byEmail = {}, byPhone = {};
  (db.clients || []).forEach(function (c) { if (c.email) byEmail[String(c.email).trim().toLowerCase()] = c.id; var p = phone10(c.phone); if (p) byPhone[p] = c.id; });
  // GHL knows who paid: its contacts carry the phone / email used at checkout, so a payer whose details differ from the
  // client record is still found through the GHL contact's name.
  var ghlName = {};
  (db.hts_bookings || []).concat(db.hts_leads || []).forEach(function (r) {
    var nm = r.contact || r.name || r.opportunity; if (!nm) return;
    var p = phone10(r.phone); if (p && !ghlName["p" + p]) ghlName["p" + p] = nm;
    var e = String(r.email || "").trim().toLowerCase(); if (e && !ghlName["e" + e]) ghlName["e" + e] = nm;
  });
  var ghlNameOf = function (t) { return ghlName["e" + String(t.email || "").trim().toLowerCase()] || ghlName["p" + phone10(t.phone)] || ""; };
  var viaGhl = function (t) { return byName(ghlNameOf(t)); };
  var maybeClient = function (t) { return nameMatch(t.name).maybe || nameMatch(ghlNameOf(t)).maybe; };
  var findClient = function (t) { return t.clientId || byEmail[String(t.email || "").trim().toLowerCase()] || byPhone[phone10(t.phone)] || byName(t.name) || viaGhl(t); };
  var pays = (db.payments || []).map(function (p) { var o = {}; for (var k in p) o[k] = p[k]; return o; });
  var touched = {}, out = [], matched = 0, unmatched = 0;
  var label = function (t) { return "Cashfree " + (t.mode ? t.mode + " " : "") + "₹" + num(t.amount) + " on " + t.date + " (payment " + t.id + (t.orderId ? ", order " + t.orderId : "") + ")"; };
  var min = S && S.cashfreeMinAmount !== undefined && S.cashfreeMinAmount !== "" ? num(S.cashfreeMinAmount) : 5000;
  // A known client's payment counts from this amount (a token / booking amount), so ₹47 / ₹97 workshop or call purchases by clients stay out.
  var clientMin = S && S.cashfreeClientMinAmount !== undefined && S.cashfreeClientMinAmount !== "" ? num(S.cashfreeClientMinAmount) : 1000;
  var nameOf = function (cid) { var c = (db.clients || []).filter(function (x) { return x.id === cid; })[0]; return c ? c.name : ""; };
  // Puts a payment on the client's unpaid charges, oldest due date first (no due date counts as last). Returns what is left over.
  var applyTo = function (cid, t) {
    var left = num(t.amount);
    pays.filter(function (p) { return p.clientId === cid && paymentOutstanding(p) > 0 && p.kind !== "ignored"; })
      .sort(function (a, b) { return String(normDate(a.dueDate) || "9999") < String(normDate(b.dueDate) || "9999") ? -1 : 1; })
      .forEach(function (p) {
        if (left <= 0) return;
        var use = Math.min(left, paymentOutstanding(p)); left -= use;
        var sl = paymentSlots(p); sl.push({ amount: use, date: t.date, method: "Cashfree" }); var np = withSlots(p, sl); p.slots = np.slots; p.paidAmount = np.paidAmount; p.paidDate = np.paidDate; p.method = p.method || "Cashfree";
        p.notes = (p.notes ? p.notes + "; " : "") + label(t) + (use < num(t.amount) ? ", ₹" + use + " applied here" : "") + (t.refundNote || "");
        touched[p.id] = p;
      });
    return left;
  };
  (txns || []).forEach(function (t) {
    var tag = "payment " + t.id;
    if (pays.some(function (p) { var n = String(p.notes || ""), i = n.indexOf(tag); return p.id === "p_cf_" + t.id || (i >= 0 && /[,)]/.test(n.charAt(i + tag.length))); })) return; // already applied
    var cid = findClient(t);
    var maybe = cid ? "" : maybeClient(t);
    if (!cid && num(t.amount) < (maybe ? Math.min(min, clientMin) : min)) return; // small Cashfree payments (workshop / lead purchases, tests) aren't client fees
    if (cid && !t.clientId && num(t.amount) < clientMin) return; // a client's ₹47 / ₹97 purchase isn't a fee payment
    if (!cid) {
      unmatched++;
      var row = { id: "p_cf_" + t.id, clientId: "", kind: "other", description: "Cashfree payment from " + (t.name || "?") + " · " + [t.email, t.phone].filter(Boolean).join(" · "), amount: num(t.amount), dueDate: t.date, paidAmount: num(t.amount), paidDate: t.date, method: "Cashfree", notes: label(t) + ". Not matched to a client: pick the client here." + (maybe ? " Possible client: " + nameOf(maybe) + " (please check)." : "") };
      pays.push(row); touched[row.id] = row; return;
    }
    matched++;
    var left = applyTo(cid, t);
    if (left > 0) {
      var extra = { id: "p_cf_" + t.id, clientId: cid, kind: "other", description: "Cashfree payment", amount: left, dueDate: t.date, paidAmount: left, paidDate: t.date, method: "Cashfree", notes: label(t) + (left < num(t.amount) ? ", ₹" + left + " not owed on any charge" : ", nothing was owed when it came in") + (t.refundNote || "") };
      pays.push(extra); touched[extra.id] = extra;
    }
  });
  // Payments that came in before the client existed (paid first, filled the onboarding form later): once the form adds
  // the client, match the waiting row by the email or phone Cashfree gave and put it on their fee.
  pays.filter(function (p) { return /^p_cf_/.test(String(p.id)) && !p.clientId && p.kind === "other" && !touched[p.id]; }).forEach(function (p) {
    var bits = String(p.description || "").split(" · ").slice(1), email = "", ph = "";
    bits.forEach(function (b) { if (b.indexOf("@") > 0) email = b.trim().toLowerCase(); else if (phone10(b)) ph = phone10(b); });
    var payer = String(p.description || "").replace(/^Cashfree payment from /, "").split(" · ")[0];
    var cid = (email && byEmail[email]) || (ph && byPhone[ph]) || (payer && payer !== "?" && byName(payer)) || viaGhl({ email: email, phone: ph });
    if (!cid) return;
    var t = { id: String(p.id).slice(5), amount: num(p.amount), date: normDate(p.paidDate) || normDate(p.dueDate), mode: "" };
    var left = applyTo(cid, t);
    matched++;
    p.notes = "Counted in " + nameOf(cid) + "'s fee line (matched after the client was added); " + (p.notes || "");
    if (left > 0) { p.clientId = cid; p.amount = left; p.paidAmount = left; p.description = "Cashfree payment"; } else p.kind = "ignored";
    touched[p.id] = p;
  });
  for (var k in touched) out.push(touched[k]);
  return { payments: out, matched: matched, unmatched: unmatched };
}
// ---------- Cashfree refunds ----------
// refunds: successful refunds [{id, paymentId, orderId, amount, date, reversed}]. Each is taken off the payment it belongs to,
// found by the "payment <id>" note cashfreeApply leaves on every row, and noted there so it is never taken off twice.
// A refund on a client's fee waits for a person ("[check refund]"): only the team knows if the client still owes the money,
// so no payment reminder goes out until they decide. If someone changed the paid amount by hand, it is only flagged.
var REFUND_CHECK = " [check refund]";
function refundToCheck(p) { return String((p && p.notes) || "").indexOf(REFUND_CHECK.trim()) >= 0; }
function refundChecked(notes) { return String(notes || "").split(REFUND_CHECK).join(""); }
function refundNoteOf(p, paymentId) { // carried along when a waiting payment is put on a client
  return (String(p.notes || "").match(/\(refund [^,)]+/g) || []).map(function (x) { return "; refunded before it was matched " + x + ", payment " + paymentId + ")"; }).join("");
}
function hasTag(notes, tag) { // "payment 12" must not match "payment 123"
  notes = String(notes || "");
  for (var i = notes.indexOf(tag); i >= 0; i = notes.indexOf(tag, i + 1)) if (/[,)]/.test(notes.charAt(i + tag.length))) return true;
  return false;
}
function cashfreeRefunds(payments, refunds) {
  var rows = (payments || []).map(function (p) { var o = {}; for (var k in p) o[k] = p[k]; return o; }), touched = {}, n = 0;
  var esc = function (s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
  var flag = function (i) { if (!refundToCheck(rows[i])) rows[i].notes += REFUND_CHECK; touched[i] = 1; };
  (refunds || []).forEach(function (r) {
    if (!r || !r.id || !(num(r.amount) > 0)) return;
    var idx = rows.map(function (p, i) { return i; }), pid = String(r.paymentId || "");
    var done = idx.filter(function (i) { return hasTag(rows[i].notes, "refund " + r.id); });
    if (r.reversed) { // the bank sent the refund back: tell the team, who add the money again
      done.filter(function (i) { return rows[i].kind !== "ignored" && !hasTag(rows[i].notes, "reversed " + r.id); }).forEach(function (i) { rows[i].notes += "; Cashfree reversed this refund, add ₹" + num(r.amount) + " back if it applies (reversed " + r.id + ")"; flag(i); n++; });
      return;
    }
    if (done.length) return;
    if (!pid && r.orderId) idx.some(function (i) { var m = String(rows[i].notes || "").match(new RegExp("\\(payment ([^,)]+), order " + esc(r.orderId) + "\\)")); if (m) pid = m[1]; return !!m; });
    if (!pid) return;
    var mine = idx.filter(function (i) { return rows[i].kind !== "ignored" && hasTag(rows[i].notes, "payment " + pid); });
    if (!mine.length) return; // not a client payment
    // money that wasn't owed on any charge first, then the charge that is due last
    var own = function (i) { return /^p_cf_/.test(String(rows[i].id)); };
    mine.sort(function (a, b) { return own(a) !== own(b) ? (own(a) ? -1 : 1) : String(normDate(rows[a].dueDate) || "9999") < String(normDate(rows[b].dueDate) || "9999") ? 1 : -1; });
    var left = num(r.amount), look = -1, tag = "(refund " + r.id + ", payment " + pid + ")";
    mine.forEach(function (i) {
      if (left <= 0) return;
      var p = rows[i], m = String(p.notes || "").match(new RegExp("₹([\\d.]+) on (\\d{4}-\\d{2}-\\d{2}) \\(payment " + esc(pid) + "(?:, order [^)]*)?\\)(?:, ₹([\\d.]+) (?:applied here|not owed))?"));
      if (!m) return;
      var was = num(m[3] || m[1]); // what this payment put on this row, less earlier refunds of it
      (String(p.notes).match(new RegExp("₹[\\d.]+ refunded on \\S+ \\(refund [^,)]+, payment " + esc(pid) + "\\)", "g")) || []).forEach(function (x) { was -= num(x.match(/₹([\d.]+)/)[1]); });
      if (was <= 0.005) return;
      var slots = paymentSlots(p), at = -1;
      slots.forEach(function (s, k) { if (at < 0 && /cashfree/i.test(s.method || "") && s.date === m[2] && Math.abs(s.amount - was) < 0.01) at = k; });
      if (at < 0) { if (look < 0) look = i; return; } // changed by hand
      var use = Math.min(left, was); left = Math.round((left - use) * 100) / 100;
      slots[at].amount = Math.round((slots[at].amount - use) * 100) / 100;
      var np = withSlots(p, slots); p.slots = np.slots; p.paidAmount = np.paidAmount; p.paidDate = np.paidDate;
      if (own(i)) p.amount = Math.round((num(p.amount) - use) * 100) / 100;
      p.notes += "; ₹" + use + " refunded on " + r.date + " " + tag;
      if (own(i)) { touched[i] = 1; if (!p.clientId && num(p.amount) <= 0) p.kind = "ignored"; } else flag(i);
      n++;
    });
    if (left > 0) { // on the row changed by hand, else the client's fee
      if (look < 0) look = mine.filter(function (i) { return !own(i); })[0]; if (look === undefined) look = mine[0];
      rows[look].notes += "; ₹" + left + " refund on " + r.date + " NOT taken off, check the paid amount " + tag; flag(look); n++;
    }
  });
  return { payments: Object.keys(touched).map(function (i) { return rows[i]; }), refunded: n };
}
function paymentOutstanding(p) { return Math.max(0, num(p.amount) - num(p.paidAmount)); }
// Part payments ("slots") on one charge: stored as JSON in p.slots, e.g. [{"amount":75000,"date":"2026-11-17","method":"UPI"}].
// paidAmount and paidDate are kept in step with the slots (sum and latest date), so every total keeps working.
// A row saved before slots existed counts its paidAmount as one slot.
function paymentSlots(p) {
  var s = [];
  try { s = p && p.slots ? JSON.parse(p.slots) : []; } catch (e) { s = []; }
  if (!Array.isArray(s)) s = [];
  s = s.filter(function (x) { return x && num(x.amount) > 0; }).map(function (x) { return { amount: num(x.amount), date: normDate(x.date) || "", method: x.method || "" }; });
  if (!s.length && p && num(p.paidAmount) > 0) s = [{ amount: num(p.paidAmount), date: normDate(p.paidDate) || "", method: p.method || "" }];
  return s;
}
function withSlots(p, slots) {
  var o = {}; for (var k in p) o[k] = p[k];
  var s = (slots || []).filter(function (x) { return x && num(x.amount) > 0; }).map(function (x) { return { amount: num(x.amount), date: normDate(x.date) || "", method: x.method || "" }; });
  s.sort(function (a, b) { return String(a.date || "9999") < String(b.date || "9999") ? -1 : 1; });
  var total = 0, last = ""; s.forEach(function (x) { total += x.amount; if (x.date && x.date > last) last = x.date; });
  o.slots = s.length ? JSON.stringify(s) : "";
  o.paidAmount = s.length ? Math.round(total * 100) / 100 : "";
  o.paidDate = s.length ? last : "";
  return o;
}
function paymentState(p, today) {
  var out = paymentOutstanding(p);
  if (out <= 0) return "Paid";
  if (!p.dueDate) return num(p.paidAmount) > 0 ? "Part paid, set due date" : "Not paid yet, set due date";
  if (num(p.paidAmount) > 0) return p.dueDate && normDate(p.dueDate) < today ? "Part paid, overdue" : "Part paid";
  if (p.dueDate && normDate(p.dueDate) < today) return "Overdue";
  return "Due";
}

// ---------- performance (client results) ----------
// Weekly rows; ad spend falls back to Meta spend for that week when left blank.
// Deal rows (one closed deal each, id "deal_…", dated the day of the deal) live in the same table: sales 1 for a counted
// close, revenue = deal value, cash = amount received, notes = "Type · note". They never carry ad spend or leads. Where a
// client has deal rows in a week, those deals are the sales for that week: the weekly row's sales, revenue and cash are
// left out (its ad spend and leads still count), so a deal is never counted twice.
var DEAL_TYPES = ["New close", "Part payment", "Renewal", "Upsell", "Deal value", "Summary", "Unclear"];
function isDealRow(r) { return !!r && String(r.id || "").indexOf("deal_") === 0; }
function dealType(r) { var t = String(r && r.notes || "").split(" · ")[0]; return DEAL_TYPES.indexOf(t) >= 0 ? t : "New close"; }
function dealNote(r) { var n = String(r && r.notes || ""), t = n.split(" · ")[0]; return DEAL_TYPES.indexOf(t) >= 0 ? n.slice(t.length + 3) : n; }
function effectivePerformance(db, cid) {
  var rows = cid ? byClient(db, "performance", cid) : (db.performance || []);
  var metaWeek = {}, dealWeek = {};
  (db.meta || []).forEach(function (r) {
    if (cid && r.clientId !== cid) return;
    var k = r.clientId + "|" + weekStart(normDate(r.date));
    metaWeek[k] = (metaWeek[k] || 0) + num(r.spend);
  });
  rows.forEach(function (r) { if (isDealRow(r)) dealWeek[r.clientId + "|" + weekStart(normDate(r.weekStart))] = 1; });
  return rows.map(function (r) {
    var o = {}; for (var k in r) o[k] = r[k];
    o.date = normDate(r.weekStart);
    // A post that isn't counted as a close (part payment, unclear, a repeat of an earlier deal) adds its cash, not its deal value.
    if (isDealRow(r)) { o.adSpend = 0; o.leads = 0; o.deal = true; if (!(num(r.sales) > 0)) o.revenue = 0; return o; }
    if (blank(r.adSpend)) o.adSpend = metaWeek[r.clientId + "|" + o.date] || 0;
    if (dealWeek[r.clientId + "|" + weekStart(o.date)]) { o.sales = 0; o.revenue = 0; o.cash = 0; o.salesFromDeals = true; }
    return o;
  });
}

// ---------- milestones for a new client ----------
function buildMilestonesFor(c, S, makeId) {
  var due = normDate(c.startDate);
  return (S.stages || []).map(function (st, i) {
    due = due ? addDays(due, num(st.days) || 0) : "";
    return { id: makeId("m", i), clientId: c.id, order: i + 1, stage: st.name, owner: st.owner || "us", assignee: st.owner === "client" ? "Client" : c.manager || "", dueDate: num(st.days) && due ? due : "", doneDate: "", doneAt: "", delayBy: "", delayReason: "", notes: "" };
  });
}
// Ticking a milestone: done now, and if it is past due, the delay goes to whoever owned the step.
function tickedMilestone(m, date, stamp) {
  var late = m.dueDate ? daysBetween(normDate(m.dueDate), date) : 0;
  var o = {}; for (var k in m) o[k] = m[k];
  o.doneDate = date; o.doneAt = stamp; o.delayBy = late > 0 ? (m.delayBy || m.owner || "us") : "";
  return o;
}

// ---------- onboarding form → clients ----------
// responses: [{id, submittedAt, email, answers:[{question, answer}]}]. Returns new clients, their milestones (with the
// onboarding-form step ticked at the submission time) and ticks for clients that already existed.
function formAnswer(r, re) { var a = (r.answers || []).filter(function (x) { return re.test(x.question); })[0]; return a ? String(a.answer).trim() : ""; }
// The questionnaire is 4 Google Forms (Google rejects a very long single response). mergeFormParts turns one client's four
// submissions into one response, matched by email (then by exact full name, for a mistyped email).
// parts: [responses of Part 1, of Part 2, ...], same shape as above. Sending a part again replaces that part's answers.
// The id is the client's FIRST Part 1 response, so it never changes; submittedAt is the newest part's time.
function mergeFormParts(parts) {
  var total = (parts || []).length, people = [], byEmail = {}, byName = {}, unmatched = [];
  var isName = /^your full name$|^full name$|^name$/i, isEmail = /^e-?mail/i;
  var mail = function (r) { return (formAnswer(r, isEmail) || r.email || "").trim().toLowerCase(); };
  var sorted = function (list) { return (list || []).slice().sort(function (a, b) { return String(a.submittedAt) < String(b.submittedAt) ? -1 : 1; }); };
  sorted(parts && parts[0]).forEach(function (r) {
    var e = mail(r), n = normName(formAnswer(r, isName)), who = e && byEmail[e];
    if (!who) {
      who = { id: r.id, email: r.email || "", localAt: r.localAt || "", got: [] };
      people.push(who); if (e) byEmail[e] = who;
      if (n) byName[n] = byName[n] ? "many" : who; // two different people with one name: match by email only
    }
    who.got[0] = r;
  });
  for (var i = 1; i < total; i++) sorted(parts[i]).forEach(function (r) {
    var e = mail(r), n = normName(formAnswer(r, isName)), who = (e && byEmail[e]) || (n && byName[n] !== "many" && byName[n]) || null;
    if (who) who.got[i] = r; else unmatched.push({ part: i + 1, id: r.id, name: formAnswer(r, isName), email: e, submittedAt: r.submittedAt });
  });
  return { unmatched: unmatched, responses: people.map(function (w) {
    var out = { id: w.id, email: w.email, localAt: w.localAt, submittedAt: "", completedAt: "", partsTotal: total, partsDone: 0, answers: [] };
    w.got.forEach(function (r, i) {
      if (!r) return;
      out.partsDone++;
      if (String(r.submittedAt) > out.submittedAt) { out.submittedAt = String(r.submittedAt); out.completedAt = r.localAt || ""; }
      out.answers = out.answers.concat((r.answers || []).filter(function (a) { return i === 0 || !(isName.test(a.question) || isEmail.test(a.question)); }));
    });
    return out;
  }) };
}
function formIntake(db, responses, S, skip, makeId) {
  var out = { clients: [], milestones: [], payments: [], ids: [] };
  // New clients from the form start on the default plan (the first plan named VIP, else the first plan) with a fee at its price.
  var defPlan = ((S && S.plans) || []).filter(function (p) { return /vip/i.test(p.name); })[0] || ((S && S.plans) || [])[0] || { name: "", price: 0 };
  var byEmail = {}, byName = {}, byForm = {};
  (db.clients || []).forEach(function (c) { if (c.email) byEmail[String(c.email).toLowerCase()] = c; byName[normName(c.name)] = c; if (c.formResponseId) byForm[c.formResponseId] = c; });
  var usedCodes = usedAnalyserCodes((db.clients || []).concat(out.clients));
  (responses || []).forEach(function (r) {
    if (!r || !r.id) return;
    // A client from the 4-part form is added after Part 1; their onboarding-form step is ticked once all parts are in.
    var multi = num(r.partsTotal) > 1, complete = !multi || num(r.partsDone) >= num(r.partsTotal), allKey = r.id + "#all";
    if (byForm[r.id] || (skip && skip[r.id])) {
      var known = byForm[r.id] || byEmail[(formAnswer(r, /e-?mail/i) || r.email || "").toLowerCase()];
      if (!multi || !complete || !known || (skip && skip[allKey])) return;
      var last = byClient(db, "milestones", known.id).filter(function (m) { return /onboarding|form/i.test(m.stage) && !m.doneDate; })[0];
      var when = String(r.completedAt || r.localAt || r.submittedAt || "");
      if (last) out.milestones.push(tickedMilestone(last, normDate(when.slice(0, 10)) || "", when.slice(0, 16).replace("T", " ")));
      out.ids.push(allKey);
      return;
    }
    var name = formAnswer(r, /full name|your name|^name$/i);
    var email = (formAnswer(r, /e-?mail/i) || r.email || "").toLowerCase();
    if (!name && !email) return;
    // localAt ("yyyy-MM-dd HH:mm" in the agency's time zone) is filled in by the caller; submittedAt is UTC.
    var at = String(r.localAt || r.submittedAt || ""), date = normDate(at.slice(0, 10)) || "", stamp = at ? at.slice(0, 16).replace("T", " ") : "";
    var c = (email && byEmail[email]) || (name && byName[normName(name)]);
    var isNew = !c;
    if (isNew) {
      c = { id: makeId("c", r.id), name: name || email, business: formAnswer(r, /brand|business name/i), email: email, phone: formAnswer(r, /whatsapp|phone|mobile/i), aliases: "", plan: defPlan.name, manager: "", startDate: date, firstLeadDate: "", endDate: "", contractValue: num(defPlan.price) || "", adAccountId: "", status: "active", notes: "Added automatically from the onboarding form.", createdAt: date, formResponseId: r.id, analyser_code: newAnalyserCode(usedCodes), analyser_access: "auto" };
      out.clients.push(c); byEmail[email] = c; byName[normName(c.name)] = c;
      if (num(defPlan.price) > 0) out.payments.push({ id: makeId("p", r.id), clientId: c.id, kind: "new", description: defPlan.name + " fee", amount: num(defPlan.price), dueDate: "", paidAmount: "", paidDate: "", method: "", notes: "Added automatically from the onboarding form (" + date + "); set the due date for the remaining amount", slots: "" });
    } else if (!c.formResponseId) {
      var u = {}; for (var k in c) u[k] = c[k];
      u.formResponseId = r.id; if (!u.email) u.email = email; if (!u.phone) u.phone = formAnswer(r, /whatsapp|phone|mobile/i);
      out.clients.push(u);
    }
    var ms = isNew ? buildMilestonesFor(c, S, function (p, i) { return makeId(p, r.id + "_" + i); }) : byClient(db, "milestones", c.id);
    var step = ms.filter(function (m) { return /onboarding|form/i.test(m.stage) && !m.doneDate; })[0];
    if (multi && complete && r.completedAt) { stamp = String(r.completedAt).slice(0, 16).replace("T", " "); date = normDate(stamp.slice(0, 10)) || date; }
    if (isNew) out.milestones = out.milestones.concat(ms.map(function (m) { return complete && m === step ? tickedMilestone(m, date, stamp) : m; }));
    else if (step && complete) out.milestones.push(tickedMilestone(step, date, stamp));
    out.ids.push(r.id); if (multi && complete) out.ids.push(allKey);
  });
  return out;
}

// ---------- Zoom meetings → which session type ----------
// m: {meetingId, topic, date, time "HH:MM" (local), clients: number of clients matched in the meeting}
var DOW = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
function classifyMeeting(S, m) {
  var dow = DOW[new Date(d2n(m.date) * 864e5).getUTCDay()];
  var mins = function (t) { var p = String(t || "").split(":"); return +p[0] * 60 + (+p[1] || 0); };
  var types = S.sessionTypes || [];
  for (var i = 0; i < types.length; i++) {
    var t = types[i], id = String(t.zoomMeetingId || "").replace(/\D/g, "");
    if (id && id === String(m.meetingId)) return t.key;
  }
  for (i = 0; i < types.length; i++) {
    t = types[i];
    if (m.clients < (num(t.minClients) || 1)) continue;
    if (t.topic && String(m.topic || "").toLowerCase().indexOf(String(t.topic).toLowerCase()) >= 0) return t.key;
    var days = String(t.days || "").toLowerCase();
    var dayOk = days === "daily" || (days && days.indexOf(dow) >= 0);
    if (dayOk && t.time && Math.abs(mins(m.time) - mins(t.time)) <= 90) return t.key;
  }
  for (i = 0; i < types.length; i++) if (truthyStr(types[i].oneToOne) && m.clients === 1) return types[i].key;
  return "";
}
function truthyStr(v) { return v === true || /^(y|yes|true|1)$/i.test(String(v || "")); }

// ---------- reminders ----------
function fillTemplate(t, vars) { return String(t || "").replace(/\{\{(\w+)\}\}/g, function (_, k) { return vars[k] !== undefined ? vars[k] : ""; }); }
function money(v, S) { return (S && S.currency || "₹") + Math.round(num(v)).toLocaleString("en-IN"); }
function teamEmail(S, name) {
  var t = teamMember(S, name);
  return t && t.email ? t.email : "";
}
function teamPhone(S, name) {
  var t = teamMember(S, name);
  return t && t.phone ? t.phone : "";
}
function teamMember(S, name) {
  return (S.team || []).filter(function (m) { return m.name && name && m.name.toLowerCase() === String(name).toLowerCase(); })[0] || null;
}
function lastSent(db, type, clientId, refId) {
  var last = null;
  (db.reminders || []).forEach(function (r) {
    if (r.type === type && r.clientId === clientId && String(r.refId || "") === String(refId || "") && r.status === "sent") {
      var d = normDate(r.sentAt); if (!last || d > last) last = d;
    }
  });
  return last;
}

// Everything that should go out today. Each item: {type, clientId, refId, to, cc, subject, body, reason, skip}
function computeReminders(db, today, S) {
  var out = [];
  var repeat = num(S.repeatDays) || 2;
  function due(type, cid, ref, once) {
    var l = lastSent(db, type, cid, ref);
    if (!l) return true;
    return once ? false : daysBetween(l, today) >= repeat;
  }
  function push(type, c, ref, to, cc, vars, reason) {
    var tpl = S.templates[type] || { subject: type, body: "" };
    vars.agency = S.agencyName; vars.client = c.name; vars.plan = c.plan || ""; vars.manager = c.manager || S.agencyName;
    out.push({
      type: type, clientId: c.id, refId: ref || "", to: to || "", cc: cc || "",
      subject: fillTemplate(tpl.subject, vars), body: fillTemplate(tpl.body, vars), reason: reason,
      skip: to ? "" : "No email address",
    });
  }
  (db.clients || []).forEach(function (c) {
    if (leftProgram(c) || String(c.status || "").trim().toLowerCase() === "paused") return;
    var mgr = teamEmail(S, c.manager);
    var internal = [mgr, S.ownerEmail].filter(Boolean).join(",");
    // 1. stuck at a milestone
    var st = stuckInfo(db, c, today, S);
    if (st) {
      var m = st.milestone;
      var vars = { stage: m.stage, days: st.days, dueDate: normDate(m.dueDate), assignee: m.assignee || "team" };
      if (m.owner === "client") {
        if (due("stuck_client", c.id, m.id)) push("stuck_client", c, m.id, c.email, internal, vars, "Waiting on client for " + st.days + " days at " + m.stage);
      } else {
        var who = teamEmail(S, m.assignee) || mgr || S.ownerEmail;
        if (due("stuck_team", c.id, m.id)) push("stuck_team", c, m.id, who, S.ownerEmail && S.ownerEmail !== who ? S.ownerEmail : "", vars, "Our step overdue " + st.days + " days at " + m.stage);
      }
    }
    // 2. lifecycle: renewal due / term ended
    if (c.endDate) {
      var left = daysBetween(today, normDate(c.endDate));
      var lv = { endDate: normDate(c.endDate), days: Math.abs(left) };
      if (left >= 0 && left <= num(S.renewalDays) && due("renewal_due", c.id, normDate(c.endDate), true))
        push("renewal_due", c, normDate(c.endDate), c.email, internal, lv, "Plan ends in " + left + " days");
      if (left < 0 && left >= -30 && due("term_ended", c.id, normDate(c.endDate), true))
        push("term_ended", c, normDate(c.endDate), c.email, internal, lv, "Plan ended " + (-left) + " days ago");
    }
    // 3. Meta budget running out
    if (isLive(c, today, S)) {
      var b = budgetInfo(db, c.id, today);
      if (b && b.lastData && daysBetween(b.lastData, today) <= 7 && (b.remaining <= 0 || (b.daysLeft !== null && b.daysLeft <= num(S.budgetDaysWarn)))) {
        if (due("budget_low", c.id, "")) push("budget_low", c, "", c.email, internal, { remaining: money(Math.max(0, b.remaining), S), daysLeft: b.daysLeft === null ? 0 : Math.floor(b.daysLeft) }, "Budget left " + money(b.remaining, S));
      }
    }
    // 4. payment ladder: Day -3 / 0 / +2 reminder, Day +3 Pawan call, Day +5 pause, Day +7 VIP pause
    byClient(db, "payments", c.id).forEach(function (p) {
      var lad = paymentLadder(p, today);
      if (!lad) return;
      var o = paymentOutstanding(p);
      var vars = { amount: money(o, S), dueDate: fmtDay(p.dueDate), description: p.description || p.kind || "payment", days: Math.max(0, lad.days) };
      // Send only the current rung. A missed earlier day is not replayed later with stale wording.
      if (lad.key === "soon" && due("payment_reminder", c.id, p.id + ":soon", true))
        push("payment_reminder", c, p.id + ":soon", c.email, internal, vars, "Day -3 reminder: " + money(o, S));
      else if (lad.key === "due" && due("payment_reminder", c.id, p.id + ":due", true))
        push("payment_reminder", c, p.id + ":due", c.email, internal, vars, "Day 0 reminder: " + money(o, S));
      else if (lad.key === "plus2" && due("payment_plus2", c.id, p.id + ":plus2", true))
        push("payment_plus2", c, p.id + ":plus2", c.email, internal, vars, "Day +2 reminder: " + money(o, S));
      else if (lad.key === "pawan" && due("payment_pawan", c.id, p.id + ":pawan", true)) {
        var pawan = teamEmail(S, "Pawan") || S.ownerEmail;
        push("payment_pawan", c, p.id + ":pawan", pawan, internal, vars, "Pawan call: " + money(o, S) + " is " + lad.days + " days overdue");
      } else if (lad.key === "pause" && due("payment_pause", c.id, p.id + ":pause", true))
        push("payment_pause", c, p.id + ":pause", internal, "", vars, "Delivery / Ads / 1:1 Pause: " + money(o, S));
      else if (lad.key === "vip" && due("payment_vip", c.id, p.id + ":vip", true))
        push("payment_vip", c, p.id + ":vip", internal, "", vars, "VIP Group Pause: " + money(o, S));
      else if (lad.days === 1 && due("payment_overdue", c.id, p.id))
        push("payment_overdue", c, p.id, internal, "", vars, "Invoice overdue");
    });
  });
  // 5. daily nudge to each account manager to update the tracker (clients with no manager go to the owner)
  var groups = {};
  (db.clients || []).filter(function (c) { return isLive(c, today, S); }).forEach(function (c) {
    var who = (S.team || []).filter(function (m) { return m.name && c.manager && m.name.toLowerCase() === String(c.manager).toLowerCase(); })[0];
    var key = who ? who.name : "";
    (groups[key] = groups[key] || []).push(c);
  });
  Object.keys(groups).forEach(function (name) {
    var to = name ? teamEmail(S, name) : S.ownerEmail;
    var ref = "team:" + (name || "owner");
    if (!due("daily_log", ref, today, true)) return;
    var list = groups[name].map(function (c) {
      var m = currentMilestone(clientMilestones(db, c.id)), st = stuckInfo(db, c, today, S);
      var lastCall = byClient(db, "calls", c.id).map(function (x) { return normDate(x.date); }).sort().pop();
      return "- " + c.name + ": " + (m ? "at \"" + m.stage + "\"" + (st ? ", " + st.days + " days overdue" : "") : "all steps done") + (lastCall ? "; last review call " + lastCall : "; no review call logged yet");
    }).join("\n");
    push("daily_log", { id: ref, name: name || S.agencyName }, today, to, "", { member: name || "team", count: groups[name].length, date: today, list: list, url: S.trackerUrl || "" }, "Daily update for " + (name || "unassigned clients"));
  });
  return out;
}

// ---------- launch clock, bottlenecks, payment ladder, command list ----------
var BOTTLENECKS = [
  { key: "foundation", label: "Foundation" },
  { key: "shoot", label: "Ad/VSL Shoot" },
  { key: "tech", label: "Tech/Funnel" },
  { key: "ads", label: "Ads Live" },
];
function bottleneckOf(stage) {
  var s = String(stage || "").toLowerCase();
  if (/ads live|optimisation|optimization/.test(s)) return BOTTLENECKS[3];
  if (/funnel|tech/.test(s)) return BOTTLENECKS[2];
  if (/ad script|ad shoot|landing|vsl/.test(s)) return BOTTLENECKS[1];
  return BOTTLENECKS[0];
}
function adsLiveDone(ms) {
  var cur = currentMilestone(ms);
  if (ms.some(function (m) { return /ads live/i.test(m.stage) && m.doneDate; })) return true;
  if (cur && /optimisation|optimization/i.test(cur.stage)) return true;
  return ms.length > 0 && !cur;
}
function launchInfo(db, c, today, S) {
  var ms = clientMilestones(db, c.id);
  var start = normDate(c.startDate) || normDate(c.createdAt);
  var days = start ? daysBetween(start, today) : null;
  var launched = adsLiveDone(ms);
  var cur = currentMilestone(ms);
  var bn = cur ? bottleneckOf(cur.stage) : { key: "done", label: "Launched" };
  var limit = num(S && S.launchDays) || 14;
  var pre = isLive(c, today, S) && c.status !== "paused" && !launched;
  return {
    start: start, days: days, launched: launched, preLaunch: pre, current: cur, bottleneck: bn,
    stalled: !!(pre && days !== null && days > limit),
    limit: limit,
  };
}
// days = today - dueDate: -3 means due in 3 days, 0 = due today, +5 = 5 days overdue.
function paymentLadder(p, today) {
  if (!p || paymentOutstanding(p) <= 0 || !p.dueDate || refundToCheck(p)) return null;
  var days = daysBetween(normDate(p.dueDate), today);
  var key = "later", label = "Upcoming", badge = "";
  if (days >= 7) { key = "vip"; label = "VIP Group Pause"; badge = "red"; }
  else if (days >= 5) { key = "pause"; label = "Delivery / Ads / 1:1 Pause"; badge = "red"; }
  else if (days >= 3) { key = "pawan"; label = "Pawan call"; badge = "red"; }
  else if (days >= 2) { key = "plus2"; label = "Payment reminder due"; badge = "amber"; }
  else if (days >= 1) { key = "overdue"; label = "Payment overdue"; badge = "amber"; }
  else if (days === 0) { key = "due"; label = "Payment reminder due"; badge = "amber"; }
  else if (days >= -3) { key = "soon"; label = "Payment reminder due"; badge = "gold"; }
  return {
    key: key, label: label, badge: badge, days: days,
    crossed0: days >= 0, crossed3: days >= 3, crossed5: days >= 5, crossed7: days >= 7,
    reminderDay: days === -3 || days === 0 || days === 2,
  };
}
function waDigits(phone) {
  var d = String(phone || "").replace(/\D/g, "");
  if (d.length === 10) d = "91" + d;
  if (d.length === 11 && d.charAt(0) === "0") d = "91" + d.slice(1);
  return d.length >= 10 ? d : "";
}
function waLink(phone, text) {
  var d = waDigits(phone);
  return d ? "https://wa.me/" + d + (text ? "?text=" + encodeURIComponent(text) : "") : "";
}
function ownerNames(db, S) {
  var seen = {}, out = [];
  function add(n) {
    n = String(n || "").trim();
    if (!n || /^client$/i.test(n) || seen[n.toLowerCase()]) return;
    seen[n.toLowerCase()] = 1; out.push(n);
  }
  (S.team || []).forEach(function (t) { add(t.name); });
  (db.clients || []).forEach(function (c) { add(c.manager); });
  (db.milestones || []).forEach(function (m) { add(m.assignee); });
  (db.actions || []).forEach(function (a) { add(a.owner); });
  return out;
}
function sameOwner(a, b) { return a && b && String(a).toLowerCase() === String(b).toLowerCase(); }
function firstName(n) { return String(n || "").replace(/^Sample:\s*/i, "").split(/\s+/)[0] || "there"; }
function fmtDay(s) {
  if (!isDate(s)) return s || "";
  var M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var p = String(s).slice(0, 10).split("-");
  return +p[2] + " " + M[+p[1] - 1] + " " + p[0];
}
function reminderCopy(kind, ctx, S) {
  var agency = (S && S.agencyName) || "HT Syndicate";
  var who = firstName(ctx.client);
  var amt = ctx.amount ? money(ctx.amount, S) : "";
  var due = fmtDay(ctx.dueDate);
  if (kind === "pay_soon") return "Hi " + who + ", a quick reminder that " + amt + " for " + (ctx.description || "your program") + " is due on " + due + ". Please complete the payment and share the UTR once it is done. Team " + agency;
  if (kind === "pay_due") return "Hi " + who + ", your payment of " + amt + " for " + (ctx.description || "your program") + " is due today. Kindly complete it today so we can keep delivery moving. Team " + agency;
  if (kind === "pay_plus2") return "Hi " + who + ", " + amt + " for " + (ctx.description || "your program") + " was due on " + due + " and is still pending. Please clear it today and share the UTR. Team " + agency;
  if (kind === "pay_pawan") return "Hi " + who + ", " + amt + " was due on " + due + " and is still pending. Pawan will call you in the next 48 hours to close this. Please keep your phone available. Team " + agency;
  if (kind === "pay_pause") return "Hi " + who + ", payment of " + amt + " is " + ctx.days + " days overdue. As per our terms, delivery, ads and 1:1s are paused until this is cleared. Please pay today. Team " + agency;
  if (kind === "pay_vip") return "Hi " + who + ", payment of " + amt + " is " + ctx.days + " days overdue. VIP group access is paused until the amount is received. Please settle this today. Team " + agency;
  if (kind === "pay_overdue") return "Hi " + who + ", " + amt + " for " + (ctx.description || "your program") + " was due on " + due + " and is still pending. Please clear it today and share the UTR. Team " + agency;
  if (kind === "stalled_client") return "Hi " + who + ", we are on day " + ctx.days + " and your launch is still waiting at " + (ctx.stage || "the current step") + ". Could you finish this today so we can keep your launch on track? Team " + agency;
  if (kind === "stalled_team") return (ctx.owner || "Team") + ", " + (ctx.client || "this client") + " is on day " + ctx.days + " and still not launched. They are stuck at " + (ctx.stage || "the current step") + " (" + (ctx.bottleneck || "") + "). Please chase this today and update the tracker.";
  if (kind === "stuck_client") return "Hi " + who + ", the \"" + (ctx.stage || "current") + "\" step has been waiting on your side for " + ctx.days + " days. Could you finish it today so we can keep your launch on schedule? Team " + agency;
  if (kind === "stuck_team") return (ctx.owner || "Team") + ", " + (ctx.client || "this client") + " has been stuck at \"" + (ctx.stage || "current") + "\" for " + ctx.days + " days past due. This step is ours. Please finish it or update the tracker with the reason.";
  if (kind === "action_overdue") return (ctx.owner || "Team") + ", action item for " + (ctx.client || "a client") + " is overdue: \"" + (ctx.text || "") + "\"" + (ctx.dueDate ? " (due " + fmtDay(ctx.dueDate) + ")" : "") + ". Please close it or log a follow-up today.";
  if (kind === "action_open") return (ctx.owner || "Team") + ", action item for " + (ctx.client || "a client") + ": \"" + (ctx.text || "") + "\"" + (ctx.dueDate ? " (due " + fmtDay(ctx.dueDate) + ")" : "") + ". Please close it or log a follow-up.";
  if (kind === "pawan_internal") return "Pawan, " + (ctx.client || "a client") + " still has " + amt + " outstanding, due on " + fmtDay(ctx.dueDate) + " (" + ctx.days + " days ago). Please call them in the next 48 hours to close this.";
  return "Hi " + who + ", following up from Team " + agency + ".";
}
function payReminderKind(lad) {
  if (!lad) return "pay_overdue";
  if (lad.key === "soon") return "pay_soon";
  if (lad.key === "due") return "pay_due";
  if (lad.key === "plus2") return "pay_plus2";
  if (lad.key === "pawan") return "pay_pawan";
  if (lad.key === "pause") return "pay_pause";
  if (lad.key === "vip") return "pay_vip";
  return "pay_overdue";
}
// Still with us: not churned / cancelled, not our own entry, and the plan term hasn't ended.
function withUs(c, today, S) {
  return !!c && !leftProgram(c) && c.plan !== "Internal" && lifecycle(c, today, S) !== "Term ended";
}
// Who the delay is on: "client" when it waits on the client (their step, their payment), "team" when it waits on us.
function delaySide(owner, users) {
  if (/^client$/i.test(String(owner || "").trim())) return "client";
  return teamUserFor(owner, users) ? "team" : "client";
}
// The team member (Users directory) an owner name belongs to, matched by full or first name; null for clients and blanks.
function teamUserFor(owner, users) {
  owner = String(owner || "").trim(); if (!owner || /^client$/i.test(owner)) return null;
  var list = (users || []).filter(function (u) { return u.active !== false && u.active !== "false"; });
  for (var i = 0; i < list.length; i++) { var u = list[i]; if (namesMatch(owner, u.name) || namesMatch(owner, u.shortName)) return u; }
  return null;
}
// Everything that needs a person today. Each item is ready for the Needs action page.
// Clients who are no longer with us (churned, cancelled, term ended) are left out unless opts.includeEnded is set.
function commandItems(db, today, S, opts) {
  var items = [], users = (S && S.users) || DEFAULT_USERS, includeEnded = opts && opts.includeEnded;
  (db.clients || []).forEach(function (c) {
    if (leftProgram(c) || c.plan === "Internal") return;
    if (!includeEnded && !withUs(c, today, S)) return;
    var li = launchInfo(db, c, today, S);
    var st = stuckInfo(db, c, today, S);
    if (c.status !== "paused" && li.stalled) {
      var owner = stallOwner(c, li);
      var clientStep = li.current && li.current.owner === "client";
      items.push({
        id: "stall:" + c.id, kind: "stalled", sev: 3, clientId: c.id, owner: owner, delayBy: clientStep ? "client" : "team",
        title: c.name + " stalled past Day " + li.limit, detail: "Day " + li.days + " · stuck at " + (li.current ? li.current.stage : "no open step") + " · " + li.bottleneck.label,
        stage: li.current ? li.current.stage : "", bottleneck: li.bottleneck.key, days: li.days,
        phone: clientStep ? (c.phone || "") : teamPhone(S, owner),
        copyKind: clientStep ? "stalled_client" : "stalled_team",
        ctx: { client: c.name, days: li.days, stage: li.current ? li.current.stage : "", bottleneck: li.bottleneck.label, owner: owner },
        milestoneId: li.current ? li.current.id : "",
      });
    } else if (c.status !== "paused" && st) {
      var own = st.milestone.owner === "client" ? (c.manager || "Suraj") : (st.milestone.assignee || c.manager || "Suraj");
      items.push({
        id: "stuck:" + st.milestone.id, kind: "stuck", sev: 3, clientId: c.id, owner: own, delayBy: st.milestone.owner === "client" ? "client" : "team",
        title: c.name + " overdue at " + st.milestone.stage, detail: st.days + " days past due · " + (st.milestone.owner === "client" ? "waiting on client" : "on us"),
        stage: st.milestone.stage, days: st.days, phone: st.milestone.owner === "client" ? (c.phone || "") : teamPhone(S, own),
        copyKind: st.milestone.owner === "client" ? "stuck_client" : "stuck_team",
        ctx: { client: c.name, days: st.days, stage: st.milestone.stage, owner: own },
        milestoneId: st.milestone.id,
      });
    }
    byClient(db, "payments", c.id).forEach(function (p) {
      var lad = paymentLadder(p, today);
      if (!lad || lad.key === "later") return;
      var o = paymentOutstanding(p);
      var payOwner = lad.crossed3 ? "Pawan" : (c.manager || "Suraj");
      items.push({
        id: "pay:" + p.id, kind: "payment", sev: lad.crossed5 ? 3 : lad.crossed0 ? 2 : 1, clientId: c.id, owner: payOwner, delayBy: "client",
        title: c.name + " · " + money(o, S), detail: lad.label + (lad.days > 0 ? " · " + lad.days + " days overdue" : lad.days === 0 ? " · due today" : " · due in " + (-lad.days) + " days"),
        ladder: lad, amount: o, paymentId: p.id, phone: c.phone || "",
        copyKind: payReminderKind(lad),
        ctx: { client: c.name, amount: o, description: p.description || p.kind || "payment", dueDate: normDate(p.dueDate), days: Math.max(0, lad.days) },
      });
    });
  });
  (db.actions || []).forEach(function (a) {
    if (truthy(a.done) || !a.dueDate || normDate(a.dueDate) >= today) return;
    var c = (db.clients || []).filter(function (x) { return x.id === a.clientId; })[0];
    if (!c || leftProgram(c) || String(c.status || "").trim().toLowerCase() === "paused") return;
    if (!includeEnded && !withUs(c, today, S)) return;
    var own = a.owner || c.manager || "Suraj";
    items.push({
      id: "act:" + a.id, kind: "action", sev: 2, clientId: c.id, owner: own, delayBy: delaySide(own, users),
      title: a.text, detail: "Action overdue · " + c.name + (a.dueDate ? " · due " + normDate(a.dueDate) : ""),
      actionId: a.id, phone: /^client$/i.test(own) ? (c.phone || "") : teamPhone(S, own),
      copyKind: "action_overdue",
      ctx: { client: c.name, owner: own, text: a.text, dueDate: normDate(a.dueDate) },
    });
  });
  return items.sort(function (a, b) { return b.sev - a.sev || String(a.title).localeCompare(String(b.title)); });
}
function stallOwner(c, li) {
  if (li.current && li.current.owner === "client") return c.manager || "Suraj";
  return (li.current && li.current.assignee) || c.manager || "Suraj";
}
function ownerPlate(db, today, S, name) {
  var items = commandItems(db, today, S).filter(function (it) { return !name || sameOwner(it.owner, name); });
  var stalled = (db.clients || []).filter(function (c) {
    var li = launchInfo(db, c, today, S);
    if (!li.stalled) return false;
    if (!name) return true;
    return sameOwner(stallOwner(c, li), name);
  });
  var openActs = (db.actions || []).filter(function (a) {
    if (truthy(a.done) || (name && !sameOwner(a.owner, name))) return false;
    var c = (db.clients || []).filter(function (x) { return x.id === a.clientId; })[0];
    return c && !leftProgram(c) && String(c.status || "").trim().toLowerCase() !== "paused";
  });
  var overdueActs = openActs.filter(function (a) { return a.dueDate && normDate(a.dueDate) < today; });
  return { name: name || "All", items: items, stalled: stalled, openActs: openActs, overdueActs: overdueActs, overdue: items.filter(function (it) { return it.sev >= 2; }).length };
}

// ---------- team logins: departments and what each one sees ----------
// Each team member logs in with their own password (checked by the Apps Script; never in this code or the Sheet).
// Their department decides which pages they see and which tables the Apps Script sends to their browser.
var DEPARTMENTS = [
  { key: "admin", label: "Admin (everything)" },
  { key: "marketing", label: "Marketing" },
  { key: "tech", label: "Tech & funnel" },
  { key: "accounts", label: "Business coach & accounts" },
  { key: "sales", label: "Sales" },
];
var DEFAULT_ACCESS = { "USR-001": "admin", "USR-008": "admin", "USR-003": "marketing", "USR-004": "tech", "USR-002": "accounts", "USR-005": "sales", "USR-006": "sales", "USR-007": "sales" };
// Pages (route names) per department; admin sees every page.
var DEPT_ROUTES = {
  marketing: ["today", "clients", "client", "milestones", "foundation", "meta", "meta-connect", "results", "calls", "mirror"],
  tech: ["today", "clients", "client", "milestones", "foundation", "reminders"],
  accounts: ["", "today", "clients", "client", "milestones", "payments", "calls", "attendance", "results", "reminders", "mirror"],
  sales: ["hts"],
};
// Tables the Apps Script sends to (read) and accepts from (write) each department. settings and users are read by all.
var DEPT_TABLES = {
  marketing: { read: ["clients", "milestones", "calls", "actions", "performance", "meta", "budgets", "attendance", "reminders"], write: ["clients", "milestones", "calls", "actions", "performance", "meta", "budgets"] },
  tech: { read: ["clients", "milestones", "actions", "reminders"], write: ["milestones", "actions", "reminders"] },
  accounts: { read: ["clients", "milestones", "calls", "actions", "payments", "performance", "budgets", "sessions", "attendance", "reminders"], write: ["clients", "milestones", "calls", "actions", "payments", "performance", "sessions", "attendance", "reminders"] },
  sales: { read: ["hts_daily", "hts_sales", "hts_leads", "hts_bookings", "hts_optins", "call_analyser_logs"], write: [] },
};
function accessMap(S) {
  var out = {}, k;
  for (k in DEFAULT_ACCESS) out[k] = DEFAULT_ACCESS[k];
  var a = (S && S.access) || {};
  for (k in a) if (a[k]) out[k] = a[k];
  return out;
}
function deptOf(S, userId) { var d = accessMap(S)[userId]; return DEPT_ROUTES[d] || d === "admin" ? d : ""; }
function deptLabel(key) { var d = DEPARTMENTS.filter(function (x) { return x.key === key; })[0]; return d ? d.label : "No access"; }
function canSeeRoute(dept, routeName) { return dept === "admin" || (DEPT_ROUTES[dept] || []).indexOf(routeName || "") >= 0; }
function homeRoute(dept) { return dept === "admin" ? "" : (DEPT_ROUTES[dept] || [""])[0]; }
function canReadTable(dept, t) { return dept === "admin" || t === "settings" || t === "users" || ((DEPT_TABLES[dept] || {}).read || []).indexOf(t) >= 0; }
function canWriteTable(dept, t) { return dept === "admin" || ((DEPT_TABLES[dept] || {}).write || []).indexOf(t) >= 0; }
// A copy of the database with only the tables this department may read (the rest come back empty).
function dbForDept(db, dept) {
  var out = {};
  for (var t in db) out[t] = canReadTable(dept, t) ? db[t] : [];
  return out;
}

// ---------- users, attribution, team SLA ----------
var DEFAULT_USERS = [
  { id: "USR-001", name: "Suraj More", shortName: "Suraj", role: "Founder / Closer", function: "Sales & Closing", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-002", name: "Pawan", shortName: "Pawan", role: "Head Business Coach", function: "Delivery & Coaching", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-003", name: "Ritesh", shortName: "Ritesh", role: "Head of Ads & Funnels", function: "Marketing & Ads", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-004", name: "Joevita", shortName: "Joevita", role: "Automations & Tech", function: "Ops & Tech", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-005", name: "Shivani Sahu", shortName: "Shivani Sahu", role: "Closer", function: "Sales & Closing", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-006", name: "Prananjay", shortName: "Prananjay", role: "Closer", function: "Sales & Closing", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-007", name: "Anjali", shortName: "Anjali", role: "Setter", function: "Setting & Triage", email: "", phone: "", active: true, createdAt: "2026-01-01" },
  { id: "USR-008", name: "Riddhi", shortName: "Riddhi", role: "Director / Finance", function: "Finance & Collections", email: "", phone: "", active: true, createdAt: "2026-01-01" },
];
var HTS_FUNCTIONS = [
  { key: "marketing", label: "Marketing & Ads", owners: ["USR-003"] },
  { key: "setting", label: "Setting & Triage", owners: ["USR-007"] },
  { key: "sales", label: "Sales & Closing", owners: ["USR-001", "USR-005", "USR-006"] },
  { key: "finance", label: "Finance & Collections", owners: ["USR-008"] },
  { key: "delivery", label: "Delivery & Coaching", owners: ["USR-002"] },
  { key: "ops", label: "Ops & Tech / Team SLA", owners: ["USR-004"] },
];
function userNum(id) { var m = String(id || "").match(/USR-(\d+)/i); return m ? +m[1] : 0; }
function nextUserId(users) {
  var max = 0;
  (users || []).forEach(function (u) { max = Math.max(max, userNum(u.id)); });
  var n = String(max + 1); while (n.length < 3) n = "0" + n;
  return "USR-" + n;
}
function namesMatch(a, b) {
  if (!a || !b) return false;
  var na = normName(a), nb = normName(b);
  if (na === nb) return true;
  var fa = na.split(" ")[0], fb = nb.split(" ")[0];
  return !!(fa && fa === fb && fa.length > 2);
}
function cloneUser(u) {
  return { id: u.id, name: u.name || "", shortName: u.shortName || firstName(u.name), role: u.role || "", function: u.function || "", email: u.email || "", phone: u.phone || "", active: u.active === undefined || u.active === "" ? true : truthy(u.active) || u.active === true, createdAt: u.createdAt || "" };
}
function ensureUsers(users, team) {
  var out = (users && users.length ? users : DEFAULT_USERS).map(cloneUser);
  var seen = {};
  out.forEach(function (u) { if (u.id) seen[u.id] = 1; });
  (team || []).forEach(function (t) {
    if (!t || !t.name) return;
    var hit = out.filter(function (u) { return namesMatch(u.name, t.name) || namesMatch(u.shortName, t.name); })[0];
    if (hit) {
      if (t.email && !hit.email) hit.email = t.email;
      if (t.phone && !hit.phone) hit.phone = t.phone;
      return;
    }
    var id = nextUserId(out);
    out.push(cloneUser({ id: id, name: t.name, shortName: firstName(t.name), role: "", function: "", email: t.email || "", phone: t.phone || "", active: true, createdAt: "" }));
  });
  return out;
}
function syncTeamFromUsers(team, users) {
  var byName = {};
  (team || []).forEach(function (t) { if (t.name) byName[String(t.name).toLowerCase()] = t; });
  var out = (team || []).map(function (t) { var o = {}; for (var k in t) o[k] = t[k]; return o; });
  (users || []).forEach(function (u) {
    if (!truthy(u.active) && u.active !== true) return;
    var hit = out.filter(function (t) { return namesMatch(t.name, u.name) || namesMatch(t.name, u.shortName); })[0];
    if (hit) {
      if (u.email && !hit.email) hit.email = u.email;
      if (u.phone && !hit.phone) hit.phone = u.phone;
    }
  });
  return out;
}
function usersFrom(db, S) {
  var rows = (db && db.users) || [];
  if (rows.length) return ensureUsers(rows, (S && S.team) || []);
  return ensureUsers((S && S.users) || [], (S && S.team) || []);
}
function findUser(users, nameOrId) {
  if (!nameOrId) return null;
  var s = String(nameOrId).trim();
  var list = users || [];
  var byId = list.filter(function (u) { return String(u.id).toLowerCase() === s.toLowerCase(); })[0];
  if (byId) return byId;
  return list.filter(function (u) { return namesMatch(u.name, s) || namesMatch(u.shortName, s); })[0] || null;
}
function userLabel(users, idOrName) {
  var u = findUser(users, idOrName);
  return u ? u.name : (idOrName || "–");
}
function pendingStage(dueDate, today, done) {
  if (truthy(done)) return { key: "done", stage: 0, label: "Completed", badge: "green", flag: "" };
  if (!dueDate) return { key: "on_track", stage: 0, label: "On Track", badge: "green", flag: "" };
  var days = daysBetween(normDate(dueDate), today);
  if (days < 0) return { key: "on_track", stage: 0, label: "On Track", badge: "green", flag: "" };
  if (days === 0) return { key: "due_today", stage: 1, label: "Due Today", badge: "gold", flag: "Stage 1" };
  if (days <= 2) return { key: "overdue_1_2", stage: 2, label: "Overdue 1–2d", badge: "amber", flag: "Stage 2 · Pending 24h+" };
  if (days <= 4) return { key: "overdue_3_4", stage: 3, label: "Overdue 3–4d", badge: "amber", flag: "Stage 3 · Pending 48h+" };
  return { key: "critical", stage: 4, label: "Critical 5d+ / Escalated", badge: "red", flag: "Stage 4 · Escalated" };
}
function hoursBetween(a, b) {
  var ta = Date.parse(a), tb = Date.parse(b);
  if (!isFinite(ta) || !isFinite(tb)) return null;
  return (tb - ta) / 36e5;
}
function hydrateAction(a, today, users) {
  var o = {}; for (var k in a) o[k] = a[k];
  var u = findUser(users, o.assignedToId) || findUser(users, o.owner);
  if (u) { o.assignedToId = o.assignedToId || u.id; o.owner = o.owner || u.shortName || u.name; }
  var st = pendingStage(o.dueDate, today, o.done);
  o.pendingStage = st.key;
  o._stage = st;
  return o;
}
function assignAction(base, opts) {
  var o = {}; for (var k in (base || {})) o[k] = base[k];
  o.id = o.id || opts.id;
  o.text = opts.text || o.text || "";
  o.clientId = opts.clientId !== undefined ? opts.clientId : (o.clientId || "");
  o.callId = o.callId || "";
  o.dueDate = opts.dueDate || o.dueDate || "";
  o.note = opts.note || o.note || "";
  o.kind = opts.kind || o.kind || "reminder";
  o.assignedToId = opts.assignedToId;
  o.assignedById = opts.assignedById;
  o.assignedAt = opts.assignedAt;
  o.owner = opts.ownerName || o.owner || "";
  o.done = false;
  o.completedById = "";
  o.completedAt = "";
  o.pendingStage = pendingStage(o.dueDate, opts.today, false).key;
  return o;
}
function completeAction(a, byId, at, today) {
  var o = {}; for (var k in a) o[k] = a[k];
  o.done = true;
  o.completedById = byId || o.completedById || "";
  o.completedAt = at || o.completedAt || "";
  o.pendingStage = "done";
  if (today) o.pendingStage = pendingStage(o.dueDate, today, true).key;
  return o;
}
function reopenAction(a, today) {
  var o = {}; for (var k in a) o[k] = a[k];
  o.done = false; o.completedById = ""; o.completedAt = "";
  o.pendingStage = pendingStage(o.dueDate, today, false).key;
  return o;
}
function actionAudit(a, users) {
  var to = userLabel(users, a.assignedToId || a.owner);
  if (!truthy(a.done)) return "Assigned to " + to + (a.assignedAt ? " · " + a.assignedAt : "");
  var by = userLabel(users, a.completedById || a.assignedToId || a.owner);
  return "Assigned to " + to + " → Completed by " + by + (a.completedAt ? " on " + a.completedAt : "");
}
function teamMetrics(actions, today, userId) {
  var rows = userId ? (actions || []).filter(function (a) { return a.assignedToId === userId; }) : (actions || []).slice();
  var assigned = rows.length;
  var open = rows.filter(function (a) { return !truthy(a.done); });
  var completed = rows.filter(function (a) { return truthy(a.done); });
  var overdue = open.filter(function (a) { return a.dueDate && normDate(a.dueDate) < today; });
  var onTime = completed.filter(function (a) {
    if (!a.dueDate) return true;
    var doneDay = a.completedAt ? normDate(a.completedAt) : "";
    return doneDay && doneDay <= normDate(a.dueDate);
  });
  var stages = { due_today: 0, overdue_1_2: 0, overdue_3_4: 0, critical: 0, on_track: 0 };
  open.forEach(function (a) { var k = pendingStage(a.dueDate, today, false).key; stages[k] = (stages[k] || 0) + 1; });
  var tats = completed.map(function (a) { return hoursBetween(a.assignedAt, a.completedAt); }).filter(function (h) { return h !== null && h >= 0; });
  var avgH = tats.length ? tats.reduce(function (s, x) { return s + x; }, 0) / tats.length : null;
  return {
    assigned: assigned, open: open.length, completed: completed.length,
    completionRate: assigned ? completed.length / assigned : null,
    onTimeRate: completed.length ? onTime.length / completed.length : null,
    overdue: overdue.length, stages: stages,
    avgTurnaroundHours: avgH, avgTurnaroundDays: avgH === null ? null : avgH / 24,
  };
}

// ---------- HTS Sales Tracker aggregation ----------
var MONTH_INDEX = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function isJsDate(v) { return v instanceof Date || Object.prototype.toString.call(v) === "[object Date]"; }
function pad2(n) { return ("0" + n).slice(-2); }
function sheetSerialToDate(v) {
  // Google Sheets getValues() returns real Date objects for date cells. Check that first:
  // String(date).slice(0, 10) is "Tue Dec 01", which the frontend used to drop.
  if (isJsDate(v)) return isNaN(v) ? "" : normDate(v);
  if (v === "" || v === null || v === undefined) return "";
  if (isDate(v)) return String(v).slice(0, 10);
  var raw = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(raw)) {
    var n = num(v);
    if (n > 20000 && n < 80000) return n2d(Math.round(n - 25569));
  }
  var m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + "-" + pad2(m[2]) + "-" + pad2(m[1]);
  var md = raw.match(/^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\s+(\d{1,2})(?:[,\s]+(\d{4}))?/);
  if (md && MONTH_INDEX[md[1].slice(0, 3).toLowerCase()]) {
    var year = md[3] ? +md[3] : (new Date()).getFullYear();
    var iso = year + "-" + pad2(MONTH_INDEX[md[1].slice(0, 3).toLowerCase()]) + "-" + pad2(md[2]);
    if (!md[3]) {
      var today = new Date();
      var tIso = new Date(today.getTime() - today.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      if (iso > addDays(tIso, 45)) iso = (year - 1) + iso.slice(4);
    }
    return iso;
  }
  var nd = normDate(raw.slice(0, 10));
  return isDate(nd) ? nd : "";
}
function dailyRowBlank(r) {
  if (!r) return true;
  return ["adSpend", "leads", "callsBooked", "closes", "revenue", "newCash", "recurring"].every(function (k) { return !num(r[k]); });
}
function yesish(v) { return /^(y|yes|true|1|showed|closed|fit)$/i.test(String(v || "").trim()) || truthy(v); }
function funnelFromDaily(rows) {
  var a = { adSpend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, autoCalls: 0, callsBooked: 0, tsTaken: 0, ssBooked: 0, ssTaken: 0, offered: 0, triageNoShows: 0, salesNoShows: 0, cancelled: 0, closes: 0, revenue: 0, newCash: 0, recurring: 0, days: 0 };
  (rows || []).forEach(function (r) {
    if (!r || !r.date || dailyRowBlank(r)) return;
    a.days++;
    ["adSpend", "impressions", "reach", "clicks", "leads", "autoCalls", "callsBooked", "tsTaken", "ssBooked", "ssTaken", "offered", "triageNoShows", "salesNoShows", "cancelled", "closes", "revenue", "newCash", "recurring"].forEach(function (k) { a[k] += num(r[k]); });
  });
  a.cpl = a.leads ? a.adSpend / a.leads : null;
  a.cpc = a.clicks ? a.adSpend / a.clicks : null;
  a.lpConv = a.clicks ? a.leads / a.clicks : null;
  a.costPerAuto = a.autoCalls ? a.adSpend / a.autoCalls : null;
  a.costPerCall = a.callsBooked ? a.adSpend / a.callsBooked : null;
  a.cpa = a.closes ? a.adSpend / a.closes : null;
  a.roas = a.adSpend ? a.revenue / a.adSpend : null;
  a.cashRoas = a.adSpend ? (a.newCash + a.recurring) / a.adSpend : null;
  a.cashCollected = a.newCash + a.recurring;
  a.collectionRate = a.revenue ? a.cashCollected / a.revenue : null;
  a.triageShow = (a.tsTaken + a.triageNoShows) ? a.tsTaken / (a.tsTaken + a.triageNoShows) : (a.callsBooked ? a.tsTaken / a.callsBooked : null);
  a.salesShow = (a.ssTaken + a.salesNoShows) ? a.ssTaken / (a.ssTaken + a.salesNoShows) : (a.ssBooked ? a.ssTaken / a.ssBooked : null);
  a.closeRate = a.ssTaken ? a.closes / a.ssTaken : null;
  a.offerRate = a.ssTaken ? a.offered / a.ssTaken : null;
  return a;
}
function dailyInPeriod(rows, key, gran) {
  return (rows || []).filter(function (r) { return r.date && !dailyRowBlank(r) && inPeriod(r.date, key, gran); });
}
function closerBreakdown(sales) {
  var map = {};
  (sales || []).forEach(function (r) {
    var name = String(r.closer || "Unassigned").trim() || "Unassigned";
    var o = map[name] || (map[name] = { closer: name, calls: 0, showed: 0, booked: 0, offered: 0, closes: 0 });
    o.calls++;
    if (yesish(r.tShowed) || yesish(r.sShowed)) o.showed++;
    if (yesish(r.sBooked)) o.booked++;
    if (yesish(r.sShowed)) o.offered++;
    if (yesish(r.closed)) o.closes++;
  });
  return Object.keys(map).map(function (k) { var o = map[k]; o.closeRate = o.showed ? o.closes / o.showed : (o.calls ? o.closes / o.calls : null); return o; }).sort(function (a, b) { return b.closes - a.closes || b.calls - a.calls; });
}
function leadStats(leads) {
  var n = (leads || []).length, contacted = 0, fit = 0, unfit = 0, booked = 0;
  (leads || []).forEach(function (r) {
    if (yesish(r.contacted) || /contacted|yes/i.test(r.contacted)) contacted++;
    if (/unfit/i.test(r.fit)) unfit++; else if (/fit/i.test(r.fit) || yesish(r.fit)) fit++;
    if (yesish(r.callBooked) || /booked|yes/i.test(r.callBooked)) booked++;
  });
  return { leads: n, contacted: contacted, contactedPct: n ? contacted / n : null, fit: fit, unfit: unfit, booked: booked };
}
// One row per Cashfree order: the same payment can arrive both from the API and from a sheet export.
function cashfreeUnique(rows) {
  var seen = {};
  return (rows || []).filter(function (r) { var k = String(r.orderId || r.id || ""); if (!k) return true; if (seen[k]) return false; seen[k] = 1; return true; });
}
// Cashfree API payments as hts_cashfree rows; skips any order already in the table (e.g. pasted from the Sales Tracker).
function cashfreeHtsRows(existing, txns, refunds) {
  var have = {}, old = {}, byId = {};
  (existing || []).forEach(function (r) { if (/^cfapi_/.test(String(r.id))) old[r.id] = r; });
  (existing || []).forEach(function (r) { if (r.orderId) have[String(r.orderId)] = 1; if (r.id) have["#" + r.id] = 1; });
  var out = [];
  (txns || []).forEach(function (t) {
    if (!t || !t.id || (t.orderId && have[String(t.orderId)] && !have["#cfapi_" + t.id])) return;
    out.push({ id: "cfapi_" + t.id, time: t.at || t.date, orderId: t.orderId || "", amount: num(t.amount), phone: String(t.phone || ""), mode: t.mode || "", status: "SUCCESS", failure: "", refunded: "false", txnAmount: num(t.amount), captured: 1 });
  });
  // Refunds: txnAmount becomes what is left of the payment; the refund ids are kept in "failure" so each counts once.
  out = out.map(function (r) { var o = old[r.id]; if (o && /\(refund /.test(String(o.failure))) { r.refunded = o.refunded; r.failure = o.failure; r.txnAmount = o.txnAmount; } byId[r.id] = r; return r; });
  (refunds || []).forEach(function (f) {
    if (f.reversed || !f.id) return;
    var r = byId["cfapi_" + f.paymentId] || old["cfapi_" + f.paymentId];
    if (!r && f.orderId) { for (var k in byId) if (String(byId[k].orderId) === String(f.orderId)) r = byId[k]; if (!r) for (k in old) if (String(old[k].orderId) === String(f.orderId)) r = old[k]; }
    if (!r || hasTag(r.failure, "refund " + f.id)) return;
    var c = {}; for (var q in r) c[q] = r[q];
    c.txnAmount = Math.max(0, Math.round((cashfreeNet(r) - num(f.amount)) * 100) / 100);
    c.refunded = c.txnAmount > 0 ? "part" : "true"; c.failure = String(r.failure || "") + "(refund " + f.id + ")";
    if (byId[r.id]) out[out.indexOf(byId[r.id])] = c; else out.push(c);
    byId[r.id] = c;
  });
  return out;
}
// What was kept of a payment: txnAmount can be 0 after a full refund.
function cashfreeNet(r) { return /\(refund /.test(String(r.failure || "")) ? num(r.txnAmount) : num(r.txnAmount || r.amount); }
function cashfreeStats(rows) {
  var o = { total: 0, success: 0, failed: 0, refunded: 0, successAmt: 0, failAmt: 0, modes: {} };
  cashfreeUnique(rows).forEach(function (r) {
    o.total++;
    var st = String(r.status || "").toUpperCase();
    var amt = cashfreeNet(r);
    if (/REFUND/.test(st) || yesish(r.refunded)) { o.refunded++; }
    if (st === "SUCCESS" || yesish(r.captured)) { o.success++; o.successAmt += amt; }
    else { o.failed++; o.failAmt += amt; }
    var m = r.mode || "Other"; o.modes[m] = (o.modes[m] || 0) + 1;
  });
  return o;
}
function topUtms(optins, key, n) {
  var map = {};
  (optins || []).forEach(function (r) { var k = r[key] || "(none)"; map[k] = (map[k] || 0) + 1; });
  return Object.keys(map).map(function (k) { return { name: k, n: map[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, n || 6);
}
function bookingStages(rows) {
  var map = {};
  (rows || []).forEach(function (r) { var k = r.stage || r.status || "(none)"; map[k] = (map[k] || 0) + 1; });
  return Object.keys(map).map(function (k) { return { name: k, n: map[k] }; }).sort(function (a, b) { return b.n - a.n; });
}

var GHL_DEFAULT_LOCATION_ID = "jx2ii2eT5tFVIa9Hi8Lt";
var GHL_DEFAULT_PIPELINE_ID = "VSU3QJFyvf0qTEPZNZYw";
var HTS_META_ACCOUNT = "act_852524426835843";
var HTS_META_ACCOUNT_BLOCKED = "act_230070519735025";
var GHL_HTS_STAGES = {
  "0cfc7948-3e9e-4268-93c8-945a3b378463": "Opt-in form filled",
  "1a63e4fa-e8a5-4285-84c2-dc112ae2305e": "Appointment Scheduled",
  "0e9a1bfc-5ccd-499f-8753-c581eee1afb6": "Hot Lead",
  "4364eeb5-6c09-4ffd-a622-ac89f771e2a3": "DNP (Didn't Pick)",
  "092dc9c3-a75f-466b-a8d6-bd5ccd0087b3": "DNR/SWO (Didn't Ring/Switched Off)",
  "11539193-fd89-4f54-93a3-46294fc4690d": "Busy",
  "d078bfbf-2bf6-45ab-9190-1693e98a6f35": "No Show",
  "ee32422d-c2f2-4b97-a369-33277b8139f3": "Wrong Number",
  "6d145b67-1ce4-474d-b2a0-3038d602945e": "Setter Call Done",
  "d4b0d74c-f351-4099-9197-2d0bd80a88e5": "Qualified",
  "fbf98931-8f29-4ab9-8654-a6642362619b": "Disqualified",
  "421484a7-da8c-4fd9-a6ac-7810aae2b874": "Short-Term Nurture",
  "46d46146-b9a2-4aa2-ad0c-b4a471ca5e10": "Long Term Nurture",
  "cd3c1e4b-d393-40fb-895d-ef888b3252d5": "Closed - Won",
  "24844515-62ed-4f3e-8fdd-d640dad65129": "Closed  - Lost",
};

function stripHtml(s) { return String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(); }
function ghlNoteList(notes) {
  if (!notes) return [];
  var arr = Array.isArray(notes) ? notes : (notes.notes || []);
  return arr.filter(function (n) { return n && !n.deleted; }).map(function (n) {
    return { at: n.dateAdded || n.createdAt || "", text: stripHtml(n.bodyText || n.body || n.text || "") };
  }).filter(function (n) { return n.text; }).sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
}
function ghlNotesField(notes) {
  var list = ghlNoteList(notes);
  return { notes: list.map(function (n) { return n.text; }).join("\n\n"), last_note: list.length ? list[list.length - 1].text : "" };
}
function ghlStageName(opp, stagesById) {
  var id = (opp && (opp.pipelineStageId || opp.pipelineStageUId)) || "";
  if (stagesById && stagesById[id]) return stagesById[id];
  if (GHL_HTS_STAGES[id]) return GHL_HTS_STAGES[id];
  return (opp && (opp.stage || opp.pipelineStageName)) || "";
}
function ghlAssignedName(opp, usersById) {
  var id = opp && opp.assignedTo;
  if (!id) return "";
  if (usersById && usersById[id]) return usersById[id];
  return String(id);
}
function ghlContactBits(opp) {
  var c = (opp && opp.contact) || {};
  var rel = ((opp && opp.relations) || []).filter(function (r) { return r && r.objectKey === "contact"; })[0] || {};
  var tags = c.tags || rel.tags || [];
  return {
    name: c.name || rel.fullName || rel.contactName || (opp && opp.name) || "",
    phone: c.phone || rel.phone || "",
    email: c.email || rel.email || "",
    tags: Array.isArray(tags) ? tags.join(", ") : String(tags || ""),
  };
}
function ghlDay(v) { return sheetSerialToDate(v) || (isDate(v) ? String(v).slice(0, 10) : ""); }
function ghlIsClosingStage(stage, status) {
  return /closed\s*-+\s*(won|lost)|qualified|disqualified|nurture|setter call done|no show/i.test(stage || "") || /^(won|lost)$/i.test(status || "");
}
function mapGhlOpportunities(opps, stagesById, usersById, pipelineName) {
  var bookings = [], leads = [], sales = [];
  (opps || []).forEach(function (opp) {
    if (!opp || !opp.id) return;
    var stage = ghlStageName(opp, stagesById);
    var who = ghlAssignedName(opp, usersById);
    var ct = ghlContactBits(opp);
    var nt = ghlNotesField(opp.notes);
    var created = ghlDay(opp.createdAt);
    var updated = ghlDay(opp.updatedAt) || created;
    bookings.push({
      id: "ghlb_" + opp.id, opportunity: opp.name || ct.name, contact: ct.name, phone: ct.phone, email: ct.email,
      pipeline: pipelineName || "HTS | ₹199 Strategy Call Booking Funnel", stage: stage, leadValue: opp.monetaryValue || 0,
      source: opp.source || "", assigned: who, createdOn: created, updatedOn: updated, status: opp.status || "",
      notes: nt.notes, last_note: nt.last_note, tags: ct.tags,
    });
    var booked = /appointment|hot lead|dnp|dnr|busy|no show|wrong number|setter call|qualified|nurture|closed/i.test(stage);
    var contacted = !/^opt-in form filled$/i.test(stage);
    var fit = /disqualified|closed\s*-+\s*lost/i.test(stage) ? "Unfit" : /qualified|closed\s*-+\s*won/i.test(stage) ? "Fit" : "";
    leads.push({
      id: "ghll_" + opp.id, submittedAt: created, name: ct.name || opp.name, phone: ct.phone, email: ct.email,
      callBooked: booked ? "Yes" : "No", contacted: contacted ? "Yes" : "No", fit: fit, grade: "",
      remarks: nt.last_note, notes: nt.notes, last_note: nt.last_note, challenge: "", recording: "",
    });
    if (ghlIsClosingStage(stage, opp.status)) {
      var won = /closed\s*-+\s*won/i.test(stage) || opp.status === "won";
      var lost = /closed\s*-+\s*lost/i.test(stage) || opp.status === "lost";
      sales.push({
        id: "ghls_" + opp.id, date: updated || created, outcome: won ? "Closed" : lost ? "Lost" : stage,
        name: ct.name || opp.name, contact: ct.phone, email: ct.email, source: opp.source || "", closer: who || "Unassigned",
        grading: "", salesNotes: nt.last_note, loopingNotes: nt.notes, last_note: nt.last_note, looping: "",
        tShowed: /no show/i.test(stage) ? "No" : /setter call done|qualified|closed/i.test(stage) ? "Yes" : "",
        sBooked: /qualified|closed/i.test(stage) ? "Yes" : "",
        sShowed: /qualified|closed\s*-+\s*won|closed\s*-+\s*lost/i.test(stage) ? "Yes" : /no show/i.test(stage) ? "No" : "",
        closed: won ? "Yes" : "No", quality: "", recording: "", comment: nt.last_note,
      });
    }
  });
  return { hts_bookings: bookings, hts_leads: leads, hts_sales: sales };
}
function preferGhlRows(rows, prefix) {
  var all = rows || [];
  var ghl = all.filter(function (r) { return String(r.id || "").indexOf(prefix) === 0; });
  return ghl.length ? ghl : all;
}
function htsMetaAccountId(v) {
  var id = String(v || HTS_META_ACCOUNT).replace(/^act_/, "");
  if (id === "230070519735025") return "852524426835843";
  return id || "852524426835843";
}

// Sample HTS Sales Tracker for "Load sample data". Every number and name here is invented; never paste real figures into this repository.
function sampleSalesTracker() {
  var dailyRaw = [
    ["2026-12-01", 2370, 3, 6000, 4200, 70, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-02", 2740, 4, 7000, 4900, 80, 3, 3, 3, 2, 2, 0, 0, 0, 1, 100000, 40000, 0],
    ["2026-12-03", 3110, 5, 8000, 5600, 90, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-04", 3480, 2, 9000, 6300, 100, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-05", 2350, 3, 5000, 3500, 110, 3, 3, 3, 2, 2, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-06", 2720, 4, 6000, 4200, 60, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-07", 3090, 5, 7000, 4900, 70, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-08", 3460, 2, 8000, 5600, 80, 3, 3, 3, 2, 2, 0, 0, 0, 1, 100000, 40000, 0],
    ["2026-12-09", 2330, 3, 9000, 6300, 90, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    ["2026-12-10", 2700, 4, 5000, 3500, 100, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 10000],
    ["2026-12-11", 3070, 5, 6000, 4200, 110, 3, 3, 3, 2, 2, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-12", 3440, 2, 7000, 4900, 60, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-13", 2310, 3, 8000, 5600, 70, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-14", 2680, 4, 9000, 6300, 80, 3, 3, 3, 2, 2, 0, 0, 0, 1, 100000, 40000, 0],
    ["2026-12-15", 3050, 5, 5000, 3500, 90, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-16", 3420, 2, 6000, 4200, 100, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-17", 2290, 3, 7000, 4900, 110, 3, 3, 3, 2, 2, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-18", 2660, 4, 8000, 5600, 60, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    ["2026-12-19", 3030, 5, 9000, 6300, 70, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-20", 3400, 2, 5000, 3500, 80, 3, 3, 3, 2, 2, 0, 0, 0, 1, 100000, 40000, 10000],
    ["2026-12-21", 2270, 3, 6000, 4200, 90, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-22", 2640, 4, 7000, 4900, 100, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0],
    ["2026-12-23", 3010, 5, 8000, 5600, 110, 3, 3, 3, 2, 2, 0, 0, 0, 0, 0, 0, 0],
  ];
  var daily = dailyRaw.map(function (r, i) {
    var spend = r[1], leads = r[2], clicks = r[5];
    return {
      id: "htsd_" + r[0], date: r[0], adSpend: spend, leads: leads, cpl: leads ? spend / leads : "", impressions: r[3], reach: r[4], clicks: clicks,
      cpc: clicks ? spend / clicks : "", lpConv: clicks ? leads / clicks : "", autoCalls: r[6], costPerAuto: r[6] ? spend / r[6] : "",
      callsBooked: r[7], costPerCall: r[7] ? spend / r[7] : "", tsTaken: r[8], ssBooked: r[9], ssTaken: r[10], offered: r[10],
      triageNoShows: r[11], salesNoShows: r[12], cancelled: r[13], closes: r[14], cpa: r[14] ? spend / r[14] : "",
      revenue: r[15], newCash: r[16], recurring: r[17], clients: "",
    };
  });
  var closers = ["Suraj More", "Shivani", "Prananjay"];
  var sales = [];
  var closeDays = daily.filter(function (d) { return num(d.ssTaken) || num(d.closes); });
  var si = 0;
  closeDays.forEach(function (d) {
    var n = Math.max(num(d.ssTaken), num(d.closes), 1);
    for (var i = 0; i < n; i++) {
      var closed = i < num(d.closes);
      sales.push({
        id: "htss_" + (++si), date: d.date, outcome: closed ? "Closed" : "Follow up", name: "Prospect " + si, contact: "", email: "",
        source: "Strategy call", closer: closers[si % 3], grading: closed ? "A" : "B", salesNotes: closed ? "Offer accepted. Prospect asked for the VIP onboarding timeline and confirmed the first instalment." : "Needs a second conversation. Budget is there, spouse wants to join the next call.",
        loopingNotes: "", looping: "", tShowed: "Yes", sBooked: "Yes", sShowed: num(d.ssTaken) ? "Yes" : "No", closed: closed ? "Yes" : "No",
        quality: closed ? "High" : "Medium", recording: "", comment: "", last_note: closed ? "Offer accepted. Prospect asked for the VIP onboarding timeline and confirmed the first instalment." : "Needs a second conversation. Budget is there, spouse wants to join the next call.",
      });
    }
  });
  var leads = [], leadCount = daily.reduce(function (n, d) { return n + num(d.leads); }, 0);
  for (var li = 1; li <= leadCount; li++) {
    var day = daily[(li - 1) % daily.length].date;
    leads.push({
      id: "htsl_" + li, submittedAt: day + " 11:00", name: "Lead " + li, phone: "", email: "",
      callBooked: li % 2 ? "Yes" : "No", contacted: li % 5 ? "Yes" : "No", fit: li % 7 === 0 ? "Unfit" : "Fit",
      grade: li % 7 === 0 ? "C" : li % 3 === 0 ? "A" : "B", remarks: li <= 8 ? "Setter call done. Asked for evening slots and confirmed they run a coaching offer." : "",
      notes: li <= 8 ? "Setter call done. Asked for evening slots and confirmed they run a coaching offer." : "",
      last_note: li <= 8 ? "Setter call done. Asked for evening slots and confirmed they run a coaching offer." : "",
      challenge: "Wants a predictable client pipeline", recording: "",
    });
  }
  var bookings = [
    { id: "htsb_1", opportunity: "Strategy call", contact: "Prospect A", phone: "", email: "", pipeline: "HTS | Strategy Call", stage: "Opt-in form filled", leadValue: 0, source: "Form", assigned: "Anjali", createdOn: "2026-12-23", updatedOn: "2026-12-23", status: "open", notes: "", last_note: "", tags: "opt-in" },
    { id: "htsb_2", opportunity: "Strategy call", contact: "Prospect B", phone: "", email: "", pipeline: "HTS | Strategy Call", stage: "Appointment Scheduled", leadValue: 0, source: "Form", assigned: "Suraj More", createdOn: "2026-12-22", updatedOn: "2026-12-23", status: "open", notes: "Booked for Thursday 6 PM. Confirmed WhatsApp reminder.", last_note: "Booked for Thursday 6 PM. Confirmed WhatsApp reminder.", tags: "hts_appt_booked" },
    { id: "htsb_3", opportunity: "Strategy call", contact: "Prospect C", phone: "", email: "", pipeline: "HTS | Strategy Call", stage: "Setter Call Done", leadValue: 0, source: "Form", assigned: "Anjali", createdOn: "2026-12-20", updatedOn: "2026-12-21", status: "open", notes: "Setter call done. Qualified on budget, sending to closer.", last_note: "Setter call done. Qualified on budget, sending to closer.", tags: "" },
    { id: "htsb_4", opportunity: "VIP close", contact: "Prospect D", phone: "", email: "", pipeline: "HTS | Strategy Call", stage: "Closed - Won", leadValue: 100000, source: "Form", assigned: "Shivani", createdOn: "2026-12-18", updatedOn: "2026-12-19", status: "won", notes: "Closed VIP. First instalment collected, onboarding form sent.", last_note: "Closed VIP. First instalment collected, onboarding form sent.", tags: "" },
  ];
  var cashfree = [
    { id: "htsc_1", time: "2026-12-23 10:12", orderId: "CF-opt-1", amount: 97, phone: "", mode: "UPI", status: "SUCCESS", failure: "", refunded: "false", txnAmount: 97, captured: 1 },
    { id: "htsc_2", time: "2026-12-23 09:40", orderId: "CF-opt-2", amount: 97, phone: "", mode: "UPI", status: "SUCCESS", failure: "", refunded: "false", txnAmount: 97, captured: 1 },
    { id: "htsc_3", time: "2026-12-22 18:05", orderId: "CF-fee-1", amount: 40000, phone: "", mode: "UPI", status: "SUCCESS", failure: "", refunded: "false", txnAmount: 40000, captured: 1 },
    { id: "htsc_4", time: "2026-12-22 16:20", orderId: "CF-fee-2", amount: 5000, phone: "", mode: "CREDIT_CARD", status: "SUCCESS", failure: "", refunded: "false", txnAmount: 5000, captured: 1 },
    { id: "htsc_5", time: "2026-12-21 12:00", orderId: "CF-fail-1", amount: 97, phone: "", mode: "UPI", status: "FAILED", failure: "Insufficient funds", refunded: "false", txnAmount: 0, captured: 0 },
    { id: "htsc_6", time: "2026-12-20 14:10", orderId: "CF-ref-1", amount: 97, phone: "", mode: "UPI", status: "SUCCESS", failure: "", refunded: "true", txnAmount: 97, captured: 1 },
  ];
  var optins = [
    { id: "htso_1", name: "Opt-in 1", phone: "", email: "", utmSource: "ig", utmMedium: "paid_social", utmCampaign: "HTS | Sales | ₹199 Strategy Call | COLD | IN", utmContent: "HTS | Team Backed Growth | Video 04", utmTerm: "India | Broad | 25-55", paymentStatus: "", submittedAt: "2026-12-21" },
    { id: "htso_2", name: "Opt-in 2", phone: "", email: "", utmSource: "fb", utmMedium: "paid_social", utmCampaign: "HTS | Sales | ₹199 Strategy Call | COLD | IN", utmContent: "HTS | Done For You Team | Static", utmTerm: "India | Broad | 25-55", paymentStatus: "", submittedAt: "2026-12-21" },
    { id: "htso_3", name: "Opt-in 3", phone: "", email: "", utmSource: "ig", utmMedium: "paid_social", utmCampaign: "HTS | Sales | ₹199 Strategy Call | COLD | IN", utmContent: "HTS | Team Backed Growth | Video 04", utmTerm: "India | Broad | 25-55", paymentStatus: "paid", submittedAt: "2026-12-20" },
    { id: "htso_4", name: "Opt-in 4", phone: "", email: "", utmSource: "fb", utmMedium: "paid_social", utmCampaign: "HTS | Sales | ₹199 Strategy Call | COLD | IN", utmContent: "ad_V3", utmTerm: "India | Broad | 25-55", paymentStatus: "", submittedAt: "2026-12-20" },
    { id: "htso_5", name: "Opt-in 5", phone: "", email: "", utmSource: "ig", utmMedium: "paid_social", utmCampaign: "HTS | Sales | ₹199 Strategy Call | COLD | IN", utmContent: "HTS | Team Backed Growth | Video 04", utmTerm: "India | Broad | 25-55", paymentStatus: "paid", submittedAt: "2026-12-19" },
  ];
  return { hts_daily: daily, hts_sales: sales, hts_leads: leads, hts_bookings: bookings, hts_cashfree: cashfree, hts_optins: optins };
}

// ---------- Call Analyser: client access + practice telemetry ----------
var CALL_ANALYSER_URL = "https://call-analyser.apps.grok.bot";
var ANALYSER_BLOCKED = { cancelled: 1, canceled: 1, churned: 1, paused: 1, dropped: 1, inactive: 1 };
function usedAnalyserCodes(clients) {
  var used = {};
  (clients || []).forEach(function (c) { if (c && c.analyser_code) used[String(c.analyser_code).toUpperCase()] = 1; });
  return used;
}
function analyserRandomIndex(max) {
  max = Math.max(1, max | 0);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    var buf = new Uint32Array(1); crypto.getRandomValues(buf); return buf[0] % max;
  }
  if (typeof Utilities !== "undefined" && Utilities.getUuid) {
    return parseInt(String(Utilities.getUuid()).replace(/-/g, "").slice(0, 8), 16) % max;
  }
  return Math.floor(Math.random() * max);
}
function newAnalyserCode(used) {
  used = used || {};
  var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (var n = 0; n < 80; n++) {
    var s = "HTS-";
    for (var i = 0; i < 8; i++) s += chars.charAt(analyserRandomIndex(chars.length));
    if (!used[s]) { used[s] = 1; return s; }
  }
  var fallback = "HTS-" + String(Date.now()).slice(-8);
  used[fallback] = 1;
  return fallback;
}
function sheetSafe(v) {
  // Keep the original text. Formula injection is blocked by writing the log sheet as plain text.
  return String(v === undefined || v === null ? "" : v);
}
function analyserCodeStrong(code) {
  return /^HTS-[A-Z0-9]{8,}$/i.test(String(code || "").trim());
}
function analyserLogIdFor(client, p) {
  var key = String((p && (p.session_id || p.idempotency_key || p.event_id)) || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  if (client && client.id && key) return "cal_" + String(client.id).replace(/[^A-Za-z0-9_-]/g, "") + "_" + key;
  return newAnalyserLogId();
}
function analyserDenied() { return { allowed: false, reason: "Access denied" }; }
function clampAnalyserNumber(v, min, max) {
  if (v === "" || v === undefined || v === null) return "";
  var n = parseFloat(v);
  if (!isFinite(n)) return "";
  if (n < min) n = min;
  if (n > max) n = max;
  return Math.round(n * 100) / 100;
}
function newAnalyserLogId() {
  if (typeof Utilities !== "undefined" && Utilities.getUuid) return "cal_" + String(Utilities.getUuid()).replace(/-/g, "").slice(0, 16);
  return "cal_" + Date.now().toString(36) + analyserRandomIndex(1e9).toString(36);
}
function ensureClientAnalyser(c, used) {
  var o = {}; for (var k in c) o[k] = c[k];
  used = used || {};
  var changed = false;
  if (!analyserCodeStrong(o.analyser_code)) { o.analyser_code = newAnalyserCode(used); changed = true; }
  else used[String(o.analyser_code).toUpperCase()] = 1;
  if (!o.analyser_access) { o.analyser_access = "auto"; changed = true; }
  return { client: o, changed: changed };
}
function analyserAccessState(c, today, S) {
  if (!c) return { allowed: false, reason: "No matching client", status: "", badge: "Auto-Revoked" };
  if (c.plan === "Internal") return { allowed: false, reason: "Internal entry is not a client", status: "Internal", badge: "Auto-Revoked" };
  var raw = String(c.status || "active").trim() || "active";
  var key = raw.toLowerCase();
  var lc = lifecycle(c, today || "", S || DEFAULT_SETTINGS);
  if (String(c.analyser_access || "auto").toLowerCase() === "revoked") {
    return { allowed: false, reason: "Access manually revoked", status: raw, badge: "Auto-Revoked" };
  }
  if (ANALYSER_BLOCKED[key] || lc === "Churned" || lc === "Paused" || lc === "Term ended") {
    var shown = ANALYSER_BLOCKED[key] ? raw : lc;
    return { allowed: false, reason: "Client status is " + shown, status: shown, badge: "Auto-Revoked" };
  }
  return { allowed: true, reason: "", status: raw, badge: "Active" };
}
function findClientForAnalyser(db, q) {
  q = q || {};
  var clients = db.clients || [];
  var id = String(q.client_id || q.clientId || "").trim();
  var email = String(q.email || q.client_email || "").trim().toLowerCase();
  if (id) {
    var byId = clients.filter(function (c) { return String(c.id) === id; })[0];
    if (!byId) return null;
    if (email && String(byId.email || "").trim().toLowerCase() !== email) return null;
    return byId;
  }
  if (email) return clients.filter(function (c) { return String(c.email || "").trim().toLowerCase() === email; })[0] || null;
  return null;
}
function analyserCodesMatch(a, b) {
  var x = String(a || "").trim().toUpperCase(), y = String(b || "").trim().toUpperCase();
  return !!(x && y && x === y);
}
// Call Analyser login: unique client email + HTS code. Failed logins never reveal whether the email exists.
function checkClientAccess(db, q, today, S) {
  q = q || {};
  var code = String(q.code || q.analyser_code || "").trim();
  var client = findClientForAnalyser(db, q);
  if (!client || !code || !analyserCodesMatch(client.analyser_code, code)) return analyserDenied();
  var st = analyserAccessState(client, today, S);
  if (!st.allowed) return { allowed: false, reason: st.reason, status: st.status, client_id: client.id, client_name: client.name, email: client.email || "" };
  return { allowed: true, client_id: client.id, client_name: client.name, email: client.email || "", status: st.status };
}
function analyserActivityType(v) {
  var t = String(v || "mock_call").toLowerCase().replace(/[\s-]+/g, "_");
  if (t === "audit" || t === "callaudit" || t === "call_audit") return "call_audit";
  if (t === "mock" || t === "spar" || t === "mockcall" || t === "mock_call") return "mock_call";
  if (t === "feedback" || t === "feedbackapplied" || t === "feedback_applied") return "feedback_applied";
  return t;
}
function analyserLogFromPayload(p, client) {
  p = p || {};
  var callType = String(p.call_type || p.callType || "").toLowerCase();
  if (callType !== "setting" && callType !== "closing") callType = "";
  var spots = p.blind_spots !== undefined ? p.blind_spots : p.blindSpots;
  if (Array.isArray(spots)) spots = spots.join("; ");
  var activity = analyserActivityType(p.activity_type || p.activityType);
  if (activity !== "mock_call" && activity !== "call_audit" && activity !== "feedback_applied") activity = "mock_call";
  var created = String(p.created_at || p.createdAt || "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(created)) created = "";
  return {
    id: analyserLogIdFor(client, p),
    client_id: (client && client.id) || "",
    client_name: sheetSafe((client && client.name) || ""),
    client_email: sheetSafe((client && client.email) || ""),
    activity_type: activity,
    call_type: callType,
    duration_minutes: clampAnalyserNumber(p.duration_minutes !== undefined && p.duration_minutes !== "" ? p.duration_minutes : p.durationMinutes, 0, 600),
    score: clampAnalyserNumber(p.score !== undefined && p.score !== "" ? p.score : p.overallScore, 0, 100),
    feedback_applied: clampAnalyserNumber(p.feedback_applied !== undefined && p.feedback_applied !== "" ? p.feedback_applied : p.feedbackApplied, 0, 100),
    feedback_total: clampAnalyserNumber(p.feedback_total !== undefined && p.feedback_total !== "" ? p.feedback_total : p.feedbackTotal, 0, 100),
    prospect_type: sheetSafe(String(p.prospect_type || p.prospectType || p.prospectLabel || "").slice(0, 80)),
    blind_spots: sheetSafe(String(spots || "").slice(0, 500)),
    created_at: created,
  };
}
function analyserLogs(db, cid) {
  return (db.call_analyser_logs || []).filter(function (r) {
    if (!cid) return true;
    return String(r.client_id || r.clientId || "") === String(cid);
  }).sort(function (a, b) { return String(a.created_at || "").localeCompare(String(b.created_at || "")); });
}
function isAnalyserRep(r) {
  var t = analyserActivityType(r && r.activity_type);
  return t === "mock_call" || t === "call_audit";
}
function scoredAnalyserLogs(logs) {
  return (logs || []).filter(function (r) { return isAnalyserRep(r) && r.score !== "" && r.score !== null && r.score !== undefined && isFinite(parseFloat(r.score)); });
}
function clientPracticeStats(db, c, today, S) {
  var logs = analyserLogs(db, c && c.id);
  var reps = logs.filter(isAnalyserRep);
  var minutes = 0, applied = 0, total = 0;
  logs.forEach(function (r) { minutes += num(r.duration_minutes); applied += num(r.feedback_applied); total += num(r.feedback_total); });
  var scored = scoredAnalyserLogs(reps);
  var first = scored.length ? num(scored[0].score) : null;
  var latest = scored.length ? num(scored[scored.length - 1].score) : null;
  var access = analyserAccessState(c, today, S);
  return {
    hours: minutes / 60, minutes: minutes, reps: reps.length,
    mockCalls: reps.filter(function (r) { return analyserActivityType(r.activity_type) === "mock_call"; }).length,
    audits: reps.filter(function (r) { return analyserActivityType(r.activity_type) === "call_audit"; }).length,
    latestScore: latest, firstScore: first,
    improvement: scored.length >= 2 && latest !== null && first !== null ? latest - first : null,
    feedbackApplied: applied, feedbackTotal: total, feedbackPct: total ? applied / total : null,
    avgScore: scored.length ? scored.reduce(function (s, r) { return s + num(r.score); }, 0) / scored.length : null,
    access: access, logs: logs, scored: scored,
  };
}
function groupPracticeStats(db, today, S) {
  var clients = (db.clients || []).filter(function (c) { return c.plan !== "Internal"; });
  var rows = clients.map(function (c) { return Object.assign({ client: c }, clientPracticeStats(db, c, today, S)); });
  var hours = 0, reps = 0, applied = 0, total = 0, scoreSum = 0, scoreN = 0, deltas = [];
  rows.forEach(function (r) {
    hours += r.hours; reps += r.reps; applied += r.feedbackApplied; total += r.feedbackTotal;
    r.scored.forEach(function (x) { scoreSum += num(x.score); scoreN++; });
    if (r.improvement !== null) deltas.push(r.improvement);
  });
  var byDay = {};
  scoredAnalyserLogs(analyserLogs(db)).forEach(function (r) {
    var d = String(r.created_at || "").slice(0, 10);
    if (!d) return;
    if (!byDay[d]) byDay[d] = { sum: 0, n: 0 };
    byDay[d].sum += num(r.score); byDay[d].n++;
  });
  var trend = Object.keys(byDay).sort().map(function (d) { return { date: d, score: byDay[d].sum / byDay[d].n, n: byDay[d].n }; });
  rows.sort(function (a, b) { return b.hours - a.hours || b.reps - a.reps || String(a.client.name).localeCompare(String(b.client.name)); });
  return {
    hours: hours, reps: reps,
    avgScore: scoreN ? scoreSum / scoreN : null,
    avgImprovement: deltas.length ? deltas.reduce(function (s, x) { return s + x; }, 0) / deltas.length : null,
    feedbackPct: total ? applied / total : null,
    trend: trend, clients: rows,
    activeAccess: rows.filter(function (r) { return r.access.allowed; }).length,
    revokedAccess: rows.filter(function (r) { return !r.access.allowed; }).length,
  };
}
function sampleCallAnalyserLogs(clients, today) {
  var out = [], used = usedAnalyserCodes(clients);
  (clients || []).forEach(function (c, idx) {
    if (!c || c.plan === "Internal") return;
    var ensured = ensureClientAnalyser(c, used);
    c.analyser_code = ensured.client.analyser_code;
    c.analyser_access = ensured.client.analyser_access;
    var startScore = 52 + (idx % 5) * 3;
    var n = 6 + (idx % 4);
    for (var i = 0; i < n; i++) {
      var day = addDays(today, -(n - i) * 4 - (idx % 3));
      var mock = i % 3 !== 2;
      var score = Math.min(94, startScore + i * 4 + (idx % 3));
      var fbTotal = 4 + (i % 3);
      var fbApplied = Math.min(fbTotal, 1 + i);
      out.push({
        id: "cal_sample_" + c.id + "_" + i,
        client_id: c.id, client_name: c.name, client_email: c.email || "",
        activity_type: mock ? "mock_call" : "call_audit",
        call_type: i % 2 ? "closing" : "setting",
        duration_minutes: mock ? 18 + (i % 5) * 4 : 12 + (i % 4) * 3,
        score: score,
        feedback_applied: fbApplied, feedback_total: fbTotal,
        prospect_type: ["Type A", "Type B", "Type C", "Type 4"][i % 4],
        blind_spots: i < 2 ? "Talked past the buying question; weak next step" : i < 4 ? "Did not lock certainty before the offer" : "Close asked too early",
        created_at: day + "T1" + (i % 8) + ":20:00",
      });
      if (i === n - 1) {
        out.push({
          id: "cal_sample_fb_" + c.id,
          client_id: c.id, client_name: c.name, client_email: c.email || "",
          activity_type: "feedback_applied", call_type: "closing",
          duration_minutes: 8, score: "",
          feedback_applied: fbTotal, feedback_total: fbTotal,
          prospect_type: "", blind_spots: "Applied last debrief: asked for the decision before presenting price.",
          created_at: addDays(day, 1) + "T09:10:00",
        });
      }
    }
  });
  return out;
}

if (typeof module !== "undefined") module.exports = { SCHEMA: SCHEMA, isDealRow: isDealRow, dealType: dealType, dealNote: dealNote, DEAL_TYPES: DEAL_TYPES, effectivePerformance: effectivePerformance, DEFAULT_SETTINGS: DEFAULT_SETTINGS, DEFAULT_USERS: DEFAULT_USERS, HTS_FUNCTIONS: HTS_FUNCTIONS, computeReminders: computeReminders, budgetInfo: budgetInfo, lifecycle: lifecycle, weekStart: weekStart, shiftPeriod: shiftPeriod, termEnd: termEnd, settingsFrom: settingsFrom, formIntake: formIntake, mergeFormParts: mergeFormParts, classifyMeeting: classifyMeeting, dedupeMeta: dedupeMeta, suggestAccounts: suggestAccounts, teamMatcher: teamMatcher, whatsappCharges: whatsappCharges, cashfreeApply: cashfreeApply, cashfreeRefunds: cashfreeRefunds, cashfreeHtsRows: cashfreeHtsRows, refundToCheck: refundToCheck, clientNameMatch: clientNameMatch, cashfreeWaiting: cashfreeWaiting, cashfreeSuggestion: cashfreeSuggestion, sameCell: sameCell, rowChanges: rowChanges, planSave: planSave, clientMatcher: clientMatcher, paymentSlots: paymentSlots, withSlots: withSlots, paymentOutstanding: paymentOutstanding, paymentState: paymentState, paymentLadder: paymentLadder, launchInfo: launchInfo, bottleneckOf: bottleneckOf, commandItems: commandItems, DEPARTMENTS: DEPARTMENTS, DEFAULT_ACCESS: DEFAULT_ACCESS, DEPT_ROUTES: DEPT_ROUTES, DEPT_TABLES: DEPT_TABLES, accessMap: accessMap, deptOf: deptOf, deptLabel: deptLabel, canSeeRoute: canSeeRoute, homeRoute: homeRoute, canReadTable: canReadTable, canWriteTable: canWriteTable, dbForDept: dbForDept, withUs: withUs, delaySide: delaySide, teamUserFor: teamUserFor, ownerPlate: ownerPlate, reminderCopy: reminderCopy, waLink: waLink, waDigits: waDigits, ownerNames: ownerNames, BOTTLENECKS: BOTTLENECKS, mergeSettings: mergeSettings, ensureUsers: ensureUsers, nextUserId: nextUserId, findUser: findUser, userLabel: userLabel, usersFrom: usersFrom, pendingStage: pendingStage, hydrateAction: hydrateAction, assignAction: assignAction, completeAction: completeAction, reopenAction: reopenAction, actionAudit: actionAudit, teamMetrics: teamMetrics, funnelFromDaily: funnelFromDaily, dailyInPeriod: dailyInPeriod, closerBreakdown: closerBreakdown, leadStats: leadStats, cashfreeStats: cashfreeStats, topUtms: topUtms, bookingStages: bookingStages, sampleSalesTracker: sampleSalesTracker, sheetSerialToDate: sheetSerialToDate, namesMatch: namesMatch, dailyRowBlank: dailyRowBlank, mapGhlOpportunities: mapGhlOpportunities, ghlNotesField: ghlNotesField, preferGhlRows: preferGhlRows, htsMetaAccountId: htsMetaAccountId, GHL_DEFAULT_LOCATION_ID: GHL_DEFAULT_LOCATION_ID, GHL_DEFAULT_PIPELINE_ID: GHL_DEFAULT_PIPELINE_ID, HTS_META_ACCOUNT: HTS_META_ACCOUNT, CALL_ANALYSER_URL: CALL_ANALYSER_URL, leftProgram: leftProgram, usedAnalyserCodes: usedAnalyserCodes, newAnalyserCode: newAnalyserCode, ensureClientAnalyser: ensureClientAnalyser, analyserAccessState: analyserAccessState, checkClientAccess: checkClientAccess, analyserLogFromPayload: analyserLogFromPayload, analyserLogs: analyserLogs, clientPracticeStats: clientPracticeStats, groupPracticeStats: groupPracticeStats, sampleCallAnalyserLogs: sampleCallAnalyserLogs, sheetSafe: sheetSafe };
