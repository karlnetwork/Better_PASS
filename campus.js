/* Better PASS — plan du campus de Brest : ta position, ta salle, tes cours du jour */
const api = typeof browser !== "undefined" ? browser : chrome;
const B = globalThis.BP;
const esc = B.esc;
const $ = (s) => document.querySelector(s);

// Services, d'après le plan distribué à la rentrée (salles vérifiées sur ce plan)
const SERVICES = [
  { name: "Scolarité", room: "B01-111A", tags: "scolarite inscription certificat" },
  { name: "Sécurité", room: "B01-008A", tags: "securite gardien badge" },
  { name: "Stages", room: "B01-110", tags: "stage entreprise convention" },
  { name: "DEVRE", room: "B01-104A", tags: "devre vie etudiante" },
  { name: "CARAE", room: "D02-213A", tags: "carae" },
  { name: "DRIPA", room: "C02-217", note: "aussi C02-219 et C02-221", tags: "dripa international" },
  { name: "DELMA · langues et sport", room: "C05-019", tags: "delma langues sport anglais" },
  { name: "Fablab", room: "H01-011A", tags: "fablab impression 3d atelier" },
  { name: "Gymnase (APSE)", building: "S03", tags: "gymnase sport apse salle de sport" },
  { name: "Restaurant", building: "R01", tags: "restaurant cantine resto ru manger kernevent" },
  { name: "Accueil principal", building: "A01", tags: "accueil entree" },
  { name: "Incubateur d'entreprises", building: "L01", tags: "incubateur startup" },
  { name: "Observatoire astronomique", building: "M01", tags: "observatoire astronomie" },
];
const WALK = 78; // mètres par minute, allure normale
const DETOUR = 1.3; // on ne marche jamais en ligne droite
const norm = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter(Boolean);

