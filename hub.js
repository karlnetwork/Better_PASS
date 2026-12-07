/* Better PASS — hub.imt-atlantique.fr (tableau de bord compétences) :
   on récupère les résultats via le client HTTP de l'application elle-même (sa session, son jeton),
   puis on les range dans l'extension pour la page « Mes résultats ». */
(() => {
  "use strict";
  const api = typeof browser !== "undefined" ? browser : chrome;
  if (!/^\/comp2\//.test(location.pathname)) return;

  const page = window.wrappedJSObject || window;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function appClient() {
    for (let i = 0; i < 60; i++) {
      const el = document.querySelector("[data-v-app], #q-app");
      const app = el && (el.wrappedJSObject || el).__vue_app__;
      const gp = app && app.config && app.config.globalProperties;
      const store = gp && gp.$pinia && gp.$pinia._s && gp.$pinia._s.get("default");
      if (gp && gp.$axios && store && store.token) return { gp, store };
      await sleep(500);
    }
    return null;
  }

  // Les objets renvoyés vivent dans la page : on les sérialise côté page puis on les relit ici.
  const toPlain = (x) => JSON.parse(page.JSON.stringify(x));

  async function sync() {
    const c = await appClient();
    if (!c) return { ok: false, reason: "not-logged" };
    const user = toPlain(c.store.user || {});
    const id = (location.pathname.match(/etudiant\/(\d+)/) || [])[1] || user.etudiant_id || user.id;
    if (!id) return { ok: false, reason: "no-id" };
    const get = async (p) => {
      let r;
      try { r = await c.gp.$axios.get(`${location.origin}/comp2/back/api/${p}`); }
      catch (e) {
        const st = e && e.response ? e.response.status : 0;
        throw new Error(st === 401 || st === 419 || st === 0 ? "session" : "http-" + st);
      }
      const d = toPlain(r.data);
      return d && "data" in d ? d.data : d;
    };
    const [ue, credits, radar, compUe] = await Promise.all([
      get(`resultat_ue/${id}`), get(`etudiant_credit/${id}`),
      get(`competence_radar/${id}`).catch(() => []), get(`competence_ue?id=${id}`).catch(() => []),
    ]);
    const results = { at: Date.now(), ue: ue || [], credits: credits || {}, radar: radar || [], compUe: compUe || [] };
    await api.storage.local.set({ results });
    return { ok: true, count: results.ue.length };
  }

  // Session du hub expirée (cas fréquent le matin) : on relance la connexion une fois, puis on réessaie.
  const relogin = () => {
    const last = Number(sessionStorage.getItem("bp-hub-relogin") || 0);
    if (Date.now() - last < 120000) return false;
    sessionStorage.setItem("bp-hub-relogin", String(Date.now()));
    location.href = `${location.origin}/Shibboleth.sso/Login?target=${encodeURIComponent(location.href)}`;
    return true;
  };
  sync().catch((e) => ({ ok: false, reason: e && e.message ? e.message : "erreur" })).then((r) => {
    if (!r.ok && r.reason === "session" && relogin()) return; // la page va se recharger connectée
    if (!r.ok && r.reason === "session") r.reason = "not-logged";
    api.runtime.sendMessage({ type: "bp-results-synced", ...r }).catch(() => {});
  });
})();
