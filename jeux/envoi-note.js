// Envoi de la note d'un jeu au professeur : Google Form (fichier « Notes entraînement CACES ») + base Supabase
(function () {
  var FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSejRBhQFCmr4dJ2LnD1WIToEpmIb-2YtmrfCsSR0_1lrRGSPA/formResponse";
  var SUPABASE_URL = "https://tmsnqltjfdbqiuwqxqet.supabase.co";
  var SUPABASE_CLE = "sb_publishable_-paJIjI0fcDc3oFu4SW3yg_8SJOzvKF";
  var debut = Date.now();

  window.demarrerChrono = function () { debut = Date.now(); };

  // jeu = { code: "JEU-RECEPTION", titre: "Jeu – Réception des marchandises" }
  window.envoyerNote = function (jeu, nom, classe, note, points, pointsMax) {
    var zone = document.getElementById("finEnvoi");
    if (zone) { zone.className = "envoi attente"; zone.textContent = "Envoi de ta note au professeur…"; }
    var d = new URLSearchParams();
    d.append("entry.609267388", nom || "(sans nom)");
    d.append("entry.1583235432", classe || "Autre");
    d.append("entry.1448527077", jeu.titre);
    d.append("entry.803834284", note + "/20 (" + points + "/" + pointsMax + " pts)");
    var f = fetch(FORM_URL, { method: "POST", mode: "no-cors", body: d });
    var b = fetch(SUPABASE_URL + "/rest/v1/caces_resultats", {
      method: "POST",
      headers: { "apikey": SUPABASE_CLE, "Content-Type": "application/json", "Prefer": "return=minimal" },
      body: JSON.stringify({ nom_saisi: (nom || "(sans nom)").slice(0, 100), classe_saisie: (classe || "Autre").slice(0, 30),
        sujet_code: jeu.code, note: note, note_sur: 20, duree_secondes: Math.round((Date.now() - debut) / 1000) })
    }).then(function (r) { if (!r.ok) throw new Error("Supabase " + r.status); });
    Promise.allSettled([f, b]).then(function (res) {
      if (!zone) return;
      if (res[0].status === "fulfilled" || res[1].status === "fulfilled") { zone.className = "envoi ok"; zone.textContent = "✓ Ta note a été envoyée à ton professeur."; }
      else { zone.className = "envoi ko"; zone.textContent = "⚠ La note n'a pas pu être envoyée (problème de connexion). Montre cet écran à ton professeur."; }
    });
  };
})();
