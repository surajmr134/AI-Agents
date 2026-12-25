// Shared logic: used by the web page AND copied into the Google Apps Script backend by build.mjs.
// Plain JavaScript only (no DOM, no browser APIs), so it runs in both places.

var SCHEMA = {
  clients: ["id", "name", "business", "email", "phone", "aliases", "plan", "manager", "startDate", "firstLeadDate", "endDate", "contractValue", "adAccountId", "metaFundsLeft", "metaFundsAt", "status", "notes", "createdAt", "formResponseId", "whatsappSince", "whatsappUntil"],
  milestones: ["id", "clientId", "order", "stage", "owner", "assignee", "dueDate", "doneDate", "doneAt", "delayBy", "delayReason", "notes"],
  calls: ["id", "clientId", "date", "status", "attendees", "discussed", "notes"],
  actions: ["id", "clientId", "callId", "text", "owner", "dueDate", "done"],
  payments: ["id", "clientId", "kind", "description", "amount", "dueDate", "paidAmount", "paidDate", "method", "notes", "slots"],
  performance: ["id", "clientId", "weekStart", "adSpend", "leads", "sales", "revenue", "cash", "source", "notes"],
  meta: ["id", "clientId", "date", "spend", "impressions", "reach", "clicks", "leads", "purchases", "purchaseValue"],
  budgets: ["id", "clientId", "date", "amount", "note"],
  sessions: ["id", "type", "date", "title", "source", "meetingId", "participants", "unmatched", "people"],
  attendance: ["id", "sessionId", "clientId", "date", "type", "minutes", "joinedAs"],
  reminders: ["id", "sentAt", "type", "clientId", "refId", "to", "subject", "status"],
  settings: ["id", "json"],
};

var DEFAULT_SETTINGS = {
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
    { name: "Jovita", email: "", phone: "" },
    { name: "Shivani", email: "", phone: "" },
    { name: "Prananjay", email: "", phone: "" },
    { name: "Anjali", email: "", phone: "" },
  ],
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
function weekStart(s) { var n = d2n(s); var dow = (new Date(n * 864e5).getUTCDay() + 6) % 7; return n2d(n - dow); }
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

