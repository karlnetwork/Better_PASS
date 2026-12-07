/* Better PASS — page « Mes résultats » */
const api = typeof browser !== "undefined" ? browser : chrome;
const B = globalThis.BP;
const esc = B.esc;
const $ = (s) => document.querySelector(s);

const GRADE_COLOR = { A: "#2f9a72", B: "#5aa469", C: "#b39a3e", D: "#e3a33b", E: "#e0794f", FX: "#d1495b", F: "#d1495b" };
const num = (x) => (x == null || x === "" ? null : Number(x));

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `il y a ${h} h` : `le ${new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
}

function status(u) {
  const v = (u.valide || "").toLowerCase();
  if (u.rattrapage) return ["rat", "Rattrapage"];
  if (/non\s*valid|ajourn|échec|echec/.test(v)) return ["ko", "Non validée"];
  if (/^valid|acquis/.test(v)) return ["ok", "Validée"];
  return ["", u.valide || "En cours"];
}

function radarSVG(items) {
  // heuristique : libellé = 1er champ texte, valeur = 1er champ numérique
  const pts = items.map((it) => {
    const label = Object.values(it).find((v) => typeof v === "string" && isNaN(Number(v))) || "";
    const value = Object.values(it).map(Number).find((v) => !isNaN(v)) || 0;
    return { label, value };
  }).filter((p) => p.label);
  if (pts.length < 3) return "";
  const max = Math.max(4, ...pts.map((p) => p.value));
  const R = 120, C = 160, n = pts.length;
  const at = (i, r) => [C + r * Math.sin((2 * Math.PI * i) / n), C - r * Math.cos((2 * Math.PI * i) / n)];
  const ring = (f) => pts.map((_, i) => at(i, R * f).join(",")).join(" ");
  return `<svg viewBox="0 0 320 320">
    ${[0.25, 0.5, 0.75, 1].map((f) => `<polygon class="web" points="${ring(f)}"/>`).join("")}
    ${pts.map((_, i) => `<line class="axis" x1="${C}" y1="${C}" x2="${at(i, R)[0]}" y2="${at(i, R)[1]}"/>`).join("")}
    <polygon class="area" points="${pts.map((p, i) => at(i, (R * p.value) / max).join(",")).join(" ")}"/>
    ${pts.map((p, i) => { const [x, y] = at(i, R + 16); return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${i + 1}</text>`; }).join("")}
  </svg><div class="legend">${pts.map((p, i) => `<div><b>${i + 1}.</b> ${esc(p.label)} · ${p.value}</div>`).join("")}</div>`;
}

function render({ results }) {
  const main = $("#main");
  if (!results) {
    main.innerHTML = `<div class="card empty"><h3>Pas encore de résultats</h3>Clique sur « Actualiser » : Better PASS ouvre ton tableau de bord IMT Atlantique en arrière-plan, lit tes grades, puis le referme.<br>Si tu n'y es pas connecté, il faudra te connecter une fois.<br><button class="btn accent" id="first">Récupérer mes résultats</button></div>`;
    $("#first").addEventListener("click", refresh);
    return;
  }
  $("#sub").textContent = `Grades et crédits ECTS · mis à jour ${ago(results.at)}`;
  const ue = results.ue || [];
  const got = num(results.credits.credits_obtenus) || 0, tried = num(results.credits.credits_tentes) || 0;
  const presented = ue.reduce((a, u) => a + (num(u.credit_presente) || 0), 0);
  const target = Math.max(tried, presented, 30);
  const validated = ue.filter((u) => status(u)[0] === "ok").length;
  const graded = ue.filter((u) => u.grade || u.grade_calcule);
  const pts = { A: 4, B: 3, C: 2, D: 1, E: 0.5, FX: 0, F: 0 };
  const avg = graded.length ? graded.reduce((a, u) => a + (pts[(u.grade || u.grade_calcule).toUpperCase()] ?? 0), 0) / graded.length : null;
  const avgLetter = avg == null ? "—" : avg >= 3.5 ? "A" : avg >= 2.5 ? "B" : avg >= 1.5 ? "C" : avg >= 0.75 ? "D" : "E";
  const circ = 2 * Math.PI * 40;

  const bySem = {};
  for (const u of ue) (bySem[u.semestre || "Autres"] ||= []).push(u);

  main.innerHTML = `
    <div class="stats">
      <div class="card ring">
        <svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="40"/><circle class="fg" cx="50" cy="50" r="40" stroke-dasharray="${circ}" stroke-dashoffset="${circ}" data-p="${target ? got / target : 0}"/></svg>
        <div><div class="k">Crédits ECTS obtenus</div><div class="v">${got}<small>/ ${tried || "—"} tentés</small></div><div class="s">${tried ? `${Math.round((got / tried) * 100)} % de réussite` : "Semestre en cours"}</div></div>
      </div>
      <div class="card"><div class="k">UE validées</div><div class="v">${validated}<small>/ ${ue.length}</small></div><div class="bar"><i data-w="${ue.length ? (validated / ue.length) * 100 : 0}"></i></div></div>
      <div class="card"><div class="k">Grade moyen</div><div class="v" style="${avg != null ? `color:${GRADE_COLOR[avgLetter]}` : ""}">${avgLetter}</div><div class="s">${graded.length ? `sur ${graded.length} UE notée${graded.length > 1 ? "s" : ""}` : "Aucun grade publié pour l'instant"}</div></div>
    </div>
    ${Object.entries(bySem).map(([sem, list]) => `
      <section><h2>${esc(sem)} <span>${list.filter((u) => status(u)[0] === "ok").length}/${list.length} UE validées</span></h2>
        <div class="list">${list.map((u, i) => {
          const g = (u.grade || u.grade_calcule || "").toUpperCase();
          const [cls, lab] = status(u);
          return `<div class="row" style="animation-delay:${i * 35}ms">
            <div class="grade${g ? "" : " none"}" style="${g ? `--g:${GRADE_COLOR[g] || "var(--muted)"}` : ""}">${g || "·"}</div>
            <div class="n"><b>${esc(u.nom)}</b><span>${esc(u.code || "")}</span></div>
            <span class="pill ${cls}">${esc(lab)}</span>
            <span class="cr">${num(u.credit_calcule) ?? "–"}<small> / ${num(u.credit_presente) ?? "–"} ECTS</small></span>
          </div>`;
        }).join("")}</div>
      </section>`).join("")}
    ${(results.radar || []).length >= 3 ? `<section><h2>Compétences</h2><div class="card radar">${radarSVG(results.radar)}</div></section>` : ""}`;
  requestAnimationFrame(() => {
    const fg = document.querySelector(".ring .fg");
    if (fg) fg.style.strokeDashoffset = String(circ * (1 - Math.min(1, Number(fg.dataset.p))));
    const bar = document.querySelector(".bar i");
    if (bar) bar.style.width = bar.dataset.w + "%";
  });
}

async function refresh() {
  const btn = $("#refresh");
  btn.disabled = true;
  btn.querySelector("svg").classList.add("spin");
  btn.querySelector("span").textContent = "Lecture du hub…";
  const r = await api.runtime.sendMessage({ type: "bp-refresh-results" }).catch((e) => ({ ok: false, reason: String(e) }));
  btn.disabled = false;
  btn.querySelector("svg").classList.remove("spin");
  btn.querySelector("span").textContent = r && r.ok ? "À jour ✓" : r && r.reason === "not-logged" ? "Connecte-toi au hub" : "Réessayer";
  if (r && r.reason === "not-logged") api.tabs?.create?.({ url: "https://hub.imt-atlantique.fr/comp2/" });
  setTimeout(() => (btn.querySelector("span").textContent = "Actualiser"), 3000);
}

api.storage.local.get("results").then(render);
api.storage.onChanged.addListener((ch) => { if (ch.results) render({ results: ch.results.newValue }); });
$("#refresh").addEventListener("click", refresh);