function parseRoom(q) {
  const m = q.toUpperCase().replace(/\s+/g, "").match(/^(?:BR-)?([A-Z]\d{1,2})(?:-(\d)(\d{1,2}[A-Z]?))?$/);
  if (!m) return null;
  const b = m[1].length === 2 && !/^[GI]/.test(m[1]) ? m[1][0] + "0" + m[1][1] : m[1];
  return { building: b, room: m[2] ? m[2] + m[3] : null, level: m[2] ? +m[2] : null };
}
// « BR-B01-010A (V-64) DF » -> B01-010A ; null pour les autres campus
function eventRoom(raw) {
  const m = (raw || "").match(/(?:([A-Z]{2})-)?([A-Z]\d{2})-(\d)(\d{2}[A-Z]?)/);
  if (!m || (m[1] && m[1] !== "BR")) return null;
  return { building: m[2], room: m[3] + m[4], level: +m[3], code: m[2] + "-" + m[3] + m[4] };
}
const levelName = (n) => (n === 0 ? "rez-de-chaussée" : n === 1 ? "1er étage" : n + "e étage");
const fmtDist = (m) => (m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km");
const walkMin = (m) => Math.max(1, Math.round((m * DETOUR) / WALK));

let data, vb, geo, byRef = new Map(), rings = new Map();
const svg = $("#map"), base = $("#base"), dyn = $("#dyn");
const S = { target: null, me: null, status: "idle", watch: null, follow: false, day: [], dayLabel: "", agenda: {} };

/* ------------------------------------------------------------------ *
 * Géoréférencement : on ajuste une transformation affine              *
 * latitude/longitude -> coordonnées du plan sur les bâtiments connus  *
 * ------------------------------------------------------------------ */
function fitGeo(pts) {
  const solve = (key) => {
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
    for (const p of pts) {
      const r = [p.lng, p.lat, 1];
      for (let i = 0; i < 3; i++) { v[i] += r[i] * p[key]; for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; }
    }
    for (let i = 0; i < 3; i++) {
      for (let k = i + 1; k < 3; k++) {
        const f = M[k][i] / M[i][i];
        for (let j = i; j < 3; j++) M[k][j] -= f * M[i][j];
        v[k] -= f * v[i];
      }
    }
    const x = [0, 0, 0];
    for (let i = 2; i >= 0; i--) x[i] = (v[i] - M[i].slice(i + 1).reduce((a, m, j) => a + m * x[i + 1 + j], 0)) / M[i][i];
    return x;
  };
  const fx = solve("x"), fy = solve("y");
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const mLng = 111320 * Math.cos((lat0 * Math.PI) / 180), mLat = 110574;
  const metres = (mLng / Math.hypot(fx[0], fy[0]) + mLat / Math.hypot(fx[1], fy[1])) / 2;
  return { metres, project: (lat, lng) => [fx[0] * lng + fx[1] * lat + fx[2], fy[0] * lng + fy[1] * lat + fy[2]] };
}
const distU = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const distM = (a, b) => distU(a, b) * geo.metres;

function inside(ref, p) {
  let r = false;
  for (const ring of rings.get(ref) || []) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}
function whereIs(p) {
  let best = null;
  for (const b of data.buildings) {
    if (!b.ref) continue;
    if (inside(b.ref, p)) return { ref: b.ref, inside: true, d: 0 };
    const d = distM(p, b.c);
    if (!best || d < best.d) best = { ref: b.ref, inside: false, d };
  }
  return best;
}

/* ------------------------------------------------------------------ *
 * Vue : le viewBox garde toujours les proportions de l'écran          *
 * ------------------------------------------------------------------ */
const size = () => [svg.clientWidth || 1, svg.clientHeight || 1];
const kNow = () => vb[2] / size()[0];
function apply() {
  const [cw, ch] = size();
  const cy = vb[1] + vb[3] / 2;
  vb[3] = (vb[2] * ch) / cw;
  vb[1] = cy - vb[3] / 2;
  svg.setAttribute("viewBox", vb.map((v) => v.toFixed(2)).join(" "));
  const k = kNow();
  svg.style.setProperty("--k", k.toFixed(4));
  for (const m of dyn.querySelectorAll("[data-mk]")) m.setAttribute("transform", "translate(" + m.dataset.mk + ") scale(" + k.toFixed(4) + ")");
  const pxPerM = 1 / (k * geo.metres);
  const n = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].filter((x) => x * pxPerM <= 110).pop() || 5;
  $("#scale").innerHTML = (n >= 1000 ? n / 1000 + " km" : n + " m") + '<i style="width:' + Math.round(n * pxPerM) + 'px"></i>';
}
let anim = 0;
function setVB(v, animate = true) {
  cancelAnimationFrame(anim);
  if (!animate || matchMedia("(prefers-reduced-motion: reduce)").matches) { vb = v.slice(); apply(); return; }
  const from = vb.slice(), t0 = performance.now(), D = 550;
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const step = (now) => {
    const t = Math.min(1, (now - t0) / D);
    vb = from.map((x, i) => x + (v[i] - x) * ease(t));
    apply();
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}
// zone de la carte que le panneau ne cache pas
function visible() {
  const [cw, ch] = size(), r = $(".panel").getBoundingClientRect();
  if (innerWidth > 760) return { x: r.right + 24, y: 24, w: Math.max(200, cw - r.right - 96), h: ch - 48 };
  return { x: 16, y: 64, w: cw - 32, h: Math.max(160, r.top - 80) };
}
function frame(points, pad = 70, min = 260, animate = true) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const bx = Math.min(...xs) - pad, by = Math.min(...ys) - pad;
  const bw = Math.max(min, Math.max(...xs) + pad - bx), bh = Math.max(min * 0.7, Math.max(...ys) + pad - by);
  const cx = bx + (Math.max(...xs) + pad - bx) / 2, cy = by + (Math.max(...ys) + pad - by) / 2;
  const [cw, ch] = size(), V = visible();
  const k = Math.max(bw / V.w, bh / V.h);
  setVB([cx - (V.x + V.w / 2) * k, cy - (V.y + V.h / 2) * k, cw * k, ch * k], animate);
}
const allPoints = () => data.buildings.filter((b) => b.ref).map((b) => b.c);
const meOnCampus = () => S.me && S.me.campus;

