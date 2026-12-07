/* Better PASS — page « choisis ton établissement » de l'IMT : on choisit IMT Atlantique tout seul
   quand la demande vient du hub ou de PASS (même réglage que la connexion SSO express). */
(() => {
  "use strict";
  const api = typeof browser !== "undefined" ? browser : chrome;
  const ret = decodeURIComponent(new URLSearchParams(location.search).get("return") || "");
  if (!/hub\.imt-atlantique\.fr|pass\.imt-atlantique\.fr/.test(ret)) return;
  api.storage.local.get({ enabled: true, autoSso: true }).then((s) => {
    if (!s.enabled || !s.autoSso) return;
    const last = Number(sessionStorage.getItem("bp-wayf-at") || 0);
    if (Date.now() - last < 30000) return; // pas de boucle si quelque chose échoue
    const btn = document.querySelector('button[name="user_idp"][value="https://idp.imt-atlantique.fr/idp/shibboleth"]');
    if (!btn) return;
    sessionStorage.setItem("bp-wayf-at", String(Date.now()));
    btn.click();
  });
})();
