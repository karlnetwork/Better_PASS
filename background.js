/* Better PASS — arrière-plan : synchronisation de l'agenda, changements, rappels, badge, e-mails. */
"use strict";
const B = globalThis.BP;
const PASS = "https://pass.imt-atlantique.fr";
const OPTS = { bgSync: true, notifyChanges: true, notifyReminders: true, reminderMin: 10, badge: true, emailHook: "", emailSecret: "", emailChanges: true, emailWeekly: true };

const opts = () => browser.storage.local.get(OPTS);

/* ------------------------------------------------------------------ *
 * Synchronisation : on relit la semaine courante + la suivante        *
 * ------------------------------------------------------------------ */
async function fetchWeek(fields, date) {
  const body = new URLSearchParams();
  for (const [n, v] of fields) if (n !== "NumDat" && n !== "TypVis") body.append(n, v);
  body.set("NumDat", date);
  body.set("TypVis", "Vis-Sem.xsl");
  body.set("ValGra", B.GRAN);
  const html = await passFetch(`${PASS}/Eplug/Agenda/Agenda.asp`, { method: "POST", body: body.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
  if (/Session variable does not exist/i.test(html)) throw new Error("session");
  const page = B.readPage(new DOMParser().parseFromString(html, "text/html"));
  if (!page || page.mode !== "week") throw new Error("parse");
  return page.data.days;
}

/* Le cookie de session PASS n'est envoyé que pour les requêtes faites « depuis » PASS :
   on délègue donc la requête à un onglet PASS ouvert. Sans onglet ouvert, pas de session de toute façon. */
async function passFetch(url, init) {
  const tabs = await browser.tabs.query({ url: "*://pass.imt-atlantique.fr/*" });
  if (!tabs.length) throw new Error("no-tab");
  let last;
  for (const t of tabs) {
    try {
      const r = await browser.tabs.sendMessage(t.id, { type: "bp-fetch", url, init }, { frameId: 0 });
      if (r && r.ok) return r.html;
      last = r && r.error;
    } catch (e) { last = String(e); }
  }
  throw new Error(last || "no-tab");
}

/* Sans onglet PASS ouvert, on en ouvre un discret (inactif) le temps de la synchro, puis on le ferme.
   La connexion SSO express le reconnecte si la session a expiré. Au plus toutes les 30 min, de 7 h à 21 h,
   sauf demande explicite (bouton « Synchroniser »). */
async function borrowPassTab(force) {
  if ((await browser.tabs.query({ url: "*://pass.imt-atlantique.fr/*" })).length) return null;
  const { bgSync } = await opts();
  const { bgSyncAt = 0 } = await browser.storage.local.get("bgSyncAt");
  const h = new Date().getHours();
  if (!force && (!bgSync || h < 7 || h >= 21 || Date.now() - bgSyncAt < 30 * 60000)) throw new Error("no-tab");
  await browser.storage.local.set({ bgSyncAt: Date.now() });
  const tab = await browser.tabs.create({ url: PASS + "/", active: false });
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    await new Promise((r) => setTimeout(r, 1500));
    const t = await browser.tabs.get(tab.id).catch(() => null);
    if (!t) throw new Error("no-tab");
    if (t.status !== "complete" || !/^https?:\/\/pass\.imt-atlantique\.fr\//.test(t.url || "")) continue;
    const ok = await browser.tabs.sendMessage(tab.id, { type: "bp-ping" }, { frameId: 0 }).catch(() => false);
    if (ok) return tab.id;
  }
  browser.tabs.remove(tab.id).catch(() => {});
  throw new Error("no-tab");
}

/* Les examens à venir : on balaie la vue « mois » (mois courant + suivant) */
async function scanExams(fields) {
  const today = new Date();
  const dates = [B.ymd(today), B.ymd(new Date(today.getFullYear(), today.getMonth() + 1, 1))];
  const found = [];
  for (const date of dates) {
    const body = new URLSearchParams();
    for (const [n, v] of fields) if (n !== "NumDat" && n !== "TypVis") body.append(n, v);
    body.set("NumDat", date); body.set("TypVis", "Vis-Moi.xsl");
    const html = await passFetch(`${PASS}/Eplug/Agenda/Agenda.asp`, { method: "POST", body: body.toString(), headers: { "Content-Type": "application/x-www-form-urlencoded" } });
    const page = B.readPage(new DOMParser().parseFromString(html, "text/html"));
    if (!page || page.mode !== "month") continue;
    for (const c of page.data.cells) for (const e of c.events) if (e.exam) found.push({ date: c.date, title: e.title, kind: e.kind, rooms: e.rooms, color: e.color, exam: true });
  }
  const seen = new Set();
  const exams = found.filter((e) => { const k = e.date + e.title; if (seen.has(k)) return false; seen.add(k); return e.date >= B.ymd(today); }).sort((a, b) => a.date.localeCompare(b.date));
  await browser.storage.local.set({ exams, examsAt: Date.now() });
  return exams;
}

const slim = (e) => ({ id: e.id, date: e.date, title: e.title, sub: e.sub, kind: e.kind, exam: e.exam, rooms: e.rooms, people: e.people, notes: e.notes, start: e.start, end: e.end, color: e.color });

async function sync({ silent = false, force = false } = {}) {
  const { agendaForm } = await browser.storage.local.get("agendaForm");
  if (!agendaForm) return { ok: false, reason: "never-opened" };
  let borrowed = null;
  try {
    borrowed = await borrowPassTab(force);
  } catch (e) {
    await browser.storage.local.set({ syncState: { ok: false, reason: e.message, at: Date.now() } });
    await scheduleReminders();
    await updateBadge();
    return { ok: false, reason: e.message };
  }
  try { return await syncWith(agendaForm, silent); }
  finally { if (borrowed != null) browser.tabs.remove(borrowed).catch(() => {}); }
}

async function syncWith(agendaForm, silent) {
  const { agenda = {} } = await browser.storage.local.get("agenda");
  const today = new Date();
  const next = new Date(today); next.setDate(today.getDate() + 7);
  let days;
  try {
    days = [...(await fetchWeek(agendaForm, B.ymd(today))), ...(await fetchWeek(agendaForm, B.ymd(next)))];
  } catch (e) {
    await browser.storage.local.set({ syncState: { ok: false, reason: e.message, at: Date.now() } });
    await scheduleReminders(); // sans synchro, les rappels du jour partent quand même sur l'agenda déjà connu
    await updateBadge();
    return { ok: false, reason: e.message };
  }
  const old = agenda.byDate || {};
  // Garde-fou : deux semaines entièrement vides alors qu'on y connaissait des cours, c'est une page
  // mal servie par PASS, pas une annulation générale. On garde l'agenda connu et on n'alerte personne.
  const knew = days.reduce((a, d) => a + (old[d.date] || []).length, 0);
  if (knew >= 4 && days.every((d) => !d.events.length)) {
    await browser.storage.local.set({ syncState: { ok: false, reason: "empty", at: Date.now() } });
    return { ok: false, reason: "empty" };
  }
  const byDate = { ...old };
  const changes = [];
  const todayKey = B.ymd(today);
  for (const d of days) {
    const evs = d.events.map(slim);
    if (old[d.date] && d.date >= todayKey) changes.push(...diffDay(d.date, old[d.date], evs));
    byDate[d.date] = evs;
  }
  for (const k of Object.keys(byDate)) if (Math.abs(B.parseYmd(k) - B.parseYmd(todayKey)) > 42 * 864e5) delete byDate[k];
  await browser.storage.local.set({ agenda: { byDate, updated: Date.now() }, syncState: { ok: true, at: Date.now() } });
  if (changes.length && !silent) await announceChanges(changes);
  await scheduleReminders();
  await updateBadge();
  const { examsAt = 0 } = await browser.storage.local.get("examsAt");
  if (Date.now() - examsAt > 6 * 3600e3) await scanExams(agendaForm).catch(() => {});
  return { ok: true, changes: changes.length };
}

function diffDay(date, before, after) {
  const key = (e) => `${e.title}|${e.start}`;
  const out = [];
  const A = new Map(before.map((e) => [key(e), e])), Bm = new Map(after.map((e) => [key(e), e]));
  for (const [k, e] of Bm) {
    const o = A.get(k);
    if (!o) {
      const moved = before.find((x) => x.id && x.id === e.id);
      out.push(moved ? { type: "moved", date, e, from: moved } : { type: "added", date, e });
    } else if (o.rooms.join() !== e.rooms.join()) out.push({ type: "room", date, e, from: o });
  }
  for (const [k, e] of A) if (!Bm.has(k) && !after.some((x) => x.id && x.id === e.id)) out.push({ type: "removed", date, e });
  return out;
}

function describe(c) {
  const d = B.parseYmd(c.date);
  const day = `${B.DAYS[d.getDay()]} ${d.getDate()} ${B.MONTHS_S[d.getMonth()]}`;
  const room = (e) => (e.rooms.length ? B.shortRoom(e.rooms[0]) : "—");
  switch (c.type) {
    case "added": return `Nouveau · ${day} ${B.hm(c.e.start)} · ${c.e.title}`;
    case "removed": return `Annulé · ${day} ${B.hm(c.e.start)} · ${c.e.title}`;
    case "moved": return `Déplacé · ${c.e.title} → ${day} ${B.hm(c.e.start)}`;
    case "room": return `Salle · ${day} ${B.hm(c.e.start)} · ${c.e.title} : ${room(c.from)} → ${room(c.e)}`;
  }
}

async function announceChanges(changes) {
  const o = await opts();
  if (o.notifyChanges) {
    browser.notifications.create("bp-changes", {
      type: "basic", iconUrl: "icons/icon-128.png",
      title: changes.length === 1 ? "Ton agenda a changé" : `${changes.length} changements dans ton agenda`,
      message: changes.slice(0, 4).map(describe).join("\n") + (changes.length > 4 ? `\n+ ${changes.length - 4} autres` : ""),
    });
  }
  const { feed = [] } = await browser.storage.local.get("feed");
  await browser.storage.local.set({ feed: [...changes.map((c) => ({ ...c, at: Date.now() })), ...feed].slice(0, 40) });
  if (o.emailHook && o.emailChanges) await sendEmail(`Better PASS · ${changes.length} changement${changes.length > 1 ? "s" : ""} dans ton agenda`, BPMail.changes(changes));
}

/* ------------------------------------------------------------------ *
 * Rappels avant les cours + badge                                     *
 * ------------------------------------------------------------------ */
async function todayEvents() {
  const { agenda = {} } = await browser.storage.local.get("agenda");
  return ((agenda.byDate || {})[B.ymd(new Date())] || []).slice().sort((a, b) => a.start - b.start);
}

async function scheduleReminders() {
  const o = await opts();
  await browser.storage.local.set({ remDay: B.ymd(new Date()) });
  for (const a of await browser.alarms.getAll()) if (a.name.startsWith("rem|")) browser.alarms.clear(a.name);
  if (!o.notifyReminders) return;
  const base = new Date(); base.setHours(0, 0, 0, 0);
  for (const e of await todayEvents()) {
    const when = base.getTime() + (e.start - o.reminderMin) * 60000;
    if (when > Date.now()) browser.alarms.create(`rem|${e.id}|${e.start}`, { when });
  }
}

async function remind(name) {
  const [, id, start] = name.split("|");
  const e = (await todayEvents()).find((x) => x.id === id && String(x.start) === start);
  if (!e) return;
  const room = e.rooms.length ? B.shortRoom(e.rooms[0]) : "";
  const onPlan = /^(BR-)?[A-Z]\d{2}-\d{3}/.test(e.rooms[0] || "");
  browser.notifications.create(`bp-rem|${id}|${onPlan ? room : ""}`, {
    type: "basic", iconUrl: "icons/icon-128.png",
    title: `Dans ${(await opts()).reminderMin} min · ${e.title}`,
    message: [`${B.hm(e.start)} – ${B.hm(e.end)}`, room && `Salle ${room}`, e.kind].filter(Boolean).join(" · ") + (onPlan ? "\nClique pour voir le trajet sur le plan." : ""),
  });
}

async function updateBadge() {
  const o = await opts();
  const evs = await todayEvents();
  const min = B.nowMin();
  const live = evs.find((e) => e.start <= min && min < e.end);
  const next = evs.find((e) => e.start > min);
  let text = "";
  if (o.badge) {
    if (live) text = "●";
    else if (next && next.start - min <= 90) text = `${next.start - min}′`;
  }
  browser.action.setBadgeText({ text });
  browser.action.setBadgeBackgroundColor({ color: live ? "#2f9a72" : "#0d84b0" });
  browser.action.setBadgeTextColor?.({ color: "#ffffff" });
  browser.action.setTitle({ title: live ? `En cours · ${live.title}` : next ? `Prochain · ${next.title} à ${B.hm(next.start)}` : "Better PASS" });
}

/* ------------------------------------------------------------------ *
 * E-mail via le relais Google Apps Script de l'étudiant               *
 * ------------------------------------------------------------------ */
async function sendEmail(subject, html) {
  const o = await opts();
  if (!o.emailHook) return { ok: false, code: "no-hook" };
  let r, text = "";
  try {
    // Apps Script exécute doPost puis redirige vers script.googleusercontent.com : on suit et on lit la réponse
    r = await fetch(o.emailHook, { method: "POST", redirect: "follow", credentials: "omit", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ secret: o.emailSecret, subject, html }) });
    text = (await r.text()).trim();
  } catch (e) { return { ok: false, code: "network", detail: String(e) }; }
  if (/^ok$/i.test(text)) return { ok: true };
  if (/refus/i.test(text)) return { ok: false, code: "secret", detail: text };
  if (/accounts\.google\.com|ServiceLogin|Se connecter|Sign in/i.test(text) || r.url.includes("accounts.google.com")) return { ok: false, code: "access" };
  if (/doPost/i.test(text) && /not found|introuvable|introuvée/i.test(text)) return { ok: false, code: "nofunction" };
  if (/autoris|authoriz|permission/i.test(text)) return { ok: false, code: "auth", detail: text.slice(0, 200) };
  if (/^erreur/i.test(text)) return { ok: false, code: "script", detail: text.slice(0, 200) };
  return { ok: false, code: "unknown", detail: `${r.status} ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160)}` };
}