/* ------------------------------------------------------------------ *
 * Dessin                                                              *
 * ------------------------------------------------------------------ */
function drawBase() {
  base.innerHTML =
    '<g transform="translate(2.5 3.5)">' + data.buildings.map((b) => '<path class="sh" d="' + b.d + '"/>').join("") + "</g>" +
    data.buildings.map((b) => '<path class="b' + (b.ref ? " ref" : "") + '" d="' + b.d + '"' + (b.ref ? ' data-ref="' + b.ref + '"' : "") + "/>").join("") +
    data.buildings.filter((b) => b.ref).map((b) => '<text class="lbl" data-l="' + b.ref + '" x="' + b.c[0] + '" y="' + b.c[1] + '">' + b.ref + "</text>").join("");
}
function paint() {
  const hit = S.target && S.target.building, dayRefs = new Set(S.day.map((e) => e.r.building));
  const meRef = S.me && S.me.where && S.me.where.inside ? S.me.where.ref : null;
  for (const p of base.querySelectorAll("[data-ref]")) {
    const r = p.dataset.ref;
    p.classList.toggle("hit", r === hit);
    p.classList.toggle("day", r !== hit && dayRefs.has(r));
    p.classList.toggle("inme", r !== hit && r === meRef);
  }
  for (const t of base.querySelectorAll("[data-l]")) t.classList.toggle("hit", t.dataset.l === hit);
}
function drawDyn() {
  let h = "";
  const me = S.me && S.me.campus ? S.me : null;
  const tb = S.target && byRef.get(S.target.building);
  if (me && me.acc / geo.metres < 600) h += '<circle class="acc" cx="' + me.p[0] + '" cy="' + me.p[1] + '" r="' + (me.acc / geo.metres).toFixed(1) + '"/>';
  if (me && tb && !(me.where && me.where.inside && me.where.ref === tb.ref)) h += '<path class="route" d="M' + me.p.join(" ") + "L" + tb.c.join(" ") + '"/>';
  const seen = new Map();
  S.day.forEach((e, i) => { if (!seen.has(e.r.building)) seen.set(e.r.building, { e, n: i + 1 }); });
  const min = B.nowMin(), isToday = S.dayLabel === "Aujourd'hui";
  for (const [ref, { e, n }] of seen) {
    const b = byRef.get(ref);
    if (!b) continue;
    const st = isToday && e.end <= min ? " past" : isToday && e.start <= min && min < e.end ? " live" : "";
    h += '<g class="dp' + st + '" data-mk="' + b.c.join(" ") + '" data-q="' + e.r.code + '" style="--c:' + e.color + '"><g transform="translate(15 -15)"><title>' + esc(B.hm(e.start) + " · " + e.title + " · " + e.r.code) + '</title><circle r="10"/><text>' + n + "</text></g></g>";
  }
  if (tb) h += '<g class="pin" data-mk="' + tb.c.join(" ") + '"><circle class="ring" cy="-30" r="12"/><path class="head" d="M0 -8C-4 -14-13 -20-13 -30a13 13 0 0 1 26 0c0 10-9 16-13 22Z"/><circle class="hole" cy="-30" r="4.5"/></g>';
  if (me) {
    const cone = me.heading != null && !isNaN(me.heading) ? '<path class="cone" transform="rotate(' + me.heading + ')" d="M0 0L-14 -34A36 36 0 0 1 14 -34Z"/>' : "";
    h += '<g class="me" data-mk="' + me.p.join(" ") + '">' + cone + '<circle class="halo" r="9"/><circle class="dot" r="8"/></g>';
  }
  dyn.innerHTML = h;
  apply();
}

/* ------------------------------------------------------------------ *
 * Panneau                                                             *
 * ------------------------------------------------------------------ */
