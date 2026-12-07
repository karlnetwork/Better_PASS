/* Better PASS — page de réglages */
const api = typeof browser !== "undefined" ? browser : chrome;
const DEFAULTS = {
  enabled: true, animations: true, dark: false, autoSso: true, bgSync: true,
  notifyChanges: true, notifyReminders: true, reminderMin: 10, badge: true,
  emailHook: "", emailSecret: "", emailChanges: true, emailWeekly: true,
};
const $ = (s) => document.querySelector(s);

const script = (secret) => `// Better PASS : relais e-mail personnel (n'envoie qu'à toi)
const SECRET = "${secret}";

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return reponse("refusé : clé secrète différente");
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      subject: d.subject,
      htmlBody: d.html,
      name: "Better PASS",
    });
    return reponse("ok");
  } catch (err) {
    return reponse("erreur : " + err.message);
  }
}

// À lancer une fois depuis l'éditeur (bouton ▶ Exécuter) pour autoriser l'envoi d'e-mails
function autoriser() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "Better PASS · autorisation OK", "Le relais e-mail est autorisé.");
}

function reponse(t) {
  return ContentService.createTextOutput(t);
}`;

const DIAG = {
  "no-hook": "Colle d'abord l'URL de ton script, puis réessaie.",
  network: "Impossible de joindre Google. Vérifie ta connexion, puis réessaie.",
  secret: "Le script refuse la clé secrète : recopie le code ci-dessus en entier dans Apps Script, puis redéploie (Déployer → Gérer les déploiements → crayon → Nouvelle version).",
  access: "Google demande une connexion : dans le déploiement, mets « Accès : Tout le monde » (pas « Tout le monde avec un compte Google »), puis copie la nouvelle URL.",
  nofunction: "Le script déployé ne contient pas doPost : colle le code, enregistre, puis crée un nouveau déploiement.",
  auth: "Le script n'a pas encore le droit d'envoyer des e-mails : dans l'éditeur Apps Script, choisis la fonction « autoriser » et clique sur ▶ Exécuter, accepte, puis réessaie.",
  script: "Le script a renvoyé une erreur : ",
  unknown: "Réponse inattendue de Google : ",
};
function report(r, okText) {
  if (r && r.ok) return status(okText, true);
  const code = (r && r.code) || "unknown";
  status((DIAG[code] || DIAG.unknown) + (["script", "unknown"].includes(code) && r.detail ? r.detail : ""));
}
async function saveHook() {
  const v = $("#hook").value.trim();
  if (!/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(v)) { status("L'URL doit ressembler à https://script.google.com/macros/s/…/exec"); return false; }
  await api.storage.local.set({ emailHook: v });
  return true;
}

function status(text, ok) { const s = $("#status"); s.textContent = text; s.classList.toggle("ok", !!ok); }

api.storage.local.get(DEFAULTS).then(async (s) => {
  if (!s.emailSecret) {
    s.emailSecret = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 28);
    await api.storage.local.set({ emailSecret: s.emailSecret });
  }
  document.querySelectorAll("[data-k]").forEach((el) => {
    const k = el.dataset.k;
    if (el.type === "checkbox") { el.checked = !!s[k]; el.addEventListener("change", () => api.storage.local.set({ [k]: el.checked })); }
    else { el.value = String(s[k]); el.addEventListener("change", () => api.storage.local.set({ [k]: Number(el.value) })); }
  });
  $("#code code").textContent = script(s.emailSecret);
  $("#hook").value = s.emailHook;
});

$("#copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("#code code").textContent);
  $("#copy").textContent = "Copié ✓";
  setTimeout(() => ($("#copy").textContent = "Copier"), 1600);
});
$("#save").addEventListener("click", async () => {
  const v = $("#hook").value.trim();
  if (v && !/^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(v)) return status("L'URL doit ressembler à https://script.google.com/macros/s/…/exec");
  await api.storage.local.set({ emailHook: v });
  status(v ? "Enregistré. Envoie-toi un e-mail de test pour vérifier." : "Relais e-mail désactivé.", true);
});
$("#test").addEventListener("click", async () => {
  if (!(await saveHook())) return;
  status("Envoi en cours…");
  report(await api.runtime.sendMessage({ type: "bp-test-email" }), "✓ E-mail envoyé. Regarde ta boîte (et les spams la première fois).");
});
$("#weekly").addEventListener("click", async () => {
  if (!(await saveHook())) return;
  status("Envoi en cours…");
  report(await api.runtime.sendMessage({ type: "bp-test-weekly" }), "✓ Récap de la semaine envoyé.");
});

api.storage.local.get({ promo: "" }).then(({ promo }) => {
  const sel = $("#promo");
  sel.value = promo;
  sel.addEventListener("change", () => api.storage.local.set({ promo: sel.value }));
});