async function weeklyRecap(force = false) {
  const o = await opts();
  if (!o.emailHook || (!o.emailWeekly && !force)) return { ok: false };
  const now = new Date();
  const monday = new Date(now); monday.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7)); // lundi prochain
  if (force && now.getDay() >= 1 && now.getDay() <= 5) monday.setDate(now.getDate() - (now.getDay() - 1)); // test : semaine en cours
  const { agenda = {} } = await browser.storage.local.get("agenda");
  const days = [];
  for (let i = 0; i < 7; i++) { const d = new Date(monday); d.setDate(monday.getDate() + i); days.push({ date: B.ymd(d), events: (agenda.byDate || {})[B.ymd(d)] || [] }); }
  return sendEmail(`Ta semaine · ${monday.getDate()} ${B.MONTHS_S[monday.getMonth()]}`, BPMail.week(days));
}

/* ------------------------------------------------------------------ *
 * Planification                                                       *
 * ------------------------------------------------------------------ */
/* PASS met ~4 s à servir l'agenda en GET, 0,5 s en POST, et ne traite qu'une requête par session.
   Tant qu'un formulaire est en mémoire, l'ouverture de l'agenda passe par bp-go.html qui renvoie ce POST. */
async function fastAgenda() {
  const { enabled, agendaFirst } = await browser.storage.local.get({ enabled: true, agendaFirst: null });
  const on = enabled && agendaFirst?.page?.C?.fields && Date.now() - agendaFirst.at < 14 * 864e5;
  await browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1],
    addRules: on ? [{ id: 1, condition: { regexFilter: "^https://pass\\.imt-atlantique\\.fr/eplug/agenda/agenda\\.asp$", isUrlFilterCaseSensitive: false, requestMethods: ["get"], resourceTypes: ["main_frame", "sub_frame"] }, action: { type: "redirect", redirect: { url: PASS + "/Eplug/Agenda/bp-go.html" } } }] : [],
  });
}