function dayEventFor(t) {
  if (!t || S.dayLabel !== "Aujourd'hui") return null;
  const min = B.nowMin();
  return S.day.find((e) => e.end > min && (t.room ? e.r.code === t.building + "-" + t.room : e.r.building === t.building)) || null;
}
function renderRes() {
  const box = $("#res"), t = S.target;
  if (!t) { box.hidden = true; return; }
  const b = byRef.get(t.building);
  box.hidden = false;
  if (!b) { box.innerHTML = '<div class="k">Pas encore sur le plan</div><h2>' + esc(t.label) + "</h2><p>" + esc(t.detail) + "</p><p>Le bâtiment " + esc(t.building) + " n'a pas de contour sur OpenStreetMap, je ne peux pas le placer.</p>"; return; }
  let stats = "";
  if (meOnCampus()) {
    const inHere = S.me.where && S.me.where.inside && S.me.where.ref === b.ref;
    const d = inHere ? 0 : distM(S.me.p, b.c), w = inHere ? 0 : walkMin(d);
    stats += inHere
      ? '<div class="stat go"><b>Tu y es</b><span>Tu es dans le bâtiment ' + b.ref + "</span></div>"
      : '<div class="stat"><b>' + w + "<small>min</small></b><span>à pied · " + fmtDist(d * DETOUR) + "</span></div>";
    const e = dayEventFor(t), min = B.nowMin();
    if (e && e.start > min) {
      const leave = e.start - w - 2;
      stats += leave <= min
        ? '<div class="stat late"><b>Maintenant</b><span>Cours à ' + B.hm(e.start) + (leave < min - 2 ? " · tu seras juste" : "") + "</span></div>"
        : '<div class="stat go"><b>' + B.hm(leave) + "</b><span>Pars dans " + B.dur(leave - min) + " · cours à " + B.hm(e.start) + "</span></div>";
    } else if (e) stats += '<div class="stat go"><b>En cours</b><span>Jusqu\'à ' + B.hm(e.end) + "</span></div>";
  }
  const e = dayEventFor(t);
  const course = e && t.kind !== "Ton prochain cours" ? '<p style="margin-top:8px"><b>' + esc(e.title) + "</b> · " + B.hm(e.start) + "–" + B.hm(e.end) + "</p>" : "";
  const origin = S.me ? "&origin=" + S.me.lat + "," + S.me.lng : "";
  box.innerHTML = '<div class="k" style="--c:var(--accent-strong)"><i></i>' + esc(t.kind) + "</div><h2>" + esc(t.label) + "</h2><p>" + esc(t.detail) + "</p>" + course +
    (stats ? '<div class="stats">' + stats + "</div>" : "") +
    '<div class="acts"><a class="btn accent" href="https://www.google.com/maps/dir/?api=1' + origin + "&destination=" + b.ll[0] + "," + b.ll[1] + '&travelmode=walking" target="_blank" rel="noopener">Itinéraire à pied ↗</a>' +
    (S.me ? "" : '<button class="btn" data-act="locate">Voir le trajet depuis ma position</button>') + "</div>";
}

const ICON_LOC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="8"/></svg>';
function renderMe() {
  const box = $("#me"), m = S.me;
  let t = "", s = "", btn = "", cls = "";
  const age = m ? Math.round((Date.now() - m.at) / 1000) : 0;
  const ago = age < 10 ? "à l'instant" : age < 60 ? "il y a " + age + " s" : "il y a " + Math.round(age / 60) + " min";
  if (S.status === "denied") { cls = "err"; t = "Position refusée"; s = "Autorise la localisation pour Better PASS (icône à gauche de l'adresse), et pour Firefox dans Réglages Système › Confidentialité › Service de localisation."; btn = '<button class="btn" data-act="locate">Réessayer</button>'; }
  else if (S.status === "unavailable" && !m) { cls = "err"; t = "Position introuvable"; s = "Le Wi-Fi doit être activé pour que ton ordinateur se repère."; btn = '<button class="btn" data-act="locate">Réessayer</button>'; }
  else if (S.status === "locating" && !m) { cls = "on"; t = "Je te cherche…"; s = "Accepte la demande de Firefox pour voir où tu es."; }
  else if (m && m.campus) {
    cls = "on";
    t = m.where.inside ? "Tu es dans le bâtiment " + m.where.ref : "Tu es près du bâtiment " + m.where.ref;
    s = (m.where.inside ? "" : "À " + fmtDist(m.where.d) + " · ") + "précision ± " + fmtDist(Math.max(5, m.acc)) + " · " + ago;
    btn = '<button class="btn" data-act="center">Centrer</button>';
  } else if (m) {
    cls = "on";
    t = "Tu es à " + fmtDist(m.campusDist) + " du campus";
    s = "Précision ± " + fmtDist(Math.max(5, m.acc)) + " · " + ago;
    btn = '<a class="btn" href="https://www.google.com/maps/dir/?api=1&origin=' + m.lat + "," + m.lng + "&destination=48.358985,-4.570151" + '" target="_blank" rel="noopener">Y aller ↗</a>';
  } else { t = "Où suis-je ?"; s = "Affiche ta position et le trajet jusqu'à ta salle."; btn = '<button class="btn accent" data-act="locate">Me localiser</button>'; }
  box.className = "card " + cls;
  box.id = "me";
  box.innerHTML = '<span class="ic">' + ICON_LOC + '</span><span class="t"><b>' + esc(t) + "</b><span>" + esc(s) + "</span></span>" + btn;
  $("#loc").classList.toggle("on", !!m);
  $("#loc").classList.toggle("follow", S.follow);
}

