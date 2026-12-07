/* Better PASS — popup « Aujourd'hui » */
const api = typeof browser !== "undefined" ? browser : chrome;
const B = globalThis.BP;
const $ = (s) => document.querySelector(s);
const esc = B.esc;
const room = (e) => (e.rooms && e.rooms.length ? B.shortRoom(e.rooms[0]) : "");
// salle du campus de Brest, donc visible sur le plan
const planRoom = (e) => (e.rooms && /^(BR-)?[A-Z]\d{2}-\d{3}/.test(e.rooms[0] || "") ? B.shortRoom(e.rooms[0]) : "");
const openPlan = (q) => { api.tabs.create({ url: api.runtime.getURL("campus.html" + (q ? "#q=" + encodeURIComponent(q) : "")) }); window.close(); };
let planTarget = "";

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`;
}

function render({ agenda = {}, syncState, enabled = true }) {
  const now = new Date();
  $("#date").textContent = B.cap(`${B.DAYS_LONG[now.getDay()]} ${now.getDate()} ${B.MONTHS[now.getMonth()]}`);
  $("#enabled").checked = enabled;
  const byDate = agenda.byDate || {};
  const main = $("#main");
  if (!Object.keys(byDate).length) {
    main.innerHTML = `<div class="empty"><h2>Presque prêt</h2>Ouvre ton agenda sur PASS une fois : Better PASS s'en souviendra et t'affichera ici ta journée, en un clic.<br><a class="btn accent" href="https://pass.imt-atlantique.fr/" target="_blank">Ouvrir mon agenda</a></div>`;
    return;
  }
  const evs = (byDate[B.ymd(now)] || []).slice().sort((a, b) => a.start - b.start);
  const min = B.nowMin();
  const live = evs.find((e) => e.start <= min && min < e.end);
  const next = evs.find((e) => e.start > min);
  let html = "";
  const focus = live || next;
  if (focus) {
    const left = live ? live.end - min : next.start - min;
    const big = left >= 60 ? `${Math.floor(left / 60)}<small>h</small>${String(left % 60).padStart(2, "0")}` : `${left}<small>min</small>`;
    const p = live ? (min - live.start) / (live.end - live.start) : 0;
    html += `<div class="now${live ? " live" : ""}" style="--c:${focus.color}">
      <div class="k"><i></i>${live ? "En cours" : "Prochain cours"}</div>
      <div class="row"><h2>${esc(focus.title)}</h2><div class="big"><b>${big}</b><span>${live ? "restantes" : "avant"}</span></div></div>
      <div class="m"><span class="mono">${B.hm(focus.start)}–${B.hm(focus.end)}</span>${room(focus) ? `<span>${esc(room(focus))}</span>` : ""}${focus.kind ? `<span>${esc(focus.kind)}</span>` : ""}</div>
      ${planRoom(focus) ? `<button class="go" data-plan="${esc(planRoom(focus))}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>Y aller · voir le trajet</button>` : ""}
      ${live ? `<div class="bar"><i style="transform:scaleX(${p.toFixed(3)})"></i></div>` : ""}
    </div>`;
  } else if (evs.length) {
    html += `<div class="empty" style="padding:18px"><h2>Journée terminée</h2>Dernier cours fini à <span class="mono">${B.hm(evs[evs.length - 1].end)}</span>.</div>`;
  } else {
    html += `<div class="empty" style="padding:18px"><h2>Pas de cours aujourd'hui</h2>Rien dans ton agenda. Profite.</div>`;
  }
  if (evs.length) {
    const total = evs.reduce((a, e) => a + e.end - e.start, 0);
    html += `<div class="label"><b>Aujourd'hui</b><span>${evs.length} cours · ${B.dur(total)}</span></div><ul>` + evs.map((e, i) => {
      const cls = e.end <= min ? "past" : e === live ? "live" : "";
      return `<li class="${cls}"${planRoom(e) ? ` data-plan="${esc(planRoom(e))}" title="Voir ${esc(planRoom(e))} sur le plan"` : ""} style="--c:${e.color};animation-delay:${i * 30}ms"><span class="tm">${B.hm(e.start)}<small>${B.hm(e.end)}</small></span><span class="bar"></span>
        <span class="tx"><div>${esc(e.title)}</div><span>${e.exam ? '<span class="exam">Exam</span>' : ""}${[e.exam ? "" : e.kind, room(e)].filter(Boolean).map(esc).join(" · ")}</span></span></li>`;
    }).join("") + `</ul>`;
  }
  // prochain examen
  const today = B.ymd(now);
  const pool = [...(window.__exams || [])];
  for (const [date, l] of Object.entries(byDate)) for (const e of l) if (e.exam) pool.push({ ...e, date });
  const nx = pool.filter((e) => e.date > today || (e.date === today && (e.start == null || e.start > min))).sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0))[0];
  if (nx) {
    const dd = B.parseYmd(nx.date), n = Math.round((dd - B.parseYmd(today)) / 864e5);
    html += `<div class="examnext"><span class="exam">Exam</span><b>${esc(nx.title)}</b><span>${n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} jours`} · ${B.DAYS[dd.getDay()].toLowerCase()}. ${dd.getDate()} ${B.MONTHS_S[dd.getMonth()]}</span></div>`;
  }
  const tm = new Date(now); tm.setDate(now.getDate() + 1);
  const tevs = (byDate[B.ymd(tm)] || []).slice().sort((a, b) => a.start - b.start);
  if (tevs.length) html += `<div class="tomorrow"><b>Demain</b> · premier cours à <span class="mono">${B.hm(tevs[0].start)}</span>, ${esc(tevs[0].title)}${room(tevs[0]) ? ` en ${esc(room(tevs[0]))}` : ""} · ${tevs.length} cours</div>`;
  main.innerHTML = html;
  planTarget = (focus && planRoom(focus)) || (tevs[0] && planRoom(tevs[0])) || "";
  $("#campus").title = planTarget ? `Plan du campus · ${planTarget}` : "Plan du campus";
  const s = $("#sync");
  if (syncState && !syncState.ok) { s.textContent = syncState.reason === "session" ? "Session PASS expirée · ouvre PASS" : syncState.reason === "no-tab" ? "Synchro en pause · ouvre PASS ou touche ↻" : syncState.reason === "empty" ? "PASS a renvoyé un agenda vide · rien n'a été effacé" : "Synchro impossible"; s.classList.add("err"); }
  else { s.textContent = agenda.updated ? `À jour · ${ago(agenda.updated).replace("il y a ", "")}` : ""; s.title = agenda.updated ? `Synchronisé ${ago(agenda.updated)}` : ""; }
}

const load = () => api.storage.local.get(["agenda", "syncState", "enabled", "exams"]).catch(() => ({})).then((s) => { window.__exams = s.exams || []; render(s); });
load();
api.storage.onChanged.addListener(load);
$("#enabled").addEventListener("change", (e) => api.storage.local.set({ enabled: e.target.checked }));
$("#settings").addEventListener("click", () => { api.runtime.openOptionsPage(); window.close(); });
$("#campus").addEventListener("click", () => openPlan(planTarget));
$("#main").addEventListener("click", (e) => { const p = e.target.closest("[data-plan]"); if (p) openPlan(p.dataset.plan); });
$("#results").addEventListener("click", () => { api.tabs.create({ url: api.runtime.getURL("results.html") }); window.close(); });
$("#refresh").addEventListener("click", async () => {
  const svg = $("#refresh svg"); svg.classList.add("spin");
  await api.runtime.sendMessage({ type: "bp-sync" }).catch(() => {});
  svg.classList.remove("spin"); load();
});
setInterval(load, 30000);