function setup() {
  fastAgenda();
  browser.alarms.create("sync", { periodInMinutes: 10 });
  browser.alarms.create("badge", { periodInMinutes: 1 });
  const sun = new Date(); sun.setDate(sun.getDate() + ((7 - sun.getDay()) % 7)); sun.setHours(18, 0, 0, 0);
  if (sun < new Date()) sun.setDate(sun.getDate() + 7);
  browser.alarms.create("weekly", { when: sun.getTime(), periodInMinutes: 7 * 24 * 60 });
}
browser.runtime.onInstalled.addListener((d) => {
  setup();
  if (d.reason === "install") browser.tabs.create({ url: "options.html#bienvenue" });
  const v = (s) => (s || "0").split(".").map(Number).reduce((a, n) => a * 1000 + n, 0);
  if (d.reason === "update" && v(d.previousVersion) < v("3.8.1")) browser.storage.local.remove(["agendaPages", "agendaFirst", "agenda"]).then(() => sync());
});
browser.runtime.onStartup.addListener(setup);

browser.alarms.onAlarm.addListener((a) => {
  if (a.name === "sync") sync();
  else if (a.name === "badge") { updateBadge(); browser.storage.local.get("remDay").then((s) => { if (s.remDay !== B.ymd(new Date())) scheduleReminders(); }); }
  else if (a.name === "weekly") weeklyRecap();
  else if (a.name.startsWith("rem|")) remind(a.name);
});