function matchService(s) {
  if (s.length < 2) return null;
  return SERVICES.find((x) => words(x.name + " " + x.tags).some((w) => w.startsWith(s)) || norm(x.name).startsWith(s));
}
// cours à venir dont le titre correspond à la recherche (« anglais » -> sa prochaine salle)
function matchCourse(s) {
  if (s.length < 3) return null;
  const today = B.ymd(new Date()), min = B.nowMin();
  const out = [];
  for (const [date, evs] of Object.entries(S.agenda.byDate || {})) {
    if (date < today) continue;
    for (const e of evs) {
      const r = eventRoom((e.rooms || [])[0]);
      if (!r || !norm(e.title).includes(s) || (date === today && e.end <= min)) continue;
      out.push({ date, e, r });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.e.start - b.e.start)[0] || null;
}
function whenLabel(date, start) {
  const d = B.parseYmd(date), n = Math.round((d - B.parseYmd(B.ymd(new Date()))) / 864e5);
  const day = n === 0 ? "aujourd'hui" : n === 1 ? "demain" : B.DAYS[d.getDay()].toLowerCase() + ". " + d.getDate() + " " + B.MONTHS_S[d.getMonth()];
  return day + " à " + B.hm(start);
}

function renderList(q = "") {
  const s = norm(q), min = B.nowMin(), isToday = S.dayLabel === "Aujourd'hui";
  const key = S.target ? S.target.key : "";
  const okText = (...t) => !s || t.some((x) => norm(x).includes(s));
  const item = (qv, code, title, sub, extra = "", cls = "", style = "") =>
    '<button class="item ' + cls + (key === qv ? " sel" : "") + '" data-q="' + esc(qv) + '"' + (style ? ' style="' + style + '"' : "") + '><span class="code">' + esc(code) + '</span><span class="t"><div>' + esc(title) + "</div><small>" + esc(sub) + "</small></span>" + extra + "</button>";
  let h = "";
  const day = S.day.filter((e) => okText(e.title, e.r.code));
  if (day.length) {
    h += '<div class="group"><span>' + S.dayLabel + "</span><span>" + S.day.length + " cours</span></div>";
    h += day.map((e) => {
      const st = isToday && e.end <= min ? "past" : isToday && e.start <= min && min < e.end ? "live" : "";
      const sub = (st === "live" ? "En cours · " + e.r.code : e.r.code + " · " + levelName(e.r.level)) + (byRef.has(e.r.building) ? "" : " · hors plan");
      let w = "";
      if (meOnCampus() && st !== "past") { const b = byRef.get(e.r.building); if (b) w = '<span class="w">' + walkMin(distM(S.me.p, b.c)) + " min</span>"; }
      return item(e.r.code, B.hm(e.start), e.title, sub, w, "day " + st, "--c:" + e.color);
    }).join("");
  }
  const svc = SERVICES.filter((x) => okText(x.name, x.tags, x.room || x.building));
  if (svc.length) h += '<div class="group"><span>Services</span></div>' + svc.map((x) => item(x.name, (x.room || x.building).split("-")[0], x.name, x.room || "Bâtiment " + x.building)).join("");
  const bld = [...byRef.keys()].filter((r) => /^[A-HJ-S]\d{2}$/.test(r)).sort().filter((r) => okText(r, "batiment " + r));
  if (bld.length) h += '<div class="group"><span>Bâtiments</span></div>' + bld.map((r) => {
    const w = meOnCampus() ? '<span class="w">' + walkMin(distM(S.me.p, byRef.get(r).c)) + " min</span>" : "";
    return item(r, r, "Bâtiment " + r, SERVICES.filter((x) => (x.room || x.building).startsWith(r)).map((x) => x.name.split(" ·")[0]).join(", ") || "Enseignement et bureaux", w);
  }).join("");
  if (!h) h = '<p class="empty">Rien dans la liste. Essaie un code comme B01-111A, un bâtiment comme C05, un service ou le nom d\'un cours.</p>';
  $("#list").innerHTML = h;
}

/* ------------------------------------------------------------------ *
 * Sélection                                                           *
 * ------------------------------------------------------------------ */
function focus(t, animate = true) {
  S.target = t;
  paint(); drawDyn(); renderRes(); renderList($("#q").value);
  const b = byRef.get(t.building);
  if (!b || !animate) return;
  S.follow = false; renderMe();
  const pts = [b.c];
  if (meOnCampus() && distM(S.me.p, b.c) < 700) pts.push(S.me.p);
  frame(pts, 90, 300);
}
function clearTarget() {
  S.target = null;
  paint(); drawDyn(); renderRes(); renderList($("#q").value);
}
function select(q, animate = true) {
  const s = norm(q);
  $("#sbox").classList.toggle("has", !!q);
  if (!s) { clearTarget(); if (animate) frame(allPoints(), 60); return; }
  const r = parseRoom(q);
  if (r && byRef.has(r.building)) {
    const code = r.room ? r.building + "-" + r.room : r.building;
    return focus({ key: code, kind: r.room ? "Salle" : "Bâtiment", building: r.building, room: r.room, label: r.room ? "Salle " + code : "Bâtiment " + r.building,
      detail: r.room ? "Bâtiment " + r.building + " · " + levelName(r.level) : SERVICES.filter((x) => (x.room || x.building).startsWith(r.building)).map((x) => x.name).join(" · ") || "Touche le plan ou cherche une salle." }, animate);
  }
  const c = matchCourse(s);
  if (c) return focus({ key: c.r.code, kind: "Ton prochain cours", building: c.r.building, room: c.r.room, label: c.e.title, detail: "Salle " + c.r.code + " · " + levelName(c.r.level) + " · " + whenLabel(c.date, c.e.start) }, animate);
  const svc = matchService(s);
  if (svc) {
    const sr = svc.room ? parseRoom(svc.room) : { building: svc.building };
    return focus({ key: svc.name, kind: "Service", building: sr.building, room: sr.room || null, label: svc.name,
      detail: svc.room ? "Salle " + svc.room + " · " + levelName(sr.level) + (svc.note ? " · " + svc.note : "") : "Bâtiment " + svc.building }, animate);
  }
  if (r) return focus({ key: q, kind: "Bâtiment", building: r.building, room: null, label: "Bâtiment " + r.building, detail: "" }, animate);
  S.target = null; paint(); drawDyn(); renderRes(); renderList(q);
}
const pick = (q) => { $("#q").value = q; select(q); };

/* ------------------------------------------------------------------ *
 * Ta journée (agenda enregistré par Better PASS)                      *
 * ------------------------------------------------------------------ */
function loadDay(agenda = {}) {
  S.agenda = agenda;
  const now = new Date(), min = B.nowMin(), by = agenda.byDate || {};
  const list = (d) => (by[B.ymd(d)] || []).map((e) => ({ ...e, r: eventRoom((e.rooms || [])[0]) })).filter((e) => e.r).sort((a, b) => a.start - b.start);
  const tm = new Date(now); tm.setDate(now.getDate() + 1);
  const today = list(now), tomorrow = list(tm);
  if (today.some((e) => e.end > min) || (today.length && !tomorrow.length)) { S.day = today; S.dayLabel = "Aujourd'hui"; }
  else { S.day = tomorrow; S.dayLabel = "Demain"; }
}

/* ------------------------------------------------------------------ *
 * Position                                                            *
 * ------------------------------------------------------------------ */
let toastT;
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 2800); }
function frameMe() {
  if (!S.me) return;
  if (!S.me.campus) { toast("Tu es à " + fmtDist(S.me.campusDist) + " du campus"); return; }
  const tb = S.target && byRef.get(S.target.building);
  if (tb && distM(S.me.p, tb.c) < 700) frame([S.me.p, tb.c], 90, 300);
  else frame([S.me.p], 90, 320);
}
let wantFrame = false;
function onPos(pos) {
  const { latitude: lat, longitude: lng, accuracy, heading } = pos.coords;
  const p = geo.project(lat, lng);
  const all = allPoints(), xs = all.map((a) => a[0]), ys = all.map((a) => a[1]);
  const campus = p[0] > Math.min(...xs) - 250 && p[0] < Math.max(...xs) + 250 && p[1] > Math.min(...ys) - 250 && p[1] < Math.max(...ys) + 250;
  const center = byRef.get("A01").c;
  S.me = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), p, acc: accuracy || 0, heading: heading, at: Date.now(), campus, campusDist: distM(p, center), where: campus ? whereIs(p) : null };
  S.status = "ok";
  renderMe(); paint(); drawDyn(); renderRes(); renderList($("#q").value);
  if (wantFrame) { wantFrame = false; frameMe(); }
  else if (S.follow && campus) { const [cw] = size(), k = kNow(), V = visible(); setVB([p[0] - (V.x + V.w / 2) * k, p[1] - (V.y + V.h / 2) * k, cw * k, vb[3]]); }
}
function onErr(err) {
  if (err.code === 1) { S.status = "denied"; navigator.geolocation.clearWatch(S.watch); S.watch = null; S.follow = false; }
  else if (!S.me) S.status = "unavailable";
  renderMe();
}
function locate(user) {
  if (!navigator.geolocation) { S.status = "unavailable"; return renderMe(); }
  if (S.watch != null) {
    if (!user) return;
    if (S.me) { S.follow = !S.follow; if (S.follow) frameMe(); renderMe(); }
    return;
  }
  S.status = "locating"; wantFrame = !!user; S.follow = false;
  renderMe();
  S.watch = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}

