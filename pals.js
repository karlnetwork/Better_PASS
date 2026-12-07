/* Better PASS — amis tirés de PASS : participants de chaque cours, cours en commun. */
(() => {
  "use strict";
  if (!/\/eplug\/agenda\/agenda\.asp/i.test(location.pathname) && !window.__nvTestAgenda) return;
  const NV = globalThis.NV, B = globalThis.BP;
  if (!NV || !B) return;
  const api = NV.api;
  const { esc, hm, parseYmd, DAYS, MONTHS_S } = B;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const key = (s) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase().replace(/[\s'-]+/g, " ").trim();
  // « NOM Prénom » tel qu'affiché par PASS (nom en capitales, prénom capitalisé, éventuellement composé)
  const PERSON = /^([A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ'’ -]{1,40})\s+([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’-]+(?:[ -][A-ZÀ-ÖØ-Þ]?[a-zà-öø-ÿ'’-]+){0,3})$/;
  const pretty = (n) => B.prettyName(n);
  const initials = (n) => { const p = pretty(n).split(/\s+/); return (p[0][0] + (p[p.length - 1][0] || "")).toUpperCase(); };

  /* ---------------- participants d'un cours (Eve-Det.asp) ---------------- */
  let cache = null, saveT = 0;
  const loadCache = async () => cache || (cache = (await api.storage.local.get({ partCache2: {} })).partCache2);
  const saveCache = () => {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      const entries = Object.entries(cache).sort((a, b) => b[1].at - a[1].at).slice(0, 400);
      cache = Object.fromEntries(entries);
      api.storage.local.set({ partCache2: cache });
    }, 800);
  };

  /* Le détail (Eve-Det.asp) est un appel parent.MajDet('<table>…</table>') :
     ligne « N Apprenant(s) » = élèves du cours, chacun en lien VisUser(<id>) ; « Formateur(s) » = profs. */
  function extract(html, e) {
    const m = html.match(/MajDet\(\s*(['"])((?:\\[\s\S]|(?!\1)[^\\])*)\1\s*\)/);
    if (m) html = m[2].replace(/\\(['"\\/])/g, "$1").replace(/\\n/g, "\n");
    const doc = new DOMParser().parseFromString(html, "text/html");
    const me = String((NV.agenda.state && NV.agenda.state.C.nomCal) || "").replace(/\D/g, "");
    const people = new Map();
    let found = false;
    for (const tr of doc.querySelectorAll("tr")) {
      const label = (tr.querySelector("b")?.textContent || "").replace(/\u00a0/g, " ");
      if (!/apprenant|participant|[ée]l[èe]ve|inscrit|[ée]tudiant/i.test(label)) continue;
      found = true;
      for (const a of tr.querySelectorAll('a[onclick*="VisUser("]')) {
        const id = (a.getAttribute("onclick").match(/VisUser\((\d+)/) || [])[1];
        const name = a.textContent.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
        if (id && name && id !== me) people.set(id, { id, name });
      }
    }
    if (found) return [...people.values()];
    // secours (autre mise en page) : noms « NOM Prénom » hors profs
    const teachers = new Set((e.people || []).map(key));
    const text = html.replace(/<br\s*\/?>|<\/(td|tr|li|div|p)>/gi, "\n").replace(/<[^>]+>/g, " ");
    const out = new Map();
    for (const chunk of text.split(/[\n,;•·|\t]+/)) {
      const t = chunk.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
      if (PERSON.test(t) && !teachers.has(key(t))) out.set(key(t), { id: "", name: t });
    }
    return [...out.values()];
  }

  async function participants(e) {
    if (!e || !e.id) return [];
    await loadCache();
    const c = cache[e.id];
    if (c && Date.now() - c.at < 3 * 864e5) return c.names;
    const st = NV.agenda.state;
    const html = await NV.pageFetchText(`/Eplug/Agenda/Eve-Det.asp?NumEve=${encodeURIComponent(e.id)}&DatSrc=${encodeURIComponent(e.date || "")}&NomCal=${encodeURIComponent(st.C.nomCal)}`);
    const names = extract(html, e);
    cache[e.id] = { at: Date.now(), names };
    saveCache();
    return names;
  }

  /* ---------------- amis ---------------- */
  const idOf = (p) => (p.id ? "u" + p.id : "n" + key(p.name));
  const getPals = async () => (await api.storage.local.get({ pals: [] })).pals;
  async function togglePal(person) {
    const pals = await getPals();
    const k = idOf(person);
    const next = pals.some((p) => p.key === k) ? pals.filter((p) => p.key !== k) : [...pals, { id: person.id, name: person.name, key: k }];
    await api.storage.local.set({ pals: next });
    return next;
  }

  /* ---------------- tiroir d'un cours : liste des participants ---------------- */
  async function drawerSection(dr, e) {
    const box = NV.el("div", { class: "bp-parts" }, `<div class="bp-parts-h"><b>Participants</b><span data-n>…</span></div><div class="bp-parts-list"><i class="bp-skel"></i><i class="bp-skel" style="width:60%"></i></div>`);
    const anchor = $(".bp-d-rows", dr);
    anchor ? anchor.after(box) : $(".bp-d-body", dr)?.appendChild(box);
    let names;
    try { names = await participants(e); } catch (_) { names = null; }
    if (!dr.isConnected) return;
    if (!names || !names.length) {
      box.querySelector("[data-n]").textContent = "";
      box.querySelector(".bp-parts-list").innerHTML = `<span class="bp-parts-empty">${names ? "PASS n'indique pas de participants pour ce cours." : "Impossible de lire les participants pour l'instant."}</span>`;
      return;
    }
    const draw = async (filter = "") => {
      const pals = new Set((await getPals()).map((p) => p.key));
      const sorted = [...names].sort((a, b) => (pals.has(idOf(b)) - pals.has(idOf(a))) || a.name.localeCompare(b.name));
      const shown = sorted.filter((n) => !filter || key(n.name).includes(key(filter)));
      const nPals = names.filter((n) => pals.has(idOf(n))).length;
      box.querySelector("[data-n]").textContent = `${names.length}${nPals ? ` · dont ${nPals} ami${nPals > 1 ? "s" : ""}` : ""}`;
      box.querySelector(".bp-parts-list").innerHTML =
        (names.length > 12 ? `<input type="text" class="nv-raw bp-parts-q" placeholder="Chercher un nom…" value="${esc(filter)}">` : "") +
        shown.map((n) => { const on = pals.has(idOf(n)); return `<button type="button" class="nv-raw bp-part${on ? " is-pal" : ""}" data-id="${esc(n.id)}" data-name="${esc(n.name)}" title="${on ? "Retirer de mes amis" : "Ajouter à mes amis"}"><span class="bp-av">${esc(initials(n.name))}</span>${esc(pretty(n.name))}<span class="bp-star">${on ? "★" : "☆"}</span></button>`; }).join("") +
        (shown.length ? "" : `<span class="bp-parts-empty">Personne ne correspond.</span>`);
      const q = box.querySelector(".bp-parts-q");
      if (q) { q.addEventListener("input", () => draw(q.value)); if (filter) { q.focus(); q.setSelectionRange(filter.length, filter.length); } }
    };
    box.addEventListener("click", async (ev) => {
      const b = ev.target.closest(".bp-part");
      if (!b) return;
      await togglePal({ id: b.dataset.id, name: b.dataset.name });
      draw(box.querySelector(".bp-parts-q")?.value || "");
      decorate(NV.agenda.state);
    });
    draw();
  }

  /* ---------------- agenda : initiales des amis sur les cours ---------------- */
  let gen = 0;
  async function decorate(state) {
    if (!state || state.mode !== "week") return;
    const pals = await getPals();
    $$(".bp-pals", NV.agenda.root).forEach((n) => n.remove());
    $$(".has-pals", NV.agenda.root).forEach((n) => n.classList.remove("has-pals", "has-pals-more"));
    if (!pals.length) return;
    const my = ++gen;
    const palKeys = new Map(pals.map((p) => [p.key, p.name]));
    const isPal = (x) => palKeys.has(idOf(x)) || palKeys.has("n" + key(x.name));
    for (const n of $$(".bp-ev", NV.agenda.root)) {
      if (my !== gen) return;
      const [di, k] = n.dataset.k.split(":").map(Number);
      const e = state.days[di].events[k];
      let names;
      try { names = await participants(e); } catch (_) { continue; }
      if (my !== gen || !n.isConnected) return;
      const here = names.filter(isPal);
      if (!here.length) continue;
      const tag = NV.el("span", { class: "bp-pals", title: `Avec ${here.map((x) => pretty(x.name)).join(", ")}` },
        `<i>${esc(initials(here[0].name))}</i>` + (here.length > 1 ? `<i class="bp-pals-more">+${here.length - 1}</i>` : ""));
      n.classList.add("has-pals");
      n.classList.toggle("has-pals-more", here.length > 1);
      n.appendChild(tag);
      await new Promise((r) => setTimeout(r, cache[e.id] && Date.now() - cache[e.id].at > 1000 ? 0 : 120)); // on ménage PASS
    }
  }

  /* ---------------- panneau « Amis » : cours en commun ---------------- */
  async function panelSection(dr) {
    const st = NV.agenda.state;
    const pals = await getPals();
    const sec = NV.el("div", { class: "bp-f-sec bp-pals-sec" });
    $(".bp-d-body", dr).appendChild(sec);
    if (!pals.length) {
      sec.innerHTML = `<p class="bp-parts-empty">Aucun ami pour l'instant.</p>`;
      return;
    }
    await loadCache();
    const shared = new Map(pals.map((p) => [p.key, []]));
    if (st && st.mode === "week") for (const d of st.days) for (const e of d.events) {
      const c = cache[e.id];
      if (!c) continue;
      for (const n of c.names) { const k = shared.has(idOf(n)) ? idOf(n) : "n" + key(n.name); if (shared.has(k)) shared.get(k).push({ ...e, d: d.d }); }
    }
    sec.innerHTML = `<label class="bp-f-l">Cette semaine</label><ul class="bp-f-list">` + pals.map((p) => {
      const list = shared.get(p.key).sort((a, b) => a.d - b.d || a.start - b.start);
      const now = new Date();
      const next = list.find((e) => new Date(e.d.getFullYear(), e.d.getMonth(), e.d.getDate(), 0, e.end) > now);
      const live = next && new Date(next.d.getFullYear(), next.d.getMonth(), next.d.getDate(), 0, next.start) <= now;
      const when = next ? (live ? ` · en ce moment : ${esc(next.title)}` : ` · prochain : ${DAYS[next.d.getDay()].toLowerCase()}. ${hm(next.start)}, ${esc(next.title)}`) : "";
      return `<li><span class="bp-f-av">${esc(initials(p.name))}</span><span class="bp-f-n">${esc(pretty(p.name))}<small>${list.length ? `${list.length} cours ensemble${when}` : "aucun cours commun repéré cette semaine"}</small></span><button class="nv-raw bp-btn bp-icon bp-ghost" data-unpal="${esc(p.key)}" title="Retirer">✕</button></li>`;
    }).join("") + `</ul>`;
    sec.addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-unpal]");
      if (!b) return;
      const pals2 = await getPals();
      const p = pals2.find((x) => x.key === b.dataset.unpal);
      if (p) await togglePal(p);
      b.closest("li").remove();
      decorate(NV.agenda.state);
    });
  }

  document.addEventListener("bp-agenda-ready", () => {
    NV.agenda.on("drawer", (dr, e) => { if (e && e.id) drawerSection(dr, e); });
    NV.agenda.on("render", (st) => decorate(st));
  });
  document.addEventListener("bp-friends-panel", (ev) => panelSection(ev.detail));
})();