browser.notifications.onClicked.addListener((id) => {
  const room = id.startsWith("bp-rem|") ? id.split("|")[2] : "";
  const url = id === "bp-results" ? browser.runtime.getURL("results.html") : room ? browser.runtime.getURL("campus.html#q=" + encodeURIComponent(room)) : PASS + "/";
  browser.tabs.create({ url });
  browser.notifications.clear(id);
});

browser.storage.onChanged.addListener((ch) => {
  if (ch.results) announceResults(ch.results.oldValue, ch.results.newValue);
  if (ch.agenda && !ch.syncState) { scheduleReminders(); updateBadge(); }
  if (ch.notifyReminders || ch.reminderMin) scheduleReminders();
  if (ch.badge) updateBadge();
  if ((ch.agendaFirst && !ch.agendaFirst.oldValue !== !ch.agendaFirst.newValue) || ch.enabled) fastAgenda();
});

/* ------------------------------------------------------------------ *
 * Résultats (hub.imt-atlantique.fr) : lecture en onglet invisible      *
 * ------------------------------------------------------------------ */
const HUB = "https://hub.imt-atlantique.fr/comp2/";
let pendingResults = null;
async function refreshResults() {
  if (pendingResults) return pendingResults.promise;
  const tab = await browser.tabs.create({ url: HUB, active: false });
  let done;
  const promise = new Promise((r) => (done = r));
  pendingResults = { tabId: tab.id, done, promise };
  const timer = setTimeout(() => done({ ok: false, reason: "not-logged" }), 45000);
  const res = await promise;
  clearTimeout(timer);
  pendingResults = null;
  browser.tabs.remove(tab.id).catch(() => {});
  return res;
}