/* ------------------------------------------------------------------ *
 * Démarrage                                                           *
 * ------------------------------------------------------------------ */
Promise.all([fetch("campus.json").then((r) => r.json()), api.storage.local.get("agenda").catch(() => ({}))]).then(([d, st]) => {
  data = d;
  for (const b of d.buildings) if (b.ref) {
    byRef.set(b.ref, b);
    rings.set(b.ref, b.d.split(/(?=M)/).map((sub) => { const n = sub.match(/-?\d+(?:\.\d+)?/g).map(Number); const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]); return pts; }));
  }
  geo = fitGeo(d.buildings.filter((b) => b.ll).map((b) => ({ lat: b.ll[0], lng: b.ll[1], x: b.c[0], y: b.c[1] })));
  vb = [0, 0, d.w, d.h];
  apply();
  loadDay(st.agenda);
  drawBase(); paint(); drawDyn(); renderMe(); renderList();
  const q = decodeURIComponent((location.hash.match(/q=([^&]+)/) || [])[1] || "");
  frame(allPoints(), 60, 260, false);
  if (q) { $("#q").value = q; select(q, true); }
  if (navigator.permissions) navigator.permissions.query({ name: "geolocation" }).then((p) => { if (p.state === "granted") locate(false); }).catch(() => {});
});

