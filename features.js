/* Better PASS — modules de l'agenda : plan du campus, compte à rebours des examens, panneau des amis. */
(() => {
  "use strict";
  if (!/\/eplug\/agenda\/agenda\.asp/i.test(location.pathname) && !window.__nvTestAgenda) return;
  const NV = globalThis.NV, B = globalThis.BP;
  if (!NV || !B) return;
  const api = NV.api;
  const { esc, hm, dur, ymd, parseYmd, cap, DAYS, DAYS_LONG, MONTHS, MONTHS_S } = B;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  document.addEventListener("bp-agenda-ready", () => {
    const A = NV.agenda;
    A.on("drawer", campusInDrawer);
    A.on("render", examCountdown);
    addFriendsButton();
    document.addEventListener("bp-open-friends", openFriends);
  });

  /* ==================================================================
     1. Plan du campus (bâtiments : © contributeurs OpenStreetMap)
     ================================================================== */
  let campus = null;
  const loadCampus = () => campus || (campus = fetch(api.runtime.getURL("campus.json")).then((r) => r.json()));

  function parseRoom(raw) {
    // « BR-B01-010A (V-64) DF »  ->  bâtiment B01, salle 010A, niveau 0
    const m = raw.match(/(?:([A-Z]{2})-)?([A-Z]\d{2})-(\d)(\d{2}[A-Z]?)/);
    if (!m) return null;
    const cap = (raw.match(/\(V[^)]*?-(\d+)\)/) || [])[1];
    return { site: m[1] || "", building: m[2], room: m[3] + m[4], level: +m[3], seats: cap ? +cap : null };
  }

  async function campusInDrawer(dr, e) {
    const rooms = (e.rooms || []).map(parseRoom).filter(Boolean);
    if (!rooms.length || (rooms[0].site && rooms[0].site !== "BR")) return; // plan disponible pour le campus de Brest
    const data = await loadCampus().catch(() => null);
    if (!data || !dr.isConnected) return;
    const targets = new Set(rooms.map((r) => r.building));
    const hits = data.buildings.filter((b) => b.ref && targets.has(b.ref));
    if (!hits.length) return;
    // cadrage : centré sur le bâtiment de la salle, avec ses voisins autour
    const [cx, cy] = hits[0].c;
    const vb = [cx - 230, cy - 150, 460, 300];
    const r0 = rooms[0], h0 = hits[0];
    const level = r0.level === 0 ? "rez-de-chaussée" : r0.level === 1 ? "1er étage" : `${r0.level}e étage`;
    const box = NV.el("div", { class: "bp-campus" }, `
      <div class="bp-campus-h">
        <div><b>Bâtiment ${esc(r0.building)}</b><span>Salle ${esc(r0.room)} · ${level}${r0.seats ? ` · ${r0.seats} places` : ""}</span></div>
        <span class="bp-campus-acts"><button type="button" class="nv-raw bp-campus-go" data-big>Agrandir</button><a class="bp-campus-go" href="https://www.google.com/maps/dir/?api=1&destination=${h0.ll[0]},${h0.ll[1]}&travelmode=walking" target="_blank" rel="noopener">Itinéraire ↗</a></span>
      </div>
      <svg viewBox="${vb.join(" ")}" role="img" aria-label="Plan du campus, bâtiment ${esc(r0.building)} en surbrillance">
        ${data.buildings.map((b) => `<path d="${b.d}" class="${b.ref && targets.has(b.ref) ? "is-target" : b.ref ? "is-ref" : ""}"/>`).join("")}
        ${data.buildings.filter((b) => b.ref && /^[A-HJ]\d{2}$/.test(b.ref) && !targets.has(b.ref)).map((b) => `<text x="${b.c[0]}" y="${b.c[1]}">${b.ref}</text>`).join("")}
        ${hits.map((b) => `<g class="bp-campus-pin" transform="translate(${b.c[0]} ${b.c[1]})"><circle r="16" class="ring"/><circle r="7"/><text y="-22">${b.ref}</text></g>`).join("")}
      </svg>
      <div class="bp-campus-f">Plan : © contributeurs OpenStreetMap</div>`);
    box.querySelector("[data-big]").addEventListener("click", () => api.runtime.sendMessage({ type: "bp-open", page: `campus.html#q=${encodeURIComponent(r0.building + "-" + r0.room)}` }));
    const anchor = $(".bp-d-rows", dr);
    anchor ? anchor.after(box) : $(".bp-d-body", dr)?.appendChild(box);
  }

  /* ==================================================================
     2. Compte à rebours du prochain examen
     ================================================================== */
  async function examCountdown(state) {
    const root = NV.agenda.root;
    $(".bp-exam-chip", root)?.remove();
    const today = ymd(new Date());
    const { agenda = {}, exams = [] } = await api.storage.local.get(["agenda", "exams"]);
    const pool = [];
    for (const [date, evs] of Object.entries(agenda.byDate || {})) for (const e of evs) if (e.exam) pool.push({ ...e, date });
    if (state.mode === "week") for (const d of state.data.days) for (const e of d.events) if (e.exam) pool.push({ ...e, date: d.date });
    for (const x of exams) pool.push(x);
    const now = new Date(), min = now.getHours() * 60 + now.getMinutes();
    const next = pool
      .filter((e) => e.date > today || (e.date === today && (e.start == null || e.start > min)))
      .sort((a, b) => a.date.localeCompare(b.date) || (a.start || 0) - (b.start || 0))[0];
    if (!next) return;
    const d = parseYmd(next.date);
    const days = Math.round((parseYmd(next.date) - parseYmd(today)) / 864e5);
    const when = days === 0 ? "aujourd'hui" : days === 1 ? "demain" : `dans ${days} jours`;
    const chip = NV.el("button", { type: "button", class: "nv-raw bp-exam-chip", title: "Aller à la semaine de l'examen" },
      `<span class="bp-exam-dot"></span><span class="bp-exam-k">Prochain exam</span><span class="bp-exam-t">${esc(next.title)}</span><span class="bp-exam-w">${DAYS[d.getDay()].toLowerCase()}. ${d.getDate()} ${MONTHS_S[d.getMonth()]}${next.start != null ? ` · ${hm(next.start)}` : ""} · <b>${when}</b></span>`);
    chip.addEventListener("click", () => NV.agenda.go({ date: next.date, dir: next.date > (state.C.numDat || today) ? 1 : -1 }));
    $(".bp-titles", root)?.appendChild(chip);
  }

  /* ==================================================================
     3. Amis : bouton et panneau (le contenu « cours ensemble » vient de pals.js)
     ================================================================== */
  function addFriendsButton() {
    const tools = $(".bp-tools", NV.agenda.root);
    if (!tools || $(".bp-friends-btn", tools)) return;
    const b = NV.el("button", { class: "nv-raw bp-btn bp-friends-btn", title: "Tes amis et vos cours en commun" },
      `${NV.agenda.I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.8"/><path d="M15.5 14.2A5 5 0 0 1 21.5 19"/>')}<span>Amis</span><i class="bp-friends-count"></i>`);
    b.addEventListener("click", openFriends);
    tools.insertBefore(b, $('[data-act="ics"]', tools));
    refreshCount();
    api.storage.onChanged.addListener((ch) => { if (ch.pals) refreshCount(); });
  }
  async function refreshCount() {
    const { pals = [] } = await api.storage.local.get("pals");
    const c = $(".bp-friends-count", NV.agenda.root);
    if (c) c.textContent = pals.length ? pals.length : "";
  }

  function openFriends() {
    const A = NV.agenda;
    $("#bp-drawer")?.remove(); $("#bp-scrim")?.remove();
    const scrim = NV.el("div", { id: "bp-scrim" });
    const dr = NV.el("aside", { id: "bp-drawer", class: "bp-friends", role: "dialog", "aria-label": "Tes amis", style: "--c:#1ea4d8" }, `
      <div class="bp-d-top"><span class="bp-d-kind"><i></i>Entre amis</span><button class="nv-raw bp-btn bp-icon bp-ghost" data-close title="Fermer">${A.ICON.x}</button></div>
      <div class="bp-d-body">
        <h2>Tes amis</h2>
        <p class="bp-d-sub">Ouvre un cours et touche ☆ à côté d'un nom pour l'ajouter. Better PASS repère ensuite les cours que vous avez en commun et affiche leurs initiales dans l'agenda.</p>
      </div>`);
    document.body.append(scrim, dr);
    document.dispatchEvent(new CustomEvent("bp-friends-panel", { detail: dr }));
    const close = () => A.closeDrawer();
    scrim.addEventListener("click", close);
    $("[data-close]", dr).addEventListener("click", close);
  }
})();