function gradeOf(u) { return (u.grade || u.grade_calcule || "").toUpperCase(); }
async function announceResults(before, after) {
  if (!before) return; // première lecture : rien à annoncer
  const old = new Map((before.ue || []).map((u) => [u.code || u.nom, u]));
  const news = (after.ue || []).filter((u) => { const o = old.get(u.code || u.nom); return gradeOf(u) && (!o || gradeOf(o) !== gradeOf(u) || o.valide !== u.valide); });
  if (!news.length) return;
  browser.notifications.create("bp-results", {
    type: "basic", iconUrl: "icons/icon-128.png",
    title: news.length === 1 ? "Nouveau résultat" : `${news.length} nouveaux résultats`,
    message: news.slice(0, 4).map((u) => `${u.nom} : ${gradeOf(u)}${u.valide ? ` · ${u.valide}` : ""}`).join("\n"),
  });
  const o = await opts();
  if (o.emailHook && o.emailChanges) await sendEmail(`Better PASS · ${news.length === 1 ? "nouveau résultat" : `${news.length} nouveaux résultats`}`, BPMail.results(news, after));
}

/* ------------------------------------------------------------------ *
 * Menu du RAK (hub.imt-atlantique.fr/rak, WordPress public)           *
 * ------------------------------------------------------------------ */