api.storage.onChanged.addListener((ch) => { if (ch.agenda && data) { loadDay(ch.agenda.newValue); paint(); drawDyn(); renderList($("#q").value); renderRes(); } });
setInterval(() => { if (!data) return; loadDay(S.agenda); renderMe(); paint(); drawDyn(); renderRes(); if (document.activeElement !== $("#q")) renderList($("#q").value); }, 20000);

$("#q").addEventListener("input", (e) => select(e.target.value));
$("#q").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { const f = $("#list .item"); if (f && !S.target) pick(f.dataset.q); }
  if (e.key === "Escape") { e.stopPropagation(); if ($("#q").value) pick(""); else $("#q").blur(); }
});
$("#clear").addEventListener("click", (e) => { e.preventDefault(); pick(""); $("#q").focus(); });
$("#list").addEventListener("click", (e) => { const i = e.target.closest(".item"); if (i) pick(i.dataset.q); });
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-act]");
  if (!a) return;
  if (a.dataset.act === "locate") { if (S.status === "denied" || S.status === "unavailable") { S.watch = null; } locate(true); }
  if (a.dataset.act === "center") { S.follow = true; frameMe(); renderMe(); }
});
$("#loc").addEventListener("click", () => locate(true));
const zoomAt = (f, px, py) => {
  const k = kNow(), x = vb[0] + px * k, y = vb[1] + py * k;
  vb = [x - (x - vb[0]) * f, y - (y - vb[1]) * f, vb[2] * f, vb[3] * f];
  apply();
};
const zoomCenter = (f) => { const V = visible(), k = kNow(), x = vb[0] + (V.x + V.w / 2) * k, y = vb[1] + (V.y + V.h / 2) * k; setVB([x - (x - vb[0]) * f, y - (y - vb[1]) * f, vb[2] * f, vb[3] * f]); };
$("#zin").addEventListener("click", () => zoomCenter(0.65));
$("#zout").addEventListener("click", () => zoomCenter(1.5));
$("#zall").addEventListener("click", () => { S.follow = false; renderMe(); frame(allPoints(), 60); });
addEventListener("keydown", (e) => {
  if (e.target.matches("input") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "/") { e.preventDefault(); $("#q").focus(); $("#q").select(); }
  else if (e.key === "Escape" && $("#q").value) pick("");
  else if (e.key === "l" || e.key === "L") locate(true);
  else if (e.key === "+" || e.key === "=") zoomCenter(0.65);
  else if (e.key === "-") zoomCenter(1.5);
  else if (e.key === "0") $("#zall").click();
});

