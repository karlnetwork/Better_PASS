/* Better PASS — la grande question : FIP ou FISE ? Mauvaise réponse = PASS devient… taquin.
   Rien n'est cassé ni modifié dans les données affichées : on taquine, on ne ment pas. */
(() => {
  "use strict";
  // PASS est un frameset : le cadre principal (le plus grand) affiche la question, le bandeau et les remarques ;
  // les boutons fuient dans tous les cadres.
  const api = typeof browser !== "undefined" ? browser : chrome;
  const $ = (s, r = document) => r.querySelector(s);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  const ready = (fn) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, { once: true }) : fn());
  const OURS = "[data-bp-troll]";
  function leaves(w, out = []) {
    try { if (!(w.document.body && w.document.body.tagName === "FRAMESET")) out.push(w); } catch (_) {}
    let kids = 0;
    try { kids = w.frames.length; } catch (_) {}
    for (let i = 0; i < kids; i++) leaves(w.frames[i], out);
    return out;
  }
  function isMain() {
    try {
      const l = leaves(window.top);
      if (!l.length) return window === window.top;
      return l.reduce((a, b) => (b.innerWidth * b.innerHeight > a.innerWidth * a.innerHeight ? b : a)) === window;
    } catch (_) { return window === window.top; }
  }
  const once = (k, ms) => { try { const t = +sessionStorage.getItem(k) || 0; if (Date.now() - t < ms) return false; sessionStorage.setItem(k, Date.now()); } catch (_) {} return true; };
  let on = false, cleanup = [];
  const AGENDA = /\/eplug\/agenda\/agenda\.asp/i.test(location.pathname) || !!window.__nvTestAgenda;
  /* On attend que la page soit entièrement chargée ; sur l'agenda, que la vraie semaine soit affichée
     (pas la version en cache) et que les animations d'entrée soient finies. */
  function loaded() {
    return new Promise((res) => {
      const t0 = Date.now();
      const ok = () => {
        if (document.readyState !== "complete") return false;
        if (!AGENDA) return true;
        const cal = document.getElementById("bp-cal");
        if (!cal) return Date.now() - t0 > 15000; // ancien agenda ou agenda non reconnu
        return !document.documentElement.classList.contains("nv-agenda-boot") && !cal.matches(".is-stale, .is-loading") && !!cal.querySelector(".bp-body > *");
      };
      const tick = () => (ok() ? setTimeout(res, AGENDA ? 1200 : 600) : setTimeout(tick, 250));
      tick();
    });
  }

  api.storage.local.get({ enabled: true, promo: "" }).then(({ enabled, promo }) => {
    if (!enabled) return;
    loaded().then(() => {
      if (!document.body || document.body.tagName !== "BODY") return;
      if (!promo) { if (AGENDA && once("bp-promo-ask", 4000)) ask(); } else if (promo === "FISE") start();
    });
  }).catch(() => {});
  api.storage.onChanged.addListener((ch) => {
    if (!ch.promo) return;
    if (!document.body || document.body.tagName !== "BODY") return;
    if (ch.promo.newValue === "FISE") start(); else stop();
  });
  const choose = (promo) => api.storage.local.set({ promo });

  /* ---------- La question ---------- */
  function ask() {
    if ($("#bp-promo-ask")) return;
    const m = document.createElement("div");
    m.id = "bp-promo-ask"; m.setAttribute("data-bp-troll", "");
    m.innerHTML = `<div class="bp-pa-card" role="dialog" aria-label="La grande question">
      <div class="bp-pa-k">Question d'installation</div>
      <h2>Quelle est la meilleure promo ?</h2>
      <p>Réponds honnêtement, Better PASS adaptera ton expérience en conséquence.</p>
      <div class="bp-pa-btns"><button type="button" class="nv-raw" data-p="FIP">FIP</button><button type="button" class="nv-raw" data-p="FISE">FISE</button></div>
      <small>Tu pourras changer d'avis plus tard. Enfin… si tu y arrives.</small></div>`;
    m.addEventListener("click", (e) => {
      const b = e.target.closest("[data-p]"); if (!b) return;
      choose(b.dataset.p);
      m.querySelector("h2").textContent = b.dataset.p === "FIP" ? "Excellent choix. 🎓" : "Intéressant… 🙃";
      m.querySelector("p").textContent = b.dataset.p === "FIP" ? "Bonne utilisation de Better PASS !" : "Bonne chance pour la suite.";
      m.querySelector(".bp-pa-btns").remove();
      setTimeout(() => m.remove(), 1400);
    });
    document.body.appendChild(m);
  }

  /* ---------- Mode FISE ---------- */
  function start() {
    if (on) return; on = true;
    document.documentElement.classList.add("bp-fise");
    dodge(); confirmClicks();
    if (isMain()) { banner(); heckle(); fakeLoad(); palette(); }
    if (window === window.top) listen(window, "message", (e) => { if (e.data && e.data.bpFiseDodge) relay(); });
  }
  function stop() {
    if (!on) return; on = false;
    document.documentElement.classList.remove("bp-fise");
    cleanup.forEach((f) => f()); cleanup = [];
    document.querySelectorAll("#bp-fise-bar, #bp-fise-load, #bp-fise-confirm, .bp-fise-toast").forEach((n) => n.remove());
    document.querySelectorAll("[data-bp-dodged]").forEach((n) => { n.style.translate = ""; n.removeAttribute("data-bp-dodged"); });
    if (isMain()) toast("Bienvenue chez les FIP. PASS redevient sage. 🎓");
  }
  const listen = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); cleanup.push(() => t.removeEventListener(ev, fn, o)); };

  // 1. Bandeau permanent avec la porte de sortie
  let dodged = 0;
  function banner() {
    const b = document.createElement("div");
    b.id = "bp-fise-bar"; b.setAttribute("data-bp-troll", "");
    b.innerHTML = `<button type="button" class="nv-raw bp-fb-ico" title="Mode FISE">🙃</button>
      <span class="bp-fb-txt"><b>Mode FISE</b><small>Les boutons sont timides · <span data-n>0</span> esquive<span data-s>s</span></small></span>
      <button type="button" class="nv-raw bp-fb-fip">🎓 Passer en FIP</button>
      <button type="button" class="nv-raw bp-fb-min" title="Réduire" aria-label="Réduire">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg></button>`;
    const mini = (v) => { b.classList.toggle("is-mini", v); try { sessionStorage.setItem("bp-fise-mini", v ? "1" : ""); } catch (_) {} };
    try { if (sessionStorage.getItem("bp-fise-mini")) b.classList.add("is-mini"); } catch (_) {}
    b.querySelector(".bp-fb-fip").addEventListener("click", () => choose("FIP"));
    b.querySelector(".bp-fb-min").addEventListener("click", () => mini(true));
    b.querySelector(".bp-fb-ico").addEventListener("click", () => mini(!b.classList.contains("is-mini")));
    document.body.appendChild(b);
  }
  function countDodge() {
    dodged++;
    const n = document.querySelector("#bp-fise-bar [data-n]");
    if (!n) return;
    n.textContent = dodged;
    n.parentElement.querySelector("[data-s]").textContent = dodged > 1 ? "s" : "";
    const ico = document.querySelector("#bp-fise-bar .bp-fb-ico");
    ico.classList.remove("is-pop"); void ico.offsetWidth; ico.classList.add("is-pop");
  }

  // 2. Les boutons fuient le curseur (3 fois maximum chacun, puis ils se laissent attraper)
  function dodge() {
    const tries = new WeakMap();
    listen(document, "pointerover", (e) => {
      const t = e.target.closest && e.target.closest("button, a[href], [role=button], input[type=submit], input[type=button], .bp-ev, .bp-pill, .bp-btn");
      if (!t || t.closest(OURS)) return;
      const n = tries.get(t) || 0;
      if (n >= 3 || Math.random() < 0.35) return;
      tries.set(t, n + 1);
      if (isMain()) countDodge(); else try { window.top.postMessage({ bpFiseDodge: 1 }, "*"); } catch (_) {}
      const r = t.getBoundingClientRect();
      let dx = pick([-1, 1]) * rand(40, 110), dy = pick([-1, 1]) * rand(20, 60);
      if (r.left + dx < 8 || r.right + dx > innerWidth - 8) dx = -dx;
      if (r.top + dy < 8 || r.bottom + dy > innerHeight - 8) dy = -dy;
      t.setAttribute("data-bp-dodged", "");
      t.style.translate = `${dx}px ${dy}px`;
      clearTimeout(t.__bpBack);
      t.__bpBack = setTimeout(() => { t.style.translate = ""; t.removeAttribute("data-bp-dodged"); }, 2200);
    }, true);
  }

  // 3. « Tu es sûr ? » de temps en temps, avec des boutons qui échangent leur place
  function confirmClicks() {
    let bypass = false;
    listen(document, "click", (e) => {
      if (bypass || !e.isTrusted) return;
      const t = e.target.closest && e.target.closest("button, a[href], .bp-ev, .bp-pill");
      if (!t || t.closest(OURS) || Math.random() > 0.12) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const q = pick(["Un·e FIP aurait déjà cliqué. Tu confirmes ?", "Ce clic est-il vraiment nécessaire ?", "As-tu bien réfléchi à ce clic ?", "Clic détecté. Niveau de confiance : FISE. Continuer ?"]);
      const m = document.createElement("div");
      m.id = "bp-fise-confirm"; m.setAttribute("data-bp-troll", "");
      m.innerHTML = `<div class="bp-fc-card"><p>${q}</p><div class="bp-fc-btns"><button type="button" class="nv-raw" data-a="no">Non</button><button type="button" class="nv-raw" data-a="yes">Oui, sûr</button></div></div>`;
      let swapped = false;
      m.querySelector('[data-a="yes"]').addEventListener("pointerenter", (ev) => {
        if (swapped) return; swapped = true;
        const box = m.querySelector(".bp-fc-btns"); box.append(box.firstElementChild);
      });
      m.addEventListener("click", (ev) => {
        const a = ev.target.closest("[data-a]"); if (!a) return;
        m.remove();
        if (a.dataset.a === "yes") { bypass = true; t.click(); bypass = false; }
      });
      document.body.appendChild(m);
    }, true);
  }

  // 4. Petites remarques régulières
  function heckle() {
    const lines = ["Rappel : il n'est jamais trop tard pour passer FIP.", "Un FIP aurait déjà fini sa semaine.", "Astuce : les boutons fuient moins chez les FIP.", "Statistique fictive : 98 % des boutons préfèrent les FIP.", "Tu peux changer d'avis en bas de l'écran. Juste comme ça.", "Ton agenda est correct. Ton choix de promo, moins."];
    const id = setInterval(() => { if (!document.hidden) toast(pick(lines)); }, rand(70, 140) * 1000);
    cleanup.push(() => clearInterval(id));
    setTimeout(() => on && toast(pick(lines)), 6000);
  }

  // 5. Faux chargement, une page sur trois
  function fakeLoad() {
    if (Math.random() > 0.34) return;
    const l = document.createElement("div");
    l.id = "bp-fise-load"; l.setAttribute("data-bp-troll", "");
    l.innerHTML = `<div><p>${pick(["Chargement de la motivation FISE", "Recherche d'un argument pour la FISE", "Téléchargement de l'humilité", "Calcul de ton retard sur les FIP"])}…</p><i><b></b></i></div>`;
    document.body.appendChild(l);
    setTimeout(() => l.classList.add("is-done"), 1500);
    setTimeout(() => l.remove(), 1900);
  }

  // 6. La palette ⌘K a son avis
  function palette() {
    const mo = new MutationObserver(() => { const i = $("#nv-palette input"); if (i && !i.dataset.bpFise) { i.dataset.bpFise = "1"; i.placeholder = "Chercher… (essaie « passer en FIP »)"; } });
    mo.observe(document.body, { childList: true, subtree: true });
    cleanup.push(() => mo.disconnect());
  }

  // les esquives des autres cadres remontent au cadre principal
  function relay() {
    for (const w of leaves(window)) { try { if (w.document.getElementById("bp-fise-bar")) { w.postMessage({ bpFiseCount: 1 }, "*"); return; } } catch (_) {} }
  }
  window.addEventListener("message", (e) => { if (e.data && e.data.bpFiseCount && on) countDodge(); });

  function toast(text) {
    document.querySelectorAll(".bp-fise-toast").forEach((n) => n.remove());
    const t = document.createElement("div");
    t.className = "bp-fise-toast"; t.setAttribute("data-bp-troll", ""); t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add("is-out"), 4200);
    setTimeout(() => t.remove(), 4700);
  }
})();