function periodKey(s, g) { return g === "week" ? weekStart(s) : g === "month" ? String(s).slice(0, 7) : String(s).slice(0, 4); }
function shiftPeriod(k, g, by) {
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
  if (!saved) return s;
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
  if (s.launchDays === undefined || s.launchDays === "") s.launchDays = DEFAULT_SETTINGS.launchDays;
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
function byClient(db, table, cid) { return (db[table] || []).filter(function (r) { return r.clientId === cid; }); }
function lifecycle(c, today, S) {
  if (c.plan === "Internal") return "Our business"; // HT Syndicate's own entry (our ad account), never a live client
  if (c.status === "churned") return "Churned";
  if (c.status === "paused") return "Paused";
  if (c.startDate && daysBetween(today, c.startDate) > 0) return "Starting soon";
  if (c.endDate) {
    var left = daysBetween(today, c.endDate);
    if (left < 0) return "Term ended";
    if (left <= num(S.renewalDays)) return "Renewal due";
  }
  if (c.startDate && daysBetween(c.startDate, today) < num(S.newClientDays)) return "New";
  return "Active";
}
// Weekly rows loaded from a Meta pack (id "mcpw_...", dated the Monday) give way to live daily rows for the same client and week.
function dedupeMeta(rows) {
  var daily = {};
  rows.forEach(function (r) { if (String(r.id).indexOf("mcpw_") !== 0) daily[r.clientId + "|" + weekStart(normDate(r.date))] = true; });
  return rows.filter(function (r) { return String(r.id).indexOf("mcpw_") !== 0 || !daily[r.clientId + "|" + normDate(r.date)]; });
}
function isLive(c, today, S) { var l = lifecycle(c, today, S); return l !== "Churned" && l !== "Term ended" && l !== "Our business"; }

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
  if (c.status === "churned" || c.status === "paused") return false;
  if (c.startDate && normDate(c.startDate) > date) return false;
  if (c.endDate && normDate(c.endDate) < date) return false;
  return true;
}
function attendanceStats(db, c, type, from, to) {
  var ses = (db.sessions || []).filter(function (s) { var d = normDate(s.date); return s.type === type && (!from || d >= from) && (!to || d <= to) && expectedAt(c, d); });
  var ids = {}; ses.forEach(function (s) { ids[s.id] = 1; });
  var came = {}; (db.attendance || []).forEach(function (a) { if (a.clientId === c.id && ids[a.sessionId]) came[a.sessionId] = 1; });
  var attended = Object.keys(came).length;
  var lastSeen = null; ses.forEach(function (s) { if (came[s.id] && (!lastSeen || normDate(s.date) > lastSeen)) lastSeen = normDate(s.date); });
  return { expected: ses.length, attended: attended, missed: ses.length - attended, pct: ses.length ? attended / ses.length : null, lastSeen: lastSeen, sessions: ses, came: came };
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
    var until = normDate(c.whatsappUntil) || (c.status === "churned" || c.status === "paused" ? today : "");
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
// Each is matched to a client by email, then phone (last 10 digits), then name, and applied to that client's oldest
// unpaid charge(s); anything left over becomes its own paid row. Unmatched ones become a row with no client, so the
// team can pick the client on the Payments page. Returns the payment rows to save.
function phone10(v) { var d = String(v || "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : ""; }
function cashfreeApply(db, txns, S) {
  var byName = clientMatcher(db), byEmail = {}, byPhone = {};
  (db.clients || []).forEach(function (c) { if (c.email) byEmail[String(c.email).trim().toLowerCase()] = c.id; var p = phone10(c.phone); if (p) byPhone[p] = c.id; });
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
        p.notes = (p.notes ? p.notes + "; " : "") + label(t) + (use < num(t.amount) ? ", ₹" + use + " applied here" : "");
        touched[p.id] = p;
      });
    return left;
  };
  (txns || []).forEach(function (t) {
    var tag = "payment " + t.id;
    if (pays.some(function (p) { var n = String(p.notes || ""), i = n.indexOf(tag); return p.id === "p_cf_" + t.id || (i >= 0 && /[,)]/.test(n.charAt(i + tag.length))); })) return; // already applied
    var cid = t.clientId || byEmail[String(t.email || "").trim().toLowerCase()] || byPhone[phone10(t.phone)] || byName(t.name, "");
    if (!cid && num(t.amount) < min) return; // small Cashfree payments (workshop / lead purchases, tests) aren't client fees
    if (cid && !t.clientId && num(t.amount) < clientMin) return; // a client's ₹47 / ₹97 purchase isn't a fee payment
    if (!cid) {
      unmatched++;
      var row = { id: "p_cf_" + t.id, clientId: "", kind: "other", description: "Cashfree payment from " + (t.name || "?") + " · " + [t.email, t.phone].filter(Boolean).join(" · "), amount: num(t.amount), dueDate: t.date, paidAmount: num(t.amount), paidDate: t.date, method: "Cashfree", notes: label(t) + ". Not matched to a client: pick the client here." };
      pays.push(row); touched[row.id] = row; return;
    }
    matched++;
    var left = applyTo(cid, t);
    if (left > 0) {
      var extra = { id: "p_cf_" + t.id, clientId: cid, kind: "other", description: "Cashfree payment", amount: left, dueDate: t.date, paidAmount: left, paidDate: t.date, method: "Cashfree", notes: label(t) + (left < num(t.amount) ? ", ₹" + left + " not owed on any charge" : ", nothing was owed when it came in") };
      pays.push(extra); touched[extra.id] = extra;
    }
  });
  // Payments that came in before the client existed (paid first, filled the onboarding form later): once the form adds
  // the client, match the waiting row by the email or phone Cashfree gave and put it on their fee.
  pays.filter(function (p) { return /^p_cf_/.test(String(p.id)) && !p.clientId && p.kind === "other" && !touched[p.id]; }).forEach(function (p) {
    var bits = String(p.description || "").split(" · ").slice(1), email = "", ph = "";
    bits.forEach(function (b) { if (b.indexOf("@") > 0) email = b.trim().toLowerCase(); else if (phone10(b)) ph = phone10(b); });
    var cid = (email && byEmail[email]) || (ph && byPhone[ph]);
    if (!cid) return;
    var t = { id: String(p.id).slice(5), amount: num(p.amount), date: normDate(p.paidDate) || normDate(p.dueDate), mode: "" };
    var left = applyTo(cid, t);
    if (left >= num(p.amount)) return; // nothing owed yet: leave it waiting
    matched++;
    p.notes = "Counted in " + nameOf(cid) + "'s fee line (matched after the client was added); " + (p.notes || "");
    if (left > 0) { p.clientId = cid; p.amount = left; p.paidAmount = left; p.description = "Cashfree payment"; } else p.kind = "ignored";
    touched[p.id] = p;
  });
  for (var k in touched) out.push(touched[k]);
  return { payments: out, matched: matched, unmatched: unmatched };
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
function effectivePerformance(db, cid) {
  var rows = cid ? byClient(db, "performance", cid) : (db.performance || []);
  var metaWeek = {};
  (db.meta || []).forEach(function (r) {
    if (cid && r.clientId !== cid) return;
    var k = r.clientId + "|" + weekStart(normDate(r.date));
    metaWeek[k] = (metaWeek[k] || 0) + num(r.spend);
  });
  return rows.map(function (r) {
    var o = {}; for (var k in r) o[k] = r[k];
    o.date = normDate(r.weekStart);
    if (blank(r.adSpend)) o.adSpend = metaWeek[r.clientId + "|" + o.date] || 0;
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
function formIntake(db, responses, S, skip, makeId) {
  var out = { clients: [], milestones: [], payments: [], ids: [] };
  // New clients from the form start on the default plan (the first plan named VIP, else the first plan) with a fee at its price.
  var defPlan = ((S && S.plans) || []).filter(function (p) { return /vip/i.test(p.name); })[0] || ((S && S.plans) || [])[0] || { name: "", price: 0 };
  var byEmail = {}, byName = {}, byForm = {};
  (db.clients || []).forEach(function (c) { if (c.email) byEmail[String(c.email).toLowerCase()] = c; byName[normName(c.name)] = c; if (c.formResponseId) byForm[c.formResponseId] = c; });
  (responses || []).forEach(function (r) {
    if (!r || !r.id || byForm[r.id] || (skip && skip[r.id])) return;
    var name = formAnswer(r, /full name|your name|^name$/i);
    var email = (formAnswer(r, /e-?mail/i) || r.email || "").toLowerCase();
    if (!name && !email) return;
    // localAt ("yyyy-MM-dd HH:mm" in the agency's time zone) is filled in by the caller; submittedAt is UTC.
    var at = String(r.localAt || r.submittedAt || ""), date = normDate(at.slice(0, 10)) || "", stamp = at ? at.slice(0, 16).replace("T", " ") : "";
    var c = (email && byEmail[email]) || (name && byName[normName(name)]);
    var isNew = !c;
    if (isNew) {
      c = { id: makeId("c", r.id), name: name || email, business: formAnswer(r, /brand|business name/i), email: email, phone: formAnswer(r, /whatsapp|phone|mobile/i), aliases: "", plan: defPlan.name, manager: "", startDate: date, firstLeadDate: "", endDate: "", contractValue: num(defPlan.price) || "", adAccountId: "", status: "active", notes: "Added automatically from the onboarding form.", createdAt: date, formResponseId: r.id };
      out.clients.push(c); byEmail[email] = c; byName[normName(c.name)] = c;
      if (num(defPlan.price) > 0) out.payments.push({ id: makeId("p", r.id), clientId: c.id, kind: "new", description: defPlan.name + " fee", amount: num(defPlan.price), dueDate: "", paidAmount: "", paidDate: "", method: "", notes: "Added automatically from the onboarding form (" + date + "); set the due date for the remaining amount", slots: "" });
    } else if (!c.formResponseId) {
      var u = {}; for (var k in c) u[k] = c[k];
      u.formResponseId = r.id; if (!u.email) u.email = email; if (!u.phone) u.phone = formAnswer(r, /whatsapp|phone|mobile/i);
      out.clients.push(u);
    }
    var ms = isNew ? buildMilestonesFor(c, S, function (p, i) { return makeId(p, r.id + "_" + i); }) : byClient(db, "milestones", c.id);
    var step = ms.filter(function (m) { return /onboarding|form/i.test(m.stage) && !m.doneDate; })[0];
    if (isNew) out.milestones = out.milestones.concat(ms.map(function (m) { return m === step ? tickedMilestone(m, date, stamp) : m; }));
    else if (step) out.milestones.push(tickedMilestone(step, date, stamp));
    out.ids.push(r.id);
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
    if (c.status === "churned" || c.status === "paused") return;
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
  if (!p || paymentOutstanding(p) <= 0 || !p.dueDate) return null;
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
// Everything that needs a person today. Each item is ready for the Needs action page.
function commandItems(db, today, S) {
  var items = [];
  (db.clients || []).forEach(function (c) {
    if (c.status === "churned" || c.plan === "Internal") return;
    var li = launchInfo(db, c, today, S);
    var st = stuckInfo(db, c, today, S);
    if (c.status !== "paused" && li.stalled) {
      var owner = stallOwner(c, li);
      var clientStep = li.current && li.current.owner === "client";
      items.push({
        id: "stall:" + c.id, kind: "stalled", sev: 3, clientId: c.id, owner: owner,
        title: c.name + " stalled past Day " + li.limit, detail: "Day " + li.days + " · stuck at " + (li.current ? li.current.stage : "unknown") + " · " + li.bottleneck.label,
        stage: li.current ? li.current.stage : "", bottleneck: li.bottleneck.key, days: li.days,
        phone: clientStep ? (c.phone || "") : teamPhone(S, owner),
        copyKind: clientStep ? "stalled_client" : "stalled_team",
        ctx: { client: c.name, days: li.days, stage: li.current ? li.current.stage : "", bottleneck: li.bottleneck.label, owner: owner },
        milestoneId: li.current ? li.current.id : "",
      });
    } else if (c.status !== "paused" && st) {
      var own = st.milestone.owner === "client" ? (c.manager || "Suraj") : (st.milestone.assignee || c.manager || "Suraj");
      items.push({
        id: "stuck:" + st.milestone.id, kind: "stuck", sev: 3, clientId: c.id, owner: own,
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
        id: "pay:" + p.id, kind: "payment", sev: lad.crossed5 ? 3 : lad.crossed0 ? 2 : 1, clientId: c.id, owner: payOwner,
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
    if (!c || c.status === "churned" || c.status === "paused") return;
    var own = a.owner || c.manager || "Suraj";
    items.push({
      id: "act:" + a.id, kind: "action", sev: 2, clientId: c.id, owner: own,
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
    return c && c.status !== "churned" && c.status !== "paused";
  });
  var overdueActs = openActs.filter(function (a) { return a.dueDate && normDate(a.dueDate) < today; });
  return { name: name || "All", items: items, stalled: stalled, openActs: openActs, overdueActs: overdueActs, overdue: items.filter(function (it) { return it.sev >= 2; }).length };
}

if (typeof module !== "undefined") module.exports = { SCHEMA: SCHEMA, DEFAULT_SETTINGS: DEFAULT_SETTINGS, computeReminders: computeReminders, budgetInfo: budgetInfo, lifecycle: lifecycle, weekStart: weekStart, shiftPeriod: shiftPeriod, termEnd: termEnd, settingsFrom: settingsFrom, formIntake: formIntake, classifyMeeting: classifyMeeting, dedupeMeta: dedupeMeta, teamMatcher: teamMatcher, whatsappCharges: whatsappCharges, cashfreeApply: cashfreeApply, clientMatcher: clientMatcher, paymentSlots: paymentSlots, withSlots: withSlots, paymentOutstanding: paymentOutstanding, paymentState: paymentState, paymentLadder: paymentLadder, launchInfo: launchInfo, bottleneckOf: bottleneckOf, commandItems: commandItems, ownerPlate: ownerPlate, reminderCopy: reminderCopy, waLink: waLink, waDigits: waDigits, ownerNames: ownerNames, BOTTLENECKS: BOTTLENECKS, mergeSettings: mergeSettings };