svg.addEventListener("wheel", (e) => {
  e.preventDefault();
  cancelAnimationFrame(anim);
  const r = svg.getBoundingClientRect();
  zoomAt(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * (e.deltaMode ? 0.05 : 0.0022)))), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
const ptrs = new Map();
let drag = null, moved = false, pinch = null;
svg.addEventListener("pointerdown", (e) => {
  svg.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  cancelAnimationFrame(anim);
  if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, vb: vb.slice() }; moved = false; }
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; drag = null; moved = true; }
});
svg.addEventListener("pointermove", (e) => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = svg.getBoundingClientRect();
    zoomAt(pinch.d / d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
    pinch.d = d;
    return;
  }
  if (!drag) return;
  const k = kNow(), dx = (e.clientX - drag.x) * k, dy = (e.clientY - drag.y) * k;
  if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3) { moved = true; svg.classList.add("grab"); if (S.follow) { S.follow = false; renderMe(); } }
  vb = [drag.vb[0] - dx, drag.vb[1] - dy, vb[2], vb[3]];
  apply();
});
const up = (e) => {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (!ptrs.size) {
    svg.classList.remove("grab");
    if (drag && !moved) {
      const t = document.elementFromPoint(e.clientX, e.clientY);
      const p = t && t.closest("[data-q], [data-ref]");
      if (p) pick(p.dataset.q || p.dataset.ref);
    }
    drag = null;
  }
};
svg.addEventListener("pointerup", up);
svg.addEventListener("pointercancel", up);
addEventListener("resize", () => vb && apply());