const RAK = "https://hub.imt-atlantique.fr/rak/index.php?rest_route=";
const RAK_DAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
function rakText(s) {
  return s.replace(/<[^>]+>/g, " ").replace(/&#8211;|&#8212;/g, "–").replace(/&rsquo;|&#8217;|&lsquo;|&#8216;/g, "’").replace(/&amp;/g, "&")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();
}
function rakWeek(html) {
  const r = html.match(/(\d{2})\/(\d{2})\/(\d{4})\s*au\s*(\d{2})\/(\d{2})\/(\d{4})/);
  if (!r) return null;
  const from = new Date(+r[3], +r[2] - 1, +r[1]), to = new Date(+r[6], +r[5] - 1, +r[4]);
  const days = {};
  const parts = html.split(/<strong>\s*Menu du\s*/i).slice(1);
  for (const part of parts) {
    const name = rakText(part.slice(0, 40)).toLowerCase().match(/^[a-zé]+/);
    const i = name ? RAK_DAYS.indexOf(name[0]) : -1;
    if (i < 0) continue;
    const d = new Date(from); d.setDate(from.getDate() + i);
    const meals = {};
    for (const t of part.match(/<table[\s\S]*?<\/table>/gi) || []) {
      const head = rakText((t.match(/<thead[\s\S]*?<\/thead>/i) || [""])[0]).toLowerCase();
      const meal = /d[ée]jeuner|midi/.test(head) ? "lunch" : /d[îi]ner|soir/.test(head) ? "dinner" : null;
      if (!meal) continue;
      const body = (t.match(/<tbody[\s\S]*?<\/tbody>/i) || [t])[0];
      meals[meal] = (body.match(/<tr[\s\S]*?<\/tr>/gi) || []).map((tr) => (tr.match(/<td[\s\S]*?<\/td>/gi) || []).map(rakText))
        .filter((c) => c.length >= 2 && c[1]).map(([k, v]) => ({ k: k.replace(/^Entr[ée]e?\b/i, "Entrée"), v, veg: /v[ée]g[ée]tarien/i.test(k) }));
    }
    if (meals.lunch || meals.dinner) days[B.ymd(d)] = meals;
  }
  return { from: B.ymd(from), to: B.ymd(to), days };
}
// horaires du self (page « Horaires » du RAK), en minutes ; colonne « lundi au vendredi »
const RAK_HOURS = { lunch: [690, 795], dinner: [1140, 1200] };
function rakHours(html) {
  const lines = html.replace(/<\/(td|th|p|tr|h\d|li)>/gi, "\n").split("\n").map(rakText).filter(Boolean);
  const range = (s) => { const m = s.match(/(\d{1,2})\s*h\s*(\d{2})?\s*[–-]\s*(\d{1,2})\s*h\s*(\d{2})?/i); return m ? [+m[1] * 60 + +(m[2] || 0), +m[3] * 60 + +(m[4] || 0)] : null; };
  const after = (re) => { const i = lines.findIndex((l) => re.test(l)); if (i < 0) return null; for (const l of lines.slice(i, i + 3)) { const r = range(l); if (r) return r; } return null; };
  const lunch = after(/^d[ée]jeuner/i), dinner = after(/^d[îi]ner/i);
  return lunch || dinner ? { lunch: lunch || RAK_HOURS.lunch, dinner: dinner || RAK_HOURS.dinner } : null;
}
let rakPending = null;
async function rakMenu(date) {
  const { rak } = await browser.storage.local.get("rak");
  const pick = (c) => c && c.weeks.find((w) => w.from <= date && date <= w.to);
  if (rak && Date.now() - rak.at < 3 * 3600e3 && pick(rak)) return { ok: true, week: pick(rak), hours: rak.hours || RAK_HOURS };
  try {
    rakPending = rakPending || fetch(`${RAK}/wp/v2/pages&search=${encodeURIComponent("Menus semaine")}&per_page=30&_fields=id,content`, { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then((pages) => pages.map((p) => rakWeek(p.content.rendered)).filter((w) => w && Object.keys(w.days).length))
      .finally(() => { rakPending = null; });
    const hoursP = fetch(`${RAK}/wp/v2/pages&search=Horaires&per_page=5&_fields=title,content`, { cache: "no-store" })
      .then((r) => r.json()).then((ps) => { const p = ps.find((x) => /horaires/i.test(x.title.rendered)); return p ? rakHours(p.content.rendered) : null; }).catch(() => null);
    const [weeks, hours] = [await rakPending, await hoursP];
    const h = hours || (rak && rak.hours) || RAK_HOURS;
    await browser.storage.local.set({ rak: { at: Date.now(), weeks, hours: h } });
    const w = pick({ weeks });
    return w ? { ok: true, week: w, hours: h } : { ok: false, reason: "none" };
  } catch (e) {
    const w = pick(rak);
    return w ? { ok: true, week: w, hours: (rak && rak.hours) || RAK_HOURS, stale: true } : { ok: false, reason: "network" };
  }
}

browser.runtime.onMessage.addListener((m, sender) => {
  if (!m || typeof m.type !== "string") return;
  if (m.type === "bp-rak") return rakMenu(String(m.date || B.ymd(new Date())));
  if (m.type === "bp-results-synced") { if (pendingResults && sender.tab && sender.tab.id === pendingResults.tabId) pendingResults.done(m); return; }
  if (m.type === "bp-refresh-results") return refreshResults();
  if (m.type === "bp-open") return browser.tabs.create({ url: browser.runtime.getURL(m.page) });
  if (m.type === "bp-sync") return sync({ silent: !!m.silent, force: !m.silent });
  if (m.type === "bp-test-email") return sendEmail("Better PASS · e-mail de test", BPMail.test());
  if (m.type === "bp-test-weekly") return weeklyRecap(true);
  if (m.type === "bp-badge") return updateBadge();
});

setup();
updateBadge();
