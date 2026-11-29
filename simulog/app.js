/* SimuLog — WMS pédagogique (Bac Pro Métiers de la logistique)
   Données enregistrées dans le navigateur (localStorage) de chaque poste. */
"use strict";
const CLE = "simulog-v1";
let S = null;               // état de l'entrepôt
let OP = null;              // opérateur connecté
let FLASH = null;           // message à afficher après rendu
const $ = function(id){ return document.getElementById(id); };
const esc = function(s){ return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); };
const norm = function(s){ return String(s || "").trim().toUpperCase(); };
const maintenant = function(){ const d = new Date(); return d.toLocaleDateString("fr-FR")+" "+d.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"}); };

/* ================= Stockage ================= */
function charger(){
  try { const t = localStorage.getItem(CLE); S = t ? JSON.parse(t) : null; } catch(e){ S = null; }
  if (!S) { S = donneesDemo(); sauver(); }
  try { const o = sessionStorage.getItem("simulog-op"); OP = o ? JSON.parse(o) : null; } catch(e){ OP = null; }
}
function sauver(){ try { localStorage.setItem(CLE, JSON.stringify(S)); } catch(e){ alert("Impossible d'enregistrer les données sur ce poste."); } }
function numero(prefixe){ S.compteurs[prefixe] = (S.compteurs[prefixe] || 0) + 1; return prefixe+"-"+String(S.compteurs[prefixe]).padStart(4,"0"); }
function flash(type, texte){ FLASH = { type:type, texte:texte }; }

/* ================= Accès aux données ================= */
function article(code){ code = norm(code); return S.articles.find(function(a){ return norm(a.code) === code; }); }
function emplacement(adr){ adr = norm(adr); return S.emplacements.find(function(e){ return norm(e.adr) === adr; }); }
function desArt(code){ const a = article(code); return a ? a.des : "(article inconnu)"; }
function stockArticle(code, avecQuais){
  return S.stock.filter(function(l){ return l.art === code && l.qte > 0 && (avecQuais || emplacement(l.adr) && emplacement(l.adr).type === "stock"); })
                .reduce(function(s,l){ return s + l.qte; }, 0);
}
function lignesA(adr){ return S.stock.filter(function(l){ return l.adr === adr && l.qte > 0; }); }
function ordreAdr(a, b){
  const ea = emplacement(a) || {}, eb = emplacement(b) || {};
  if (ea.type !== eb.type) return ea.type === "stock" ? -1 : 1;
  if (ea.allee !== eb.allee) return (ea.allee || "") < (eb.allee || "") ? -1 : 1;
  if (ea.travee !== eb.travee) return ea.travee - eb.travee;
  if (ea.niveau !== eb.niveau) return ea.niveau - eb.niveau;
  return (ea.position || 0) - (eb.position || 0);
}
function mouvement(type, art, de, vers, qte, ref, lot){
  S.mouvements.unshift({ id:numero("MVT"), date:maintenant(), type:type, art:art, de:de || "", vers:vers || "", qte:qte, ref:ref || "", lot:lot || "", op:OP ? OP.nom+" ("+OP.groupe+")" : "?" });
  if (S.mouvements.length > 3000) S.mouvements.length = 3000;
}
// Ajoute une quantité à un emplacement
function ajouterStock(art, adr, qte, lot, dlc){
  if (qte <= 0) return;
  let l = S.stock.find(function(x){ return x.art === art && x.adr === adr && (x.lot || "") === (lot || ""); });
  if (l) l.qte += qte; else S.stock.push({ art:art, adr:adr, qte:qte, lot:lot || "", dlc:dlc || "" });
}
// Retire une quantité d'un emplacement (FEFO si plusieurs lots). Renvoie les lots retirés.
function retirerStock(art, adr, qte, lot){
  let reste = qte; const pris = [];
  S.stock.filter(function(x){ return x.art === art && x.adr === adr && x.qte > 0 && (!lot || x.lot === lot); })
    .sort(function(a,b){ return (a.dlc || "9999") < (b.dlc || "9999") ? -1 : 1; })
    .forEach(function(x){ if (reste <= 0) return; const q = Math.min(x.qte, reste); x.qte -= q; reste -= q; pris.push({ lot:x.lot, dlc:x.dlc, qte:q }); });
  S.stock = S.stock.filter(function(x){ return x.qte > 0; });
  return pris;
}
function transferer(art, de, vers, qte, lot){
  const pris = retirerStock(art, de, qte, lot);
  pris.forEach(function(p){ ajouterStock(art, vers, p.qte, p.lot, p.dlc); });
  return pris.reduce(function(s,p){ return s + p.qte; }, 0);
}
function dispoA(art, adr){ return S.stock.filter(function(l){ return l.art === art && l.adr === adr; }).reduce(function(s,l){ return s + l.qte; }, 0); }

/* Emplacement proposé pour un rangement : là où l'article est déjà, sinon vide selon la classe ABC */
function proposerEmplacement(art){
  const a = article(art) || { abc:"B" };
  const deja = S.stock.filter(function(l){ const e = emplacement(l.adr); return l.art === art && e && e.type === "stock"; }).map(function(l){ return l.adr; });
  if (deja.length) return deja.sort(ordreAdr)[0];
  const occupes = {}; S.stock.forEach(function(l){ occupes[l.adr] = true; });
  S.rangements.filter(function(r){ return r.statut === "a_faire"; }).forEach(function(r){ occupes[r.proposition] = true; });
  const vides = S.emplacements.filter(function(e){ return e.type === "stock" && !occupes[e.adr]; });
  const niv = vides.map(function(e){ return e.niveau; }); const max = Math.max.apply(null, niv.concat([0]));
  const cible = vides.filter(function(e){
    if (a.abc === "A") return e.niveau <= Math.max(1, Math.floor(max/3));
    if (a.abc === "C") return e.niveau >= Math.ceil(2*max/3);
    return true;
  });
  const liste = (cible.length ? cible : vides).map(function(e){ return e.adr; }).sort(ordreAdr);
  return liste[0] || "";
}

/* ================= Navigation ================= */
const MENU = [
  { sep:"Pilotage" },
  { id:"tableau", t:"📊 Tableau de bord" },
  { sep:"Flux entrants" },
  { id:"receptions", t:"🚚 Réception", nb:function(){ return S.receptions.filter(function(r){ return r.statut === "attendue"; }).length; } },
  { id:"rangement", t:"📥 Mise en stock", nb:function(){ return S.rangements.filter(function(r){ return r.statut === "a_faire"; }).length; } },
  { sep:"Stock" },
  { id:"stock", t:"📦 Stock" },
  { id:"plan", t:"🗺️ Plan de l'entrepôt" },
  { id:"inventaire", t:"🔢 Inventaire" },
  { id:"mouvements", t:"🧾 Mouvements" },
  { sep:"Flux sortants" },
  { id:"commandes", t:"🛒 Préparation", nb:function(){ return S.commandes.filter(function(c){ return c.statut === "a_preparer" || c.statut === "en_preparation"; }).length; } },
  { id:"expedition", t:"🚛 Expédition", nb:function(){ return S.commandes.filter(function(c){ return c.statut === "preparee"; }).length; } },
  { sep:"Outils" },
  { id:"etiquettes", t:"🏷️ Étiquettes" },
  { id:"prof", t:"🔒 Espace professeur" }
];
function routeur(){
  if (!OP) return ecranConnexion();
  const h = (location.hash || "#tableau").slice(1).split("/");
  const vue = VUES[h[0]] ? h[0] : "tableau";
  $("menu").innerHTML = MENU.map(function(m){
    if (m.sep) return "<div class='sep'>"+m.sep+"</div>";
    const n = m.nb ? m.nb() : 0;
    return "<a href='#"+m.id+"' class='"+(m.id === vue ? "actif" : "")+"'><span>"+m.t+"</span>"+(n ? "<span class='nb'>"+n+"</span>" : "")+"</a>";
  }).join("");
  $("nom-site").textContent = S.config.nom;
  $("zone-op").innerHTML = "👷 "+esc(OP.nom)+" · "+esc(OP.groupe)+" <button onclick='deconnexion()'>Changer</button>";
  let html = VUES[vue](h[1], h[2]);
  if (FLASH) { html = "<div class='msg "+FLASH.type+"'>"+esc(FLASH.texte)+"</div>" + html; FLASH = null; }
  $("vue").innerHTML = html;
  const f = document.querySelector("[data-focus]"); if (f) f.focus();
  if (window.apresRendu) { const fn = window.apresRendu; window.apresRendu = null; fn(); }
}
window.addEventListener("hashchange", routeur);
function aller(h){ if (location.hash === "#"+h) routeur(); else location.hash = h; }

function ecranConnexion(){
  $("menu").innerHTML = ""; $("zone-op").innerHTML = ""; $("nom-site").textContent = S.config.nom;
  $("vue").innerHTML = "<div class='carte login'><h1>Connexion opérateur</h1><p class='aide'>Chaque opération est enregistrée à ton nom dans le journal des mouvements (traçabilité).</p>"+
    "<label>Prénom et initiale du nom</label><input id='lg-nom' style='width:100%' placeholder='Ex. : Inès B.' data-focus>"+
    "<label>Groupe / équipe</label><input id='lg-grp' style='width:100%' placeholder='Ex. : 1MLOG – Équipe réception'>"+
    "<div class='ligne-btn'><button class='btn' onclick='connexion()'>Entrer dans SimuLog</button></div></div>";
  $("lg-nom").focus();
  $("lg-grp").addEventListener("keydown", function(e){ if (e.key === "Enter") connexion(); });
}
function connexion(){
  const n = $("lg-nom").value.trim(), g = $("lg-grp").value.trim();
  if (n.length < 2 || !g) { alert("Indique ton nom et ton groupe."); return; }
  OP = { nom:n, groupe:g }; sessionStorage.setItem("simulog-op", JSON.stringify(OP)); routeur();
}
function deconnexion(){ OP = null; sessionStorage.removeItem("simulog-op"); sessionStorage.removeItem("simulog-prof"); routeur(); }

/* Champ de scan : douchette (code + Entrée) ou saisie clavier */
function champScan(id, label, action, focus){
  return "<div class='scan'><span class='ico'>📷</span><div><label for='"+id+"' style='margin:0 0 4px'>"+label+"</label>"+
    "<input id='"+id+"' autocomplete='off' "+(focus ? "data-focus" : "")+" onkeydown=\"if(event.key==='Enter'){"+action+"}\"></div>"+
    "<button class='btn mini' onclick=\""+action+"\">Valider</button>"+
    "<button class='btn orange mini' title='Scanner avec la caméra' onclick=\"scanCamera('"+id+"')\">📷 Caméra</button></div>";
}
/* Scan par la caméra (téléphone, tablette) */
let CAMERA = null;
function scanCamera(cible){
  if (typeof Html5Qrcode === "undefined") { alert("Le module caméra n'est pas chargé."); return; }
  let fond = $("cam-fond");
  if (!fond) {
    fond = document.createElement("div"); fond.id = "cam-fond";
    fond.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:1000;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px";
    fond.innerHTML = "<div style='color:#fff;font-weight:bold;margin-bottom:10px'>Vise le code-barres</div><div id='cam-lecteur' style='width:100%;max-width:480px;background:#000;border-radius:8px;overflow:hidden'></div><div id='cam-msg' style='color:#fff;margin:10px;text-align:center'></div><button class='btn rouge' onclick='fermerCamera()'>Fermer</button>";
    document.body.appendChild(fond);
  }
  fond.style.display = "flex"; $("cam-msg").textContent = "";
  const F = Html5QrcodeSupportedFormats;
  CAMERA = new Html5Qrcode("cam-lecteur", { formatsToSupport:[F.CODE_128, F.CODE_39, F.EAN_13, F.EAN_8, F.QR_CODE], useBarCodeDetectorIfSupported:true, verbose:false });
  CAMERA.start({ facingMode:"environment" }, { fps:10, qrbox:function(w, h){ return { width:Math.floor(w*0.85), height:Math.floor(Math.min(h, w)*0.4) }; } },
    function(texte){
      if (navigator.vibrate) navigator.vibrate(80);
      fermerCamera().then(function(){
        const champ = $(cible); if (!champ) return;
        champ.value = texte;
        champ.dispatchEvent(new KeyboardEvent("keydown", { key:"Enter", bubbles:true }));
      });
    }, function(){}
  ).catch(function(e){
    $("cam-msg").textContent = "Caméra inaccessible : autorise l'accès à la caméra dans le navigateur (le site doit être ouvert en https). "+(e && e.message ? e.message : "");
  });
}
function fermerCamera(){
  const fond = $("cam-fond"); if (fond) fond.style.display = "none";
  if (CAMERA) { const c = CAMERA; CAMERA = null; return c.stop().then(function(){ c.clear(); }).catch(function(){}); }
  return Promise.resolve();
}
function statut(s){
  const lib = { attendue:"Attendue", a_ranger:"À ranger", cloturee:"Clôturée", a_preparer:"À préparer", en_preparation:"En préparation", preparee:"Préparée", expediee:"Expédiée", comptage:"Comptage", ecarts:"Écarts à analyser", validee:"Validée", a_faire:"À faire", fait:"Fait", urgente:"Urgente" };
  return "<span class='statut s-"+s+"'>"+(lib[s] || s)+"</span>";
}
function optionsListe(liste, sel){ return liste.map(function(x){ return "<option"+(x === sel ? " selected" : "")+">"+esc(x)+"</option>"; }).join(""); }
function imprimer(){ window.print(); }

/* ================= Vues ================= */
const VUES = {};

/* ---------- Tableau de bord ---------- */
VUES.tableau = function(){
  const enStock = S.articles.filter(function(a){ return stockArticle(a.code) > 0; }).length;
  const totalU = S.stock.filter(function(l){ const e = emplacement(l.adr); return e && e.type === "stock"; }).reduce(function(s,l){ return s + l.qte; }, 0);
  const alertes = S.articles.filter(function(a){ return stockArticle(a.code) <= (a.secu || 0); });
  const exp = S.commandes.filter(function(c){ return c.statut === "expediee"; });
  const completes = exp.filter(function(c){ return c.lignes.every(function(l){ return (l.prel || 0) >= l.qte; }); }).length;
  const taux = exp.length ? Math.round(completes / exp.length * 100) : null;
  const occ = {}; S.stock.forEach(function(l){ occ[l.adr] = 1; });
  const nbEmp = S.emplacements.filter(function(e){ return e.type === "stock"; }).length;
  const nbOcc = S.emplacements.filter(function(e){ return e.type === "stock" && occ[e.adr]; }).length;
  const quaiRec = lignesA("QUAI-REC").reduce(function(s,l){ return s+l.qte; }, 0);
  const quar = lignesA("QUARANTAINE").reduce(function(s,l){ return s+l.qte; }, 0);
  let h = "<h1>Tableau de bord</h1><div class='kpis'>"+
    kpi(S.receptions.filter(function(r){ return r.statut === "attendue"; }).length, "Réceptions attendues")+
    kpi(S.rangements.filter(function(r){ return r.statut === "a_faire"; }).length, "Rangements à faire")+
    kpi(S.commandes.filter(function(c){ return c.statut === "a_preparer" || c.statut === "en_preparation"; }).length, "Commandes à préparer")+
    kpi(S.commandes.filter(function(c){ return c.statut === "preparee"; }).length, "Commandes à expédier")+
    kpi(totalU, "Unités en stock")+
    kpi(enStock+" / "+S.articles.length, "Références en stock")+
    kpi(nbEmp ? Math.round(nbOcc/nbEmp*100)+" %" : "–", "Taux d'occupation des emplacements")+
    kpi(taux === null ? "–" : taux+" %", "Taux de service (commandes complètes)", taux !== null && taux < 95 ? "alerte" : "ok")+
    kpi(alertes.length, "Articles sous le stock de sécurité", alertes.length ? "alerte" : "ok")+
    kpi(quaiRec, "Unités en attente au quai réception", quaiRec ? "alerte" : "")+
    kpi(quar, "Unités en quarantaine", quar ? "alerte" : "")+"</div>";
  h += "<div class='grille2'><div class='carte'><h2>Commandes à traiter</h2>"+tableCommandes(S.commandes.filter(function(c){ return c.statut !== "expediee"; }))+"</div>";
  h += "<div class='carte'><h2>Alertes stock</h2>"+(alertes.length ? "<table><tr><th>Article</th><th class='num'>Stock</th><th class='num'>Sécurité</th></tr>"+alertes.map(function(a){ return "<tr class='cliquable' onclick=\"aller('stock/"+esc(a.code)+"')\"><td><strong>"+esc(a.code)+"</strong><br><span class='aide'>"+esc(a.des)+"</span></td><td class='num ecart-neg'>"+stockArticle(a.code)+"</td><td class='num'>"+(a.secu || 0)+"</td></tr>"; }).join("")+"</table>" : "<p class='aide'>Aucun article sous le stock de sécurité.</p>")+"</div></div>";
  h += "<div class='carte'><h2>Dernières opérations</h2>"+tableMouvements(S.mouvements.slice(0,8))+"</div>";
  return h;
};
function kpi(v, l, cl){ return "<div class='kpi "+(cl || "")+"'><div class='v'>"+v+"</div><div class='l'>"+l+"</div></div>"; }

/* ---------- Réception ---------- */
VUES.receptions = function(id){
  if (id) return vueReception(id);
  const liste = S.receptions.slice().sort(function(a,b){ return a.statut === "attendue" ? -1 : b.statut === "attendue" ? 1 : 0; });
  return "<h1>Réception</h1><div class='carte'><p class='aide'>Choisis le camion qui se présente au quai. Les réceptions sont créées par le professeur (espace professeur).</p>"+
    "<table><tr><th>N°</th><th>Fournisseur</th><th>Transporteur</th><th>Date prévue</th><th>Lignes</th><th>Statut</th></tr>"+
    liste.map(function(r){ return "<tr class='cliquable' onclick=\"aller('receptions/"+r.id+"')\"><td><strong>"+r.id+"</strong></td><td>"+esc(r.fournisseur)+"</td><td>"+esc(r.transporteur)+"</td><td>"+esc(r.datePrevue)+"</td><td>"+r.lignes.length+"</td><td>"+statut(r.statut)+"</td></tr>"; }).join("")+"</table></div>";
};
function vueReception(id){
  const r = S.receptions.find(function(x){ return x.id === id; });
  if (!r) return "<p>Réception introuvable.</p>";
  let h = "<p class='no-print'><a href='#receptions'>← Toutes les réceptions</a></p><h1>Réception "+r.id+" "+statut(r.statut)+"</h1>";
  h += "<div class='carte'><table><tr><th>Fournisseur</th><td>"+esc(r.fournisseur)+"</td><th>Commande fournisseur</th><td>"+esc(r.commandeFournisseur || "")+"</td></tr><tr><th>Transporteur</th><td>"+esc(r.transporteur)+"</td><th>Date prévue</th><td>"+esc(r.datePrevue)+"</td></tr></table></div>";
  if (r.statut !== "attendue") return h + bonReception(r);
  h += "<div class='carte'><h2>1. Contrôle devant le conducteur</h2><div class='grille2'>"+
    "<div><label>Nombre de palettes / colis annoncés (lettre de voiture)</label><input id='rc-annonce' type='number' min='0' class='moyen'></div>"+
    "<div><label>Nombre de palettes / colis comptés</label><input id='rc-compte' type='number' min='0' class='moyen'></div>"+
    "<div><label>État apparent</label><select id='rc-etat'><option>Conforme</option><option>Emballage abîmé</option><option>Film déchiré</option><option>Traces d'humidité</option><option>Palette cassée</option></select></div></div>"+
    "<label>Réserves écrites sur la lettre de voiture (précises : nombre et nature)</label><textarea id='rc-reserves' placeholder='Ex. : 2 colis sur 20 écrasés, film déchiré sur la palette n°3'></textarea></div>";
  h += "<div class='carte'><h2>2. Contrôle détaillé</h2>"+champScan("rc-scan","Scanne un article pour aller à sa ligne","scanReception('"+r.id+"')",true)+
    "<div id='rc-msg'></div><table><tr><th>Article</th><th class='num'>Attendu</th><th>Reçu</th><th>Dont avarié</th><th>Lot</th><th>DLC</th></tr>"+
    r.lignes.map(function(l, i){ const a = article(l.art) || {};
      return "<tr id='rc-l"+i+"'><td><strong>"+esc(l.art)+"</strong><br><span class='aide'>"+esc(a.des || "")+" · colis de "+(a.colis || "?")+" "+esc(a.unite || "")+"</span></td><td class='num gros'>"+l.attendu+"</td>"+
      "<td><input type='number' min='0' class='petit' id='rc-q"+i+"'></td><td><input type='number' min='0' class='petit' id='rc-av"+i+"' value='0'></td>"+
      "<td><input class='moyen' id='rc-lot"+i+"' placeholder='facultatif'></td><td><input type='date' id='rc-dlc"+i+"'></td></tr>"; }).join("")+
    "</table><p class='aide'>Article non prévu dans la livraison ? Note-le dans les réserves et préviens ton responsable.</p>"+
    "<div class='ligne-btn'><button class='btn vert' onclick=\"validerReception('"+r.id+"')\">✔ Valider la réception</button></div></div>";
  return h;
}
function scanReception(id){
  const r = S.receptions.find(function(x){ return x.id === id; });
  const code = norm($("rc-scan").value); $("rc-scan").value = "";
  const i = r.lignes.findIndex(function(l){ return norm(l.art) === code; });
  if (i < 0) { $("rc-msg").innerHTML = "<div class='msg err'>"+(article(code) ? "L'article "+esc(code)+" n'est pas attendu dans cette livraison : émets une réserve." : "Code article inconnu : "+esc(code))+"</div>"; $("rc-scan").focus(); return; }
  $("rc-msg").innerHTML = "";
  document.querySelectorAll("tr[id^='rc-l']").forEach(function(tr){ tr.style.background = ""; });
  $("rc-l"+i).style.background = "#fffbea"; $("rc-q"+i).focus();
}
function validerReception(id){
  const r = S.receptions.find(function(x){ return x.id === id; });
  const lignes = r.lignes.map(function(l, i){ return { recu:$("rc-q"+i).value, av:$("rc-av"+i).value, lot:$("rc-lot"+i).value.trim(), dlc:$("rc-dlc"+i).value }; });
  if (lignes.some(function(l){ return l.recu === ""; })) { alert("Saisis la quantité reçue pour chaque ligne (0 si l'article est absent)."); return; }
  if (lignes.some(function(l, i){ return +l.av > +l.recu; })) { alert("La quantité avariée ne peut pas dépasser la quantité reçue."); return; }
  const ecarts = r.lignes.filter(function(l, i){ return +lignes[i].recu !== l.attendu || +lignes[i].av > 0; }).length;
  if (ecarts && !$("rc-reserves").value.trim() && !confirm("Il y a "+ecarts+" écart(s) mais aucune réserve n'est écrite. Valider quand même ?")) return;
  r.controle = { annonce:$("rc-annonce").value, compte:$("rc-compte").value, etat:$("rc-etat").value, reserves:$("rc-reserves").value.trim(), par:OP.nom+" ("+OP.groupe+")", date:maintenant() };
  r.lignes.forEach(function(l, i){
    const q = +lignes[i].recu, av = +lignes[i].av, bon = q - av;
    l.recu = q; l.avarie = av; l.lot = lignes[i].lot; l.dlc = lignes[i].dlc;
    if (bon > 0) {
      ajouterStock(l.art, "QUAI-REC", bon, l.lot, l.dlc); mouvement("Réception", l.art, r.fournisseur, "QUAI-REC", bon, r.id, l.lot);
      S.rangements.push({ id:numero("RNG"), rec:r.id, art:l.art, qte:bon, lot:l.lot, dlc:l.dlc, proposition:proposerEmplacement(l.art), statut:"a_faire" });
    }
    if (av > 0) { ajouterStock(l.art, "QUARANTAINE", av, l.lot, l.dlc); mouvement("Réception avariée", l.art, r.fournisseur, "QUARANTAINE", av, r.id, l.lot); }
  });
  r.statut = S.rangements.some(function(x){ return x.rec === r.id && x.statut === "a_faire"; }) ? "a_ranger" : "cloturee";
  sauver(); flash("ok", "Réception "+r.id+" validée. Les produits conformes sont au quai : passe à la mise en stock."); aller("receptions/"+r.id);
}
function bonReception(r){
  const c = r.controle || {};
  let h = "<div class='carte'><h2>Bon de réception</h2><table><tr><th>Article</th><th class='num'>Attendu</th><th class='num'>Reçu</th><th class='num'>Avarié</th><th class='num'>Écart</th><th>Lot</th><th>DLC</th></tr>"+
    r.lignes.map(function(l){ const e = (l.recu || 0) - l.attendu;
      return "<tr><td><strong>"+esc(l.art)+"</strong> <span class='aide'>"+esc(desArt(l.art))+"</span></td><td class='num'>"+l.attendu+"</td><td class='num'>"+(l.recu || 0)+"</td><td class='num'>"+(l.avarie || 0)+"</td><td class='num "+(e < 0 ? "ecart-neg" : e > 0 ? "ecart-pos" : "ecart-nul")+"'>"+(e > 0 ? "+" : "")+e+"</td><td>"+esc(l.lot || "")+"</td><td>"+esc(l.dlc || "")+"</td></tr>"; }).join("")+
    "</table><p><strong>Colis annoncés / comptés :</strong> "+esc(c.annonce || "–")+" / "+esc(c.compte || "–")+" · <strong>État apparent :</strong> "+esc(c.etat || "–")+"</p>"+
    "<p><strong>Réserves :</strong> "+(c.reserves ? esc(c.reserves) : "<em>aucune</em>")+"</p><p class='aide'>Contrôle réalisé par "+esc(c.par || "")+" le "+esc(c.date || "")+"</p>"+
    "<div class='ligne-btn no-print'><button class='btn clair' onclick='imprimer()'>🖨️ Imprimer le bon de réception</button>"+(r.statut === "a_ranger" ? "<a class='btn' href='#rangement' style='text-decoration:none'>📥 Aller à la mise en stock</a>" : "")+"</div></div>";
  return h;
}

/* ---------- Mise en stock ---------- */
VUES.rangement = function(id){
  const taches = S.rangements.filter(function(r){ return r.statut === "a_faire"; });
  if (!taches.length) return "<h1>Mise en stock</h1><div class='carte'><p>Aucun produit à ranger. 👍</p></div>";
  const t = taches.find(function(x){ return x.id === id; }) || taches[0];
  const a = article(t.art) || {};
  let h = "<h1>Mise en stock</h1><div class='grille2'><div class='carte'><h2>Tâche en cours</h2>"+
    "<p class='gros'><strong>"+esc(t.art)+"</strong> – "+esc(a.des || "")+"</p><p>Quantité : <strong class='gros'>"+t.qte+"</strong> "+esc(a.unite || "")+(t.lot ? " · lot "+esc(t.lot) : "")+" · classe "+esc(a.abc || "?")+"</p>"+
    "<p>Emplacement proposé : <span class='adr gros'>"+esc(t.proposition || "aucun emplacement libre")+"</span></p>"+
    "<p class='aide'>Prends les produits au quai de réception, va à l'emplacement, puis scanne l'emplacement et l'article.</p>"+
    champScan("rg-adr","1. Scanne l'emplacement","document.getElementById('rg-art').focus()",true)+
    champScan("rg-art","2. Scanne l'article","validerRangement('"+t.id+"')",false)+
    "<div id='rg-msg'></div></div>";
  h += "<div class='carte'><h2>Liste des rangements ("+taches.length+")</h2><table><tr><th>Article</th><th class='num'>Qté</th><th>Proposition</th></tr>"+
    taches.map(function(x){ return "<tr class='cliquable' style='"+(x.id === t.id ? "background:#fffaf3" : "")+"' onclick=\"aller('rangement/"+x.id+"')\"><td><strong>"+esc(x.art)+"</strong></td><td class='num'>"+x.qte+"</td><td><span class='adr'>"+esc(x.proposition)+"</span></td></tr>"; }).join("")+"</table></div></div>";
  return h;
};
function validerRangement(id){
  const t = S.rangements.find(function(x){ return x.id === id; });
  const adr = norm($("rg-adr").value), art = norm($("rg-art").value);
  const msg = function(c, txt){ $("rg-msg").innerHTML = "<div class='msg "+c+"'>"+txt+"</div>"; };
  const e = emplacement(adr);
  if (!e || e.type !== "stock") { msg("err", "Emplacement « "+esc(adr)+" » inconnu. Vérifie l'étiquette."); $("rg-adr").value = ""; $("rg-adr").focus(); return; }
  if (art !== norm(t.art)) { msg("err", "Mauvais article scanné : attendu "+esc(t.art)+"."); $("rg-art").value = ""; $("rg-art").focus(); return; }
  const autres = lignesA(e.adr).filter(function(l){ return l.art !== t.art; });
  if (autres.length && !confirm("L'emplacement "+e.adr+" contient déjà un autre article ("+autres[0].art+"). Ranger quand même ?")) return;
  if (e.adr !== t.proposition && !confirm("Tu ranges en "+e.adr+" au lieu de "+t.proposition+". Confirmer ?")) return;
  transferer(t.art, "QUAI-REC", e.adr, t.qte, t.lot);
  mouvement("Mise en stock", t.art, "QUAI-REC", e.adr, t.qte, t.rec, t.lot);
  t.statut = "fait"; t.adr = e.adr; t.par = OP.nom;
  const r = S.receptions.find(function(x){ return x.id === t.rec; });
  if (r && !S.rangements.some(function(x){ return x.rec === r.id && x.statut === "a_faire"; })) r.statut = "cloturee";
  sauver(); flash("ok", t.qte+" × "+t.art+" rangé(s) en "+e.adr+"."); aller("rangement");
}

/* ---------- Stock ---------- */
VUES.stock = function(code){
  if (code) return ficheArticle(decodeURIComponent(code));
  window.apresRendu = function(){ filtrerStock(); };
  return "<h1>Stock</h1><div class='carte'><div class='ligne-btn' style='margin-top:0'><input id='st-q' placeholder='Rechercher un article ou un emplacement…' style='flex:1;min-width:220px' oninput='filtrerStock()' data-focus>"+
    "<select id='st-mode' onchange='filtrerStock()'><option value='art'>Par article</option><option value='adr'>Par emplacement</option></select></div><div id='st-res' style='margin-top:12px'></div></div>";
};
function filtrerStock(){
  const q = norm($("st-q").value), mode = $("st-mode").value;
  let h;
  if (mode === "art") {
    const liste = S.articles.filter(function(a){ return !q || norm(a.code).indexOf(q) >= 0 || norm(a.des).indexOf(q) >= 0; });
    h = "<table><tr><th>Article</th><th>Classe</th><th class='num'>Stock</th><th class='num'>Sécurité</th><th>Emplacements</th></tr>"+liste.map(function(a){
      const s = stockArticle(a.code), adrs = S.stock.filter(function(l){ return l.art === a.code; }).map(function(l){ return l.adr; }).sort(ordreAdr);
      return "<tr class='cliquable' onclick=\"aller('stock/"+encodeURIComponent(a.code)+"')\"><td><strong>"+esc(a.code)+"</strong><br><span class='aide'>"+esc(a.des)+"</span></td><td>"+esc(a.abc)+"</td><td class='num "+(s <= (a.secu || 0) ? "ecart-neg" : "")+"'>"+s+"</td><td class='num'>"+(a.secu || 0)+"</td><td>"+adrs.map(function(x){ return "<span class='adr'>"+esc(x)+"</span>"; }).join(" ")+"</td></tr>"; }).join("")+"</table>";
  } else {
    const liste = S.stock.filter(function(l){ return !q || norm(l.adr).indexOf(q) >= 0 || norm(l.art).indexOf(q) >= 0; }).sort(function(a,b){ return ordreAdr(a.adr,b.adr); });
    h = "<table><tr><th>Emplacement</th><th>Article</th><th class='num'>Quantité</th><th>Lot</th><th>DLC</th></tr>"+liste.map(function(l){
      return "<tr><td><span class='adr'>"+esc(l.adr)+"</span></td><td><strong>"+esc(l.art)+"</strong> <span class='aide'>"+esc(desArt(l.art))+"</span></td><td class='num'>"+l.qte+"</td><td>"+esc(l.lot)+"</td><td>"+esc(l.dlc)+"</td></tr>"; }).join("")+"</table>";
  }
  $("st-res").innerHTML = h;
}
function ficheArticle(code){
  const a = article(code); if (!a) return "<p>Article inconnu.</p>";
  const lignes = S.stock.filter(function(l){ return l.art === a.code; }).sort(function(x,y){ return ordreAdr(x.adr,y.adr); });
  const mvts = S.mouvements.filter(function(m){ return m.art === a.code; });
  return "<p><a href='#stock'>← Stock</a></p><h1>"+esc(a.code)+" – "+esc(a.des)+"</h1><div class='kpis'>"+kpi(stockArticle(a.code), "Stock en emplacements")+kpi(a.secu || 0, "Stock de sécurité")+kpi(a.abc, "Classe ABC")+kpi(a.colis+" "+esc(a.unite), "Par colis")+kpi(a.poidsColis+" kg", "Poids d'un colis")+"</div>"+
    "<div class='carte'><h2>Où est-il ?</h2><table><tr><th>Emplacement</th><th class='num'>Quantité</th><th>Lot</th><th>DLC</th></tr>"+lignes.map(function(l){ return "<tr><td><span class='adr'>"+esc(l.adr)+"</span></td><td class='num'>"+l.qte+"</td><td>"+esc(l.lot)+"</td><td>"+esc(l.dlc)+"</td></tr>"; }).join("")+"</table></div>"+
    "<div class='carte'><h2>Traçabilité : tous les mouvements</h2>"+tableMouvements(mvts)+"</div>";
}

/* ---------- Plan ---------- */
VUES.plan = function(){
  const allees = []; S.emplacements.forEach(function(e){ if (e.type === "stock" && allees.indexOf(e.allee) < 0) allees.push(e.allee); });
  let h = "<h1>Plan de l'entrepôt</h1><p class='aide'>Bleu : emplacement occupé · gris : vide · rouge : article sous le stock de sécurité. Survole une case pour voir son contenu.</p>";
  allees.sort().forEach(function(al){
    const emps = S.emplacements.filter(function(e){ return e.allee === al; });
    const travees = Array.from(new Set(emps.map(function(e){ return e.travee; }))).sort(function(a,b){ return a-b; });
    const niveaux = Array.from(new Set(emps.map(function(e){ return e.niveau; }))).sort(function(a,b){ return b-a; });
    const pos = Array.from(new Set(emps.map(function(e){ return e.position; }))).sort(function(a,b){ return a-b; });
    h += "<div class='carte'><h2>Allée "+esc(al)+"</h2><div class='grille2'>";
    travees.forEach(function(t){
      h += "<div><p class='aide'>Travée "+String(t).padStart(2,"0")+"</p><div class='plan' style='grid-template-columns:40px repeat("+pos.length+",1fr)'>";
      niveaux.forEach(function(n){
        h += "<div class='cell' style='background:none'>Niv. "+n+"</div>";
        pos.forEach(function(p){
          const e = emps.find(function(x){ return x.travee === t && x.niveau === n && x.position === p; });
          if (!e) { h += "<div></div>"; return; }
          const l = lignesA(e.adr), al2 = l.some(function(x){ const a = article(x.art); return a && stockArticle(a.code) <= (a.secu || 0); });
          h += "<div class='cell "+(l.length ? (al2 ? "alerte" : "occ") : "")+"' title='"+esc(e.adr+(l.length ? " : "+l.map(function(x){ return x.art+" ×"+x.qte; }).join(", ") : " : vide"))+"'>"+esc(e.adr)+(l.length ? "<br><strong>"+esc(l[0].art)+"</strong>" : "")+"</div>";
        });
      });
      h += "</div></div>";
    });
    h += "</div></div>";
  });
  return h;
};

/* ---------- Commandes / Préparation ---------- */
function tableCommandes(liste){
  if (!liste.length) return "<p class='aide'>Aucune commande.</p>";
  return "<table><tr><th>N°</th><th>Client</th><th>Livraison</th><th>Lignes</th><th>Priorité</th><th>Statut</th></tr>"+
    liste.slice().sort(function(a,b){ return (b.priorite === "urgente") - (a.priorite === "urgente"); }).map(function(c){
      const cible = c.statut === "preparee" || c.statut === "expediee" ? "expedition/"+c.id : "commandes/"+c.id;
      return "<tr class='cliquable' onclick=\"aller('"+cible+"')\"><td><strong>"+c.id+"</strong></td><td>"+esc(c.client)+"</td><td>"+esc(c.dateLivraison)+"</td><td>"+c.lignes.length+"</td><td>"+(c.priorite === "urgente" ? statut("urgente") : "Normale")+"</td><td>"+statut(c.statut)+"</td></tr>"; }).join("")+"</table>";
}
VUES.commandes = function(id){
  if (id) return vueCommande(id);
  return "<h1>Préparation de commandes</h1><div class='carte'>"+tableCommandes(S.commandes.filter(function(c){ return c.statut === "a_preparer" || c.statut === "en_preparation"; }))+"</div>"+
    "<div class='carte'><h2>Commandes préparées ou expédiées</h2>"+tableCommandes(S.commandes.filter(function(c){ return c.statut === "preparee" || c.statut === "expediee"; }))+"</div>";
};
function lancerPreparation(id){
  const c = S.commandes.find(function(x){ return x.id === id; });
  c.picks = [];
  c.lignes.forEach(function(l){
    let reste = l.qte;
    S.stock.filter(function(s){ const e = emplacement(s.adr); return s.art === l.art && e && e.type === "stock" && s.qte > 0; })
      .sort(function(a,b){ return (a.dlc || "9999") < (b.dlc || "9999") ? -1 : (a.dlc || "9999") > (b.dlc || "9999") ? 1 : ordreAdr(a.adr, b.adr); })
      .forEach(function(s){ if (reste <= 0) return; const q = Math.min(reste, s.qte); c.picks.push({ art:l.art, adr:s.adr, prevu:q, lot:s.lot, statut:"a_faire" }); reste -= q; });
    l.manquantPrevu = reste;
  });
  c.picks.sort(function(a,b){ return ordreAdr(a.adr, b.adr); });
  c.statut = "en_preparation"; c.preparateur = OP.nom+" ("+OP.groupe+")"; c.debut = maintenant();
  sauver();
  const manq = c.lignes.filter(function(l){ return l.manquantPrevu > 0; });
  if (manq.length) flash("err", "Attention : stock insuffisant pour "+manq.map(function(l){ return l.art+" (manque "+l.manquantPrevu+")"; }).join(", ")+". Préviens ton responsable ou le client.");
  aller("commandes/"+id);
}
function vueCommande(id){
  const c = S.commandes.find(function(x){ return x.id === id; }); if (!c) return "<p>Commande introuvable.</p>";
  let h = "<p class='no-print'><a href='#commandes'>← Commandes</a></p><h1>Commande "+c.id+" "+statut(c.statut)+(c.priorite === "urgente" ? " "+statut("urgente") : "")+"</h1>";
  h += "<div class='carte'><p><strong>Client :</strong> "+esc(c.client)+" · <strong>Livraison :</strong> "+esc(c.dateLivraison)+(c.consignes ? "<br><strong>Consignes :</strong> "+esc(c.consignes) : "")+"</p>"+
    "<table><tr><th>Article</th><th class='num'>Commandé</th><th class='num'>Disponible</th>"+(c.statut !== "a_preparer" ? "<th class='num'>Prélevé</th>" : "")+"</tr>"+c.lignes.map(function(l){
      return "<tr><td><strong>"+esc(l.art)+"</strong> <span class='aide'>"+esc(desArt(l.art))+"</span></td><td class='num'>"+l.qte+"</td><td class='num "+(stockArticle(l.art) < l.qte && c.statut === "a_preparer" ? "ecart-neg" : "")+"'>"+stockArticle(l.art)+"</td>"+(c.statut !== "a_preparer" ? "<td class='num'>"+(l.prel || 0)+"</td>" : "")+"</tr>"; }).join("")+"</table>";
  if (c.statut === "a_preparer") return h + "<div class='ligne-btn'><button class='btn vert' onclick=\"lancerPreparation('"+c.id+"')\">▶ Lancer la préparation</button></div></div>";
  h += "</div>";
  if (c.statut !== "en_preparation") return h;
  const idx = c.picks.findIndex(function(p){ return p.statut === "a_faire"; });
  h += "<div class='grille2'><div class='carte'>";
  if (idx >= 0) {
    const p = c.picks[idx], a = article(p.art) || {};
    h += "<h2>Prélèvement "+(idx+1)+" / "+c.picks.length+"</h2><p>Va à <span class='adr gros'>"+esc(p.adr)+"</span></p><p class='gros'><strong>"+esc(p.art)+"</strong> – "+esc(a.des || "")+"</p><p>Quantité à prélever : <strong class='gros'>"+p.prevu+"</strong> "+esc(a.unite || "")+(p.lot ? " · lot "+esc(p.lot) : "")+"</p>"+
      champScan("pk-adr","1. Scanne l'emplacement","document.getElementById('pk-art').focus()",true)+
      champScan("pk-art","2. Scanne l'article","document.getElementById('pk-q').focus()",false)+
      "<div class='scan'><span class='ico'>🔢</span><div><label style='margin:0 0 4px'>3. Quantité prélevée</label><input id='pk-q' type='number' min='0' class='petit' onkeydown=\"if(event.key==='Enter'){validerPick('"+c.id+"',"+idx+")}\"></div><button class='btn mini' onclick=\"validerPick('"+c.id+"',"+idx+")\">Valider</button></div><div id='pk-msg'></div>";
  } else {
    h += "<h2>Tous les prélèvements sont faits ✔</h2><p>Contrôle ta préparation, constitue les colis ou la palette, puis termine.</p>"+
      "<div class='grille2'><div><label>Nombre de colis</label><input id='fp-colis' type='number' min='0' class='petit'></div><div><label>Nombre de palettes</label><input id='fp-pal' type='number' min='0' class='petit'></div><div><label>Poids total (kg)</label><input id='fp-poids' type='number' min='0' step='0.1' class='petit'></div></div>"+
      "<div class='ligne-btn'><button class='btn vert' onclick=\"terminerPreparation('"+c.id+"')\">✔ Terminer la préparation</button></div>";
  }
  h += "</div><div class='carte'><h2>Bon de préparation</h2><table><tr><th>Emplacement</th><th>Article</th><th class='num'>Qté</th><th>État</th></tr>"+c.picks.map(function(p){
    return "<tr style='"+(p.statut !== "a_faire" ? "opacity:.6" : "")+"'><td><span class='adr'>"+esc(p.adr)+"</span></td><td>"+esc(p.art)+"</td><td class='num'>"+p.prevu+"</td><td>"+(p.statut === "a_faire" ? "à faire" : p.pris+" pris"+(p.pris < p.prevu ? " ⚠" : " ✔"))+"</td></tr>"; }).join("")+
    "</table><div class='ligne-btn no-print'><button class='btn clair mini' onclick='imprimer()'>🖨️ Imprimer</button></div></div></div>";
  return h;
}
function validerPick(id, idx){
  const c = S.commandes.find(function(x){ return x.id === id; }), p = c.picks[idx];
  const msg = function(t){ $("pk-msg").innerHTML = "<div class='msg err'>"+t+"</div>"; };
  if (norm($("pk-adr").value) !== norm(p.adr)) { msg("Mauvais emplacement : tu dois être en "+esc(p.adr)+"."); $("pk-adr").value = ""; $("pk-adr").focus(); return; }
  if (norm($("pk-art").value) !== norm(p.art)) { msg("Mauvais article : attendu "+esc(p.art)+". Erreur de préparation évitée !"); $("pk-art").value = ""; $("pk-art").focus(); return; }
  const q = $("pk-q").value; if (q === "" || +q < 0) { msg("Saisis la quantité prélevée."); return; }
  const dispo = dispoA(p.art, p.adr);
  if (+q > p.prevu) { msg("Tu ne peux pas prélever plus que la quantité demandée ("+p.prevu+")."); return; }
  if (+q > dispo) { msg("Il n'y a que "+dispo+" en stock à cet emplacement selon le WMS. Recompte : s'il y a un écart, signale-le."); return; }
  if (+q < p.prevu && !confirm("Tu prélèves "+q+" au lieu de "+p.prevu+". Il y aura un manquant. Confirmer ?")) return;
  transferer(p.art, p.adr, "QUAI-EXP", +q, p.lot);
  mouvement("Prélèvement", p.art, p.adr, "QUAI-EXP", +q, c.id, p.lot);
  p.pris = +q; p.statut = "fait";
  const l = c.lignes.find(function(x){ return x.art === p.art; }); l.prel = (l.prel || 0) + (+q);
  sauver(); aller("commandes/"+id);
}
function terminerPreparation(id){
  const c = S.commandes.find(function(x){ return x.id === id; });
  if ($("fp-colis").value === "" && $("fp-pal").value === "") { alert("Indique le nombre de colis ou de palettes."); return; }
  c.colis = +$("fp-colis").value || 0; c.palettes = +$("fp-pal").value || 0; c.poids = +$("fp-poids").value || 0;
  c.statut = "preparee"; c.fin = maintenant();
  sauver(); flash("ok", "Commande "+c.id+" préparée. Elle attend l'expédition au quai."); aller("expedition/"+id);
}

/* ---------- Expédition ---------- */
VUES.expedition = function(id){
  if (id) return vueExpedition(id);
  return "<h1>Expédition</h1><div class='carte'><h2>À expédier</h2>"+tableCommandes(S.commandes.filter(function(c){ return c.statut === "preparee"; }))+"</div><div class='carte'><h2>Expédiées</h2>"+tableCommandes(S.commandes.filter(function(c){ return c.statut === "expediee"; }))+"</div>";
};
function vueExpedition(id){
  const c = S.commandes.find(function(x){ return x.id === id; }); if (!c) return "<p>Commande introuvable.</p>";
  let h = "<p class='no-print'><a href='#expedition'>← Expédition</a></p><h1 class='no-print'>Expédition "+c.id+" "+statut(c.statut)+"</h1>";
  if (c.statut === "preparee") {
    h += "<div class='carte no-print'><h2>Organiser l'expédition</h2><div class='grille2'><div><label>Transporteur</label><select id='ex-tr'>"+optionsListe(S.tiers.transporteurs, c.transporteur)+"</select></div>"+
      "<div><label>Immatriculation du véhicule</label><input id='ex-immat' class='moyen' placeholder='AB-123-CD'></div><div><label>Nom du conducteur</label><input id='ex-cond' class='moyen'></div></div>"+
      "<div class='ligne-btn'><button class='btn vert' onclick=\"validerExpedition('"+c.id+"')\">🚛 Valider le chargement et l'expédition</button></div></div>";
  }
  h += bonLivraison(c);
  return h;
}
function bonLivraison(c){
  const manq = c.lignes.filter(function(l){ return (l.prel || 0) < l.qte; });
  return "<div class='carte'><h2>Bon de livraison "+esc(c.bl || "(provisoire)")+"</h2><table><tr><th>Expéditeur</th><td>"+esc(S.config.nom)+"</td><th>Destinataire</th><td>"+esc(c.client)+"</td></tr><tr><th>Commande</th><td>"+c.id+"</td><th>Transporteur</th><td>"+esc(c.transporteur || "–")+"</td></tr>"+
    "<tr><th>Colis / palettes</th><td>"+(c.colis || 0)+" colis · "+(c.palettes || 0)+" palette(s)</td><th>Poids</th><td>"+(c.poids || 0)+" kg</td></tr></table>"+
    "<table style='margin-top:10px'><tr><th>Article</th><th>Désignation</th><th class='num'>Commandé</th><th class='num'>Livré</th><th class='num'>Reliquat</th></tr>"+c.lignes.map(function(l){
      return "<tr><td>"+esc(l.art)+"</td><td>"+esc(desArt(l.art))+"</td><td class='num'>"+l.qte+"</td><td class='num'>"+(l.prel || 0)+"</td><td class='num "+((l.prel || 0) < l.qte ? "ecart-neg" : "")+"'>"+(l.qte - (l.prel || 0))+"</td></tr>"; }).join("")+"</table>"+
    (manq.length ? "<p class='msg err'>Livraison incomplète : "+manq.length+" ligne(s) avec reliquat. Le client doit être prévenu.</p>" : "")+
    (c.expedition ? "<p class='aide'>Expédiée le "+esc(c.expedition.date)+" par "+esc(c.expedition.par)+" · véhicule "+esc(c.expedition.immat || "–")+" · conducteur "+esc(c.expedition.conducteur || "–")+"</p>" : "")+
    "<table style='margin-top:10px'><tr><th>Signature expéditeur</th><th>Signature transporteur</th><th>Signature et réserves du destinataire</th></tr><tr><td style='height:70px'></td><td></td><td></td></tr></table>"+
    "<div class='ligne-btn no-print'><button class='btn clair' onclick='imprimer()'>🖨️ Imprimer le bon de livraison</button></div></div>";
}
function validerExpedition(id){
  const c = S.commandes.find(function(x){ return x.id === id; });
  c.transporteur = $("ex-tr").value; c.bl = numero("BL");
  c.expedition = { date:maintenant(), par:OP.nom+" ("+OP.groupe+")", immat:$("ex-immat").value.trim(), conducteur:$("ex-cond").value.trim() };
  c.lignes.forEach(function(l){ if (l.prel > 0) { retirerStock(l.art, "QUAI-EXP", l.prel); mouvement("Expédition", l.art, "QUAI-EXP", c.client, l.prel, c.bl); } });
  c.statut = "expediee"; sauver(); flash("ok", "Commande "+c.id+" expédiée avec "+c.transporteur+". Bon de livraison "+c.bl+"."); aller("expedition/"+id);
}

/* ---------- Inventaire ---------- */
VUES.inventaire = function(id){
  if (id) return vueInventaire(id);
  const allees = Array.from(new Set(S.emplacements.filter(function(e){ return e.type === "stock"; }).map(function(e){ return e.allee; }))).sort();
  return "<h1>Inventaire</h1><div class='carte'><h2>Lancer un inventaire tournant</h2><p class='aide'>Le comptage est « à l'aveugle » : le stock théorique n'est pas affiché pendant le comptage.</p>"+
    "<label>Zone à compter</label><select id='iv-zone'><option value='*'>Tout l'entrepôt</option>"+allees.map(function(a){ return "<option value='"+a+"'>Allée "+a+"</option>"; }).join("")+"</select>"+
    "<div class='ligne-btn'><button class='btn' onclick='creerInventaire()'>▶ Lancer le comptage</button></div></div>"+
    "<div class='carte'><h2>Inventaires</h2><table><tr><th>N°</th><th>Zone</th><th>Date</th><th>Lignes</th><th>Statut</th></tr>"+S.inventaires.slice().reverse().map(function(v){
      return "<tr class='cliquable' onclick=\"aller('inventaire/"+v.id+"')\"><td><strong>"+v.id+"</strong></td><td>"+(v.zone === "*" ? "Tout" : "Allée "+v.zone)+"</td><td>"+esc(v.date)+"</td><td>"+v.lignes.length+"</td><td>"+statut(v.statut)+"</td></tr>"; }).join("")+"</table></div>";
};
function creerInventaire(){
  const z = $("iv-zone").value;
  const emps = S.emplacements.filter(function(e){ return e.type === "stock" && (z === "*" || e.allee === z); }).map(function(e){ return e.adr; }).sort(ordreAdr);
  const lignes = [];
  emps.forEach(function(adr){
    const l = lignesA(adr);
    const parArt = {}; l.forEach(function(x){ parArt[x.art] = (parArt[x.art] || 0) + x.qte; });
    Object.keys(parArt).forEach(function(art){ lignes.push({ adr:adr, art:art, theo:parArt[art], compte:null }); });
  });
  const v = { id:numero("INV"), zone:z, date:maintenant(), statut:"comptage", lignes:lignes, emps:emps, par:OP.nom+" ("+OP.groupe+")" };
  S.inventaires.push(v); sauver(); aller("inventaire/"+v.id);
}
function vueInventaire(id){
  const v = S.inventaires.find(function(x){ return x.id === id; }); if (!v) return "<p>Inventaire introuvable.</p>";
  let h = "<p class='no-print'><a href='#inventaire'>← Inventaires</a></p><h1>Inventaire "+v.id+" "+statut(v.statut)+"</h1>";
  if (v.statut === "comptage") {
    h += "<div class='carte'><p>Compte chaque emplacement et saisis la quantité trouvée. Emplacement vide ou article absent : saisis 0.</p><table><tr><th>Emplacement</th><th>Article</th><th>Quantité comptée</th></tr>"+v.lignes.map(function(l, i){
      return "<tr><td><span class='adr'>"+esc(l.adr)+"</span></td><td><strong>"+esc(l.art)+"</strong> <span class='aide'>"+esc(desArt(l.art))+"</span></td><td><input type='number' min='0' class='petit' id='iv-"+i+"' value='"+(l.compte == null ? "" : l.compte)+"' onchange=\"majCompte('"+v.id+"',"+i+",this.value)\"></td></tr>"; }).join("")+"</table>"+
      "<h2 style='margin-top:16px'>Article trouvé à un emplacement non prévu</h2><div class='ligne-btn'><input id='iv-adr' class='moyen' placeholder='Emplacement'><input id='iv-art' class='moyen' placeholder='Code article'><input id='iv-q' type='number' class='petit' placeholder='Qté'><button class='btn mini' onclick=\"ajoutInventaire('"+v.id+"')\">+ Ajouter</button></div>"+
      "<div class='ligne-btn'><button class='btn vert' onclick=\"terminerComptage('"+v.id+"')\">✔ Terminer le comptage et voir les écarts</button></div></div>";
    return h;
  }
  const ecarts = v.lignes.filter(function(l){ return l.compte !== l.theo; });
  h += "<div class='carte'><h2>Analyse des écarts</h2><p>"+ecarts.length+" écart(s) sur "+v.lignes.length+" ligne(s).</p><table><tr><th>Emplacement</th><th>Article</th><th class='num'>Théorique</th><th class='num'>Compté</th><th class='num'>Écart</th><th class='num'>Écart %</th></tr>"+v.lignes.map(function(l){
    const e = l.compte - l.theo, p = l.theo ? Math.round(e / l.theo * 1000)/10 : (l.compte ? 100 : 0);
    return "<tr><td><span class='adr'>"+esc(l.adr)+"</span></td><td>"+esc(l.art)+"</td><td class='num'>"+l.theo+"</td><td class='num'>"+l.compte+"</td><td class='num "+(e < 0 ? "ecart-neg" : e > 0 ? "ecart-pos" : "ecart-nul")+"'>"+(e > 0 ? "+" : "")+e+"</td><td class='num'>"+(e > 0 ? "+" : "")+p+" %</td></tr>"; }).join("")+"</table>";
  if (v.statut === "ecarts") h += "<p class='aide'>Avant de valider : recompte les lignes en écart et cherche la cause (erreur de rangement, casse, erreur de saisie…).</p><label>Causes identifiées / commentaire</label><textarea id='iv-com'></textarea><div class='ligne-btn'><button class='btn clair' onclick=\"recompter('"+v.id+"')\">↺ Recompter</button><button class='btn orange' onclick=\"validerInventaire('"+v.id+"')\">🔒 Valider et corriger le stock (professeur)</button></div>";
  else h += "<p><strong>Commentaire :</strong> "+esc(v.commentaire || "–")+"</p><p class='aide'>Validé le "+esc(v.dateValidation || "")+"</p>";
  return h + "<div class='ligne-btn no-print'><button class='btn clair mini' onclick='imprimer()'>🖨️ Imprimer</button></div></div>";
}
function majCompte(id, i, val){ const v = S.inventaires.find(function(x){ return x.id === id; }); v.lignes[i].compte = val === "" ? null : +val; sauver(); }
function ajoutInventaire(id){
  const v = S.inventaires.find(function(x){ return x.id === id; });
  const adr = norm($("iv-adr").value), a = article($("iv-art").value), q = $("iv-q").value;
  if (!emplacement(adr) || !a || q === "") { alert("Emplacement ou article inconnu, ou quantité manquante."); return; }
  const ex = v.lignes.find(function(l){ return l.adr === emplacement(adr).adr && l.art === a.code; });
  if (ex) ex.compte = +q; else v.lignes.push({ adr:emplacement(adr).adr, art:a.code, theo:dispoA(a.code, emplacement(adr).adr), compte:+q });
  sauver(); aller("inventaire/"+id);
}
function terminerComptage(id){
  const v = S.inventaires.find(function(x){ return x.id === id; });
  if (v.lignes.some(function(l){ return l.compte == null; })) { alert("Toutes les lignes doivent être comptées (0 si vide)."); return; }
  v.statut = "ecarts"; sauver(); aller("inventaire/"+id);
}
function recompter(id){ const v = S.inventaires.find(function(x){ return x.id === id; }); v.statut = "comptage"; sauver(); aller("inventaire/"+id); }
function validerInventaire(id){
  if (!demanderPin()) return;
  const v = S.inventaires.find(function(x){ return x.id === id; });
  v.lignes.forEach(function(l){
    const reel = dispoA(l.art, l.adr), e = l.compte - reel;
    if (e > 0) { ajouterStock(l.art, l.adr, e); mouvement("Ajustement inventaire (+)", l.art, "", l.adr, e, v.id); }
    if (e < 0) { retirerStock(l.art, l.adr, -e); mouvement("Ajustement inventaire (–)", l.art, l.adr, "", -e, v.id); }
  });
  v.commentaire = $("iv-com").value.trim(); v.statut = "validee"; v.dateValidation = maintenant();
  sauver(); flash("ok", "Inventaire validé : le stock informatique est corrigé."); aller("inventaire/"+id);
}

/* ---------- Mouvements ---------- */
function tableMouvements(liste){
  if (!liste.length) return "<p class='aide'>Aucun mouvement.</p>";
  return "<table><tr><th>Date</th><th>Type</th><th>Article</th><th>De</th><th>Vers</th><th class='num'>Qté</th><th>Réf.</th><th>Opérateur</th></tr>"+liste.map(function(m){
    return "<tr><td>"+esc(m.date)+"</td><td>"+esc(m.type)+"</td><td><strong>"+esc(m.art)+"</strong></td><td>"+esc(m.de)+"</td><td>"+esc(m.vers)+"</td><td class='num'>"+m.qte+"</td><td>"+esc(m.ref)+(m.lot ? " · lot "+esc(m.lot) : "")+"</td><td>"+esc(m.op)+"</td></tr>"; }).join("")+"</table>";
}
VUES.mouvements = function(){
  window.apresRendu = function(){ filtrerMvt(); };
  return "<h1>Journal des mouvements</h1><div class='carte'><input id='mv-q' placeholder='Filtrer : article, emplacement, opérateur, n° de commande…' style='width:100%' oninput='filtrerMvt()' data-focus><div id='mv-res' style='margin-top:12px'></div></div>";
};
function filtrerMvt(){
  const q = norm($("mv-q").value);
  const l = S.mouvements.filter(function(m){ return !q || norm([m.type,m.art,m.de,m.vers,m.ref,m.op,m.lot].join(" ")).indexOf(q) >= 0; }).slice(0,300);
  $("mv-res").innerHTML = tableMouvements(l)+(l.length === 300 ? "<p class='aide'>300 premiers résultats affichés.</p>" : "");
}

/* ---------- Étiquettes ---------- */
VUES.etiquettes = function(){
  const allees = Array.from(new Set(S.emplacements.filter(function(e){ return e.type === "stock"; }).map(function(e){ return e.allee; }))).sort();
  window.apresRendu = function(){ genererEtiquettes(); };
  return "<h1 class='no-print'>Étiquettes code-barres</h1><div class='carte no-print'><p class='aide'>Imprime les étiquettes, colle-les sur les racks et les bacs : les élèves pourront les scanner avec une douchette ou taper le code.</p><div class='ligne-btn'>"+
    "<select id='et-type' onchange='genererEtiquettes()'><option value='emp'>Emplacements</option><option value='art'>Articles</option><option value='quai'>Zones (quais, quarantaine)</option></select>"+
    "<select id='et-allee' onchange='genererEtiquettes()'><option value='*'>Toutes les allées</option>"+allees.map(function(a){ return "<option>"+a+"</option>"; }).join("")+"</select>"+
    "<button class='btn' onclick='imprimer()'>🖨️ Imprimer</button></div></div><div class='etiquettes' id='et-zone'></div>";
};
function genererEtiquettes(){
  const type = $("et-type").value, al = $("et-allee").value;
  let items;
  if (type === "art") items = S.articles.map(function(a){ return { c:a.code, d:a.des }; });
  else if (type === "quai") items = S.emplacements.filter(function(e){ return e.type !== "stock"; }).map(function(e){ return { c:e.adr, d:e.libelle || "" }; });
  else items = S.emplacements.filter(function(e){ return e.type === "stock" && (al === "*" || e.allee === al); }).sort(function(a,b){ return ordreAdr(a.adr,b.adr); }).map(function(e){ return { c:e.adr, d:"Allée "+e.allee+" · travée "+e.travee+" · niveau "+e.niveau+" · position "+e.position }; });
  $("et-allee").style.display = type === "emp" ? "" : "none";
  $("et-zone").innerHTML = items.map(function(x, i){ return "<div class='etiq'><div class='t'>"+esc(x.c)+"</div><svg id='bc"+i+"'></svg><div class='d'>"+esc(x.d)+"</div></div>"; }).join("");
  items.forEach(function(x, i){ try { JsBarcode("#bc"+i, x.c, { format:"CODE128", displayValue:false, height:45, margin:2, width:1.6 }); } catch(e){} });
}

/* ---------- Espace professeur ---------- */
function demanderPin(){
  if (sessionStorage.getItem("simulog-prof") === "1") return true;
  const p = prompt("Code professeur :");
  if (p !== null && p === S.config.pin) { sessionStorage.setItem("simulog-prof", "1"); return true; }
  if (p !== null) alert("Code incorrect.");
  return false;
}
VUES.prof = function(onglet){
  if (sessionStorage.getItem("simulog-prof") !== "1") {
    return "<h1>Espace professeur</h1><div class='carte login'><label>Code professeur</label><input id='pf-pin' type='password' style='width:100%' data-focus onkeydown=\"if(event.key==='Enter')entrerProf()\"><div class='ligne-btn'><button class='btn' onclick='entrerProf()'>Entrer</button></div><p class='aide'>Code par défaut : <strong>prof</strong>. Change-le dans les paramètres.</p></div>";
  }
  const ongl = [["scenario","Scénario"],["commandes","Créer"],["aleas","Aléas"],["articles","Articles"],["emplacements","Emplacements"],["parametres","Paramètres et sauvegarde"]];
  const o = onglet || "scenario";
  let h = "<h1>Espace professeur</h1><div class='ligne-btn' style='margin:0 0 14px'>"+ongl.map(function(x){ return "<a class='btn "+(x[0] === o ? "" : "clair")+" mini' style='text-decoration:none' href='#prof/"+x[0]+"'>"+x[1]+"</a>"; }).join("")+"<button class='btn rouge mini' onclick=\"sessionStorage.removeItem('simulog-prof');aller('tableau')\">Quitter</button></div>";
  return h + PROF[o]();
};
function entrerProf(){ if ($("pf-pin").value === S.config.pin) { sessionStorage.setItem("simulog-prof","1"); routeur(); } else alert("Code incorrect."); }
const PROF = {};
PROF.scenario = function(){
  const kpiS = S.receptions.length+" réceptions · "+S.commandes.length+" commandes · "+S.articles.length+" articles · "+S.emplacements.filter(function(e){ return e.type === "stock"; }).length+" emplacements";
  return "<div class='carte'><h2>Situation actuelle</h2><p>"+kpiS+"</p><p class='aide'>⚠️ Les données sont enregistrées <strong>dans ce navigateur, sur ce poste</strong>. Chaque poste a son propre entrepôt. Pour retrouver le même entrepôt sur un autre poste, utilise « Exporter » puis « Importer » (onglet Paramètres et sauvegarde).</p></div>"+
  "<div class='carte'><h2>Démarrer un scénario</h2><div class='grille2'>"+
  "<div class='tache'><strong>Entrepôt ÔFil de l'eau (démonstration)</strong><p class='aide'>30 articles de sport, 4 allées (A à D), 2 travées, niveaux 0 à 5, stock initial, 2 réceptions et 4 commandes.</p><button class='btn' onclick='chargerDemo()'>Charger</button></div>"+
  "<div class='tache'><strong>Remettre à zéro les opérations</strong><p class='aide'>Garde les articles et les emplacements, vide le stock, les réceptions, les commandes, les inventaires et le journal.</p><button class='btn orange' onclick='viderOperations()'>Vider</button></div>"+
  "<div class='tache'><strong>Entrepôt vierge</strong><p class='aide'>Tout effacer pour paramétrer ton propre magasin (articles et emplacements à créer ou importer).</p><button class='btn rouge' onclick='toutEffacer()'>Tout effacer</button></div></div></div>"+
  "<div class='carte'><h2>Suivi des opérateurs</h2>"+suiviOperateurs()+"</div>";
};
function suiviOperateurs(){
  const st = {};
  S.mouvements.forEach(function(m){ const k = m.op; st[k] = st[k] || { n:0, types:{} }; st[k].n++; st[k].types[m.type] = (st[k].types[m.type] || 0) + 1; });
  const k = Object.keys(st); if (!k.length) return "<p class='aide'>Aucune opération enregistrée.</p>";
  return "<table><tr><th>Opérateur</th><th class='num'>Opérations</th><th>Détail</th></tr>"+k.map(function(x){ return "<tr><td>"+esc(x)+"</td><td class='num'>"+st[x].n+"</td><td>"+Object.keys(st[x].types).map(function(t){ return "<span class='tag'>"+esc(t)+" : "+st[x].types[t]+"</span>"; }).join(" ")+"</td></tr>"; }).join("")+"</table>";
}
function chargerDemo(){ if (!confirm("Remplacer toutes les données de ce poste par l'entrepôt de démonstration ?")) return; const pin = S.config.pin; S = donneesDemo(); S.config.pin = pin; sauver(); flash("ok","Entrepôt de démonstration chargé."); aller("prof/scenario"); }
function viderOperations(){ if (!confirm("Vider le stock et toutes les opérations ?")) return; S.stock = []; S.receptions = []; S.commandes = []; S.rangements = []; S.inventaires = []; S.mouvements = []; sauver(); flash("ok","Opérations vidées."); aller("prof/scenario"); }
function toutEffacer(){ if (!confirm("Tout effacer (articles, emplacements, opérations) ?")) return; const pin = S.config.pin, nom = S.config.nom; S = donneesDemo(); S.config.pin = pin; S.config.nom = nom; S.articles = []; S.emplacements = S.emplacements.filter(function(e){ return e.type !== "stock"; }); S.stock = []; S.receptions = []; S.commandes = []; S.compteurs = {}; sauver(); flash("ok","Entrepôt vierge."); aller("prof/articles"); }

PROF.commandes = function(){
  const lignesAide = "Une ligne par article : CODE;QUANTITÉ (ex. KR-RUN42;24). Tu peux coller depuis Excel (2 colonnes).";
  return "<div class='grille2'><div class='carte'><h2>Annoncer une réception (camion attendu)</h2><label>Fournisseur</label><select id='nr-f'>"+optionsListe(S.tiers.fournisseurs)+"</select>"+
    "<label>Transporteur</label><select id='nr-t'>"+optionsListe(S.tiers.transporteurs)+"</select><label>N° commande fournisseur</label><input id='nr-cf' class='moyen'><label>Date prévue</label><input id='nr-d' type='date' value='"+aujourdhui()+"'>"+
    "<label>Lignes</label><textarea id='nr-l' placeholder='KR-RUN42;48'></textarea><p class='aide'>"+lignesAide+"</p><div class='ligne-btn'><button class='btn' onclick='creerReception()'>Créer la réception</button></div></div>"+
    "<div class='carte'><h2>Créer une commande client</h2><label>Client</label><select id='nc-c'>"+optionsListe(S.tiers.clients)+"</select><label>Date de livraison</label><input id='nc-d' type='date' value='"+aujourdhui()+"'>"+
    "<label>Priorité</label><select id='nc-p'><option value='normale'>Normale</option><option value='urgente'>Urgente</option></select><label>Consignes du client</label><input id='nc-cs' style='width:100%' placeholder='Ex. : palette 1,50 m max, livraison avec hayon'>"+
    "<label>Lignes</label><textarea id='nc-l' placeholder='SPX-TSHIRT-M;20'></textarea><p class='aide'>"+lignesAide+"</p><div class='ligne-btn'><button class='btn' onclick='creerCommande()'>Créer la commande</button></div></div></div>";
};
function lireLignes(txt){
  const res = [], err = [];
  txt.split(/\n/).forEach(function(l){ l = l.trim(); if (!l) return; const p = l.split(/[;\t,]/); const a = article(p[0]); const q = parseInt(p[1], 10);
    if (!a || !(q > 0)) err.push(l); else res.push({ art:a.code, q:q }); });
  if (err.length) { alert("Lignes non reconnues (article inconnu ou quantité invalide) :\n"+err.join("\n")); return null; }
  if (!res.length) { alert("Ajoute au moins une ligne."); return null; }
  return res;
}
function creerReception(){
  const l = lireLignes($("nr-l").value); if (!l) return;
  const r = { id:numero("REC"), fournisseur:$("nr-f").value, transporteur:$("nr-t").value, commandeFournisseur:$("nr-cf").value.trim(), datePrevue:$("nr-d").value, statut:"attendue", lignes:l.map(function(x){ return { art:x.art, attendu:x.q }; }) };
  S.receptions.push(r); sauver(); flash("ok","Réception "+r.id+" créée."); aller("prof/commandes");
}
function creerCommande(){
  const l = lireLignes($("nc-l").value); if (!l) return;
  const c = { id:numero("CMD"), client:$("nc-c").value, dateLivraison:$("nc-d").value, priorite:$("nc-p").value, consignes:$("nc-cs").value.trim(), statut:"a_preparer", lignes:l.map(function(x){ return { art:x.art, qte:x.q }; }) };
  S.commandes.push(c); sauver(); flash("ok","Commande "+c.id+" créée."); aller("prof/commandes");
}

PROF.aleas = function(){
  const emps = S.stock.filter(function(l){ const e = emplacement(l.adr); return e && e.type === "stock"; });
  return "<div class='grille2'>"+
  "<div class='carte'><h2>💥 Écart caché (casse, vol, erreur)</h2><p class='aide'>Retire des unités du stock physique sans le dire aux élèves : le WMS garde l'ancienne quantité. L'écart apparaîtra au prélèvement ou à l'inventaire. Pense à retirer les objets réels du rack.</p>"+
  "<label>Ligne de stock</label><select id='al-l'>"+emps.map(function(l, i){ return "<option value='"+S.stock.indexOf(l)+"'>"+esc(l.adr+" – "+l.art+" (WMS : "+l.qte+")")+"</option>"; }).join("")+"</select><label>Nombre d'unités manquantes en réalité</label><input id='al-q' type='number' min='1' class='petit' value='2'>"+
  "<p class='aide'>Cet aléa n'est pas enregistré dans le stock : note-le pour la correction.</p><div class='ligne-btn'><button class='btn orange' onclick='aleaEcart()'>Noter l'aléa</button></div><div id='al-res'></div></div>"+
  "<div class='carte'><h2>🚨 Commande urgente surprise</h2><p class='aide'>Crée une commande urgente de 3 à 5 lignes tirées au hasard parmi les articles en stock.</p><div class='ligne-btn'><button class='btn orange' onclick='aleaUrgente()'>Créer</button></div></div>"+
  "<div class='carte'><h2>🚚 Camion non annoncé</h2><p class='aide'>Crée une réception imprévue (2 à 4 lignes, avec un article en trop par rapport au bon de commande).</p><div class='ligne-btn'><button class='btn orange' onclick='aleaCamion()'>Créer</button></div></div>"+
  "<div class='carte'><h2>🔒 Bloquer un article (alerte qualité)</h2><p class='aide'>Déplace tout le stock d'un article en quarantaine (rappel produit, défaut qualité). Il ne pourra plus être prélevé.</p><select id='al-art'>"+S.articles.map(function(a){ return "<option>"+esc(a.code)+"</option>"; }).join("")+"</select><div class='ligne-btn'><button class='btn orange' onclick='aleaBlocage()'>Bloquer</button></div></div>"+
  "</div><div class='carte'><h2>Aléas notés</h2>"+((S.aleas || []).length ? "<ul>"+S.aleas.map(function(a){ return "<li>"+esc(a)+"</li>"; }).join("")+"</ul>" : "<p class='aide'>Aucun.</p>")+"</div>";
};
function noterAlea(t){ S.aleas = S.aleas || []; S.aleas.unshift(maintenant()+" – "+t); }
function aleaEcart(){ const l = S.stock[+$("al-l").value]; const q = +$("al-q").value; if (!l || !(q > 0)) return; noterAlea("Écart caché : retirer physiquement "+q+" × "+l.art+" de "+l.adr+" (WMS : "+l.qte+", réel : "+Math.max(0,l.qte-q)+")"); sauver(); flash("info","Aléa noté. Retire maintenant "+q+" unité(s) de "+l.art+" en "+l.adr+" sur le plateau."); aller("prof/aleas"); }
function hasard(t, n){ return t.slice().sort(function(){ return Math.random() - .5; }).slice(0, n); }
function aleaUrgente(){
  const dispo = S.articles.filter(function(a){ return stockArticle(a.code) > 0; }); if (!dispo.length) { alert("Aucun article en stock."); return; }
  const l = hasard(dispo, 3 + Math.floor(Math.random()*3)).map(function(a){ return { art:a.code, qte:Math.max(1, Math.min(stockArticle(a.code), Math.ceil(Math.random()*a.colis))) }; });
  const c = { id:numero("CMD"), client:hasard(S.tiers.clients,1)[0], dateLivraison:aujourdhui(), priorite:"urgente", consignes:"Départ camion dans 45 minutes !", statut:"a_preparer", lignes:l };
  S.commandes.push(c); noterAlea("Commande urgente "+c.id+" créée"); sauver(); flash("ok","Commande urgente "+c.id+" créée."); aller("prof/aleas");
}
function aleaCamion(){
  const f = hasard(S.tiers.fournisseurs,1)[0]; let arts = S.articles.filter(function(a){ return a.fournisseur === f; }); if (arts.length < 2) arts = S.articles;
  const l = hasard(arts, 2 + Math.floor(Math.random()*3)).map(function(a){ return { art:a.code, attendu:a.colis * (1 + Math.floor(Math.random()*3)) }; });
  const r = { id:numero("REC"), fournisseur:f, transporteur:hasard(S.tiers.transporteurs,1)[0], commandeFournisseur:"non annoncée", datePrevue:aujourdhui(), statut:"attendue", lignes:l };
  S.receptions.push(r); noterAlea("Camion non annoncé "+r.id+" ("+f+")"); sauver(); flash("ok","Réception surprise "+r.id+" créée."); aller("prof/aleas");
}
function aleaBlocage(){
  const art = $("al-art").value; let n = 0;
  S.stock.filter(function(l){ const e = emplacement(l.adr); return l.art === art && e && e.type === "stock"; }).forEach(function(l){ const q = l.qte; const adr = l.adr; transferer(art, adr, "QUARANTAINE", q, l.lot); mouvement("Blocage qualité", art, adr, "QUARANTAINE", q, "ALERTE QUALITÉ"); n += q; });
  noterAlea("Article "+art+" bloqué en quarantaine ("+n+" unités)"); sauver(); flash("info", n+" unité(s) de "+art+" bloquées en quarantaine."); aller("prof/aleas");
}

PROF.articles = function(){
  return "<div class='carte'><h2>Importer des articles depuis Excel</h2><p class='aide'>Copie les colonnes depuis Excel et colle-les ici, dans cet ordre : <strong>code ; désignation ; unité ; quantité par colis ; poids du colis (kg) ; classe ABC ; stock de sécurité ; fournisseur</strong>. Seuls le code et la désignation sont obligatoires. Un code déjà existant est mis à jour.</p>"+
    "<textarea id='ia-txt' style='min-height:140px' placeholder='ART-001\tStylo bleu\tpièce\t50\t1,2\tA\t20\tBureau Plus'></textarea><div class='ligne-btn'><button class='btn' onclick='importerArticles()'>Importer</button></div></div>"+
    "<div class='carte'><h2>Articles ("+S.articles.length+")</h2><table><tr><th>Code</th><th>Désignation</th><th>Unité</th><th class='num'>Par colis</th><th class='num'>Poids colis</th><th>ABC</th><th class='num'>Sécurité</th><th>Fournisseur</th><th></th></tr>"+
    S.articles.map(function(a, i){ return "<tr><td><strong>"+esc(a.code)+"</strong></td><td>"+esc(a.des)+"</td><td>"+esc(a.unite)+"</td><td class='num'>"+a.colis+"</td><td class='num'>"+a.poidsColis+"</td><td>"+esc(a.abc)+"</td><td class='num'>"+a.secu+"</td><td>"+esc(a.fournisseur)+"</td><td><button class='btn rouge mini' onclick='supprArticle("+i+")'>✕</button></td></tr>"; }).join("")+"</table></div>";
};
function importerArticles(){
  let n = 0, m = 0;
  $("ia-txt").value.split(/\n/).forEach(function(l){
    if (!l.trim()) return; const p = l.split(/\t|;/).map(function(x){ return x.trim(); });
    if (!p[0] || !p[1] || /^code$/i.test(p[0])) return;
    const num = function(x, d){ const v = parseFloat(String(x || "").replace(",", ".")); return isNaN(v) ? d : v; };
    const a = { code:p[0].toUpperCase(), des:p[1], unite:p[2] || "pièce", colis:num(p[3],1), poidsColis:num(p[4],0), abc:(p[5] || "B").toUpperCase().slice(0,1), secu:num(p[6],0), fournisseur:p[7] || "" };
    const ex = article(a.code); if (ex) { Object.assign(ex, a); m++; } else { S.articles.push(a); n++; }
    if (a.fournisseur && S.tiers.fournisseurs.indexOf(a.fournisseur) < 0) S.tiers.fournisseurs.push(a.fournisseur);
  });
  sauver(); flash("ok", n+" article(s) ajouté(s), "+m+" mis à jour."); aller("prof/articles");
}
function supprArticle(i){ const a = S.articles[i]; if (stockArticle(a.code, true) > 0) { alert("Impossible : cet article a du stock."); return; } if (confirm("Supprimer "+a.code+" ?")) { S.articles.splice(i,1); sauver(); aller("prof/articles"); } }

PROF.emplacements = function(){
  const st = S.emplacements.filter(function(e){ return e.type === "stock"; });
  const allees = Array.from(new Set(st.map(function(e){ return e.allee; }))).sort();
  return "<div class='carte'><h2>Générer les emplacements</h2><p class='aide'>Adresse = allée-travée-niveau-position (ex. A-01-2-1). Remplace tous les emplacements de stockage (impossible s'il reste du stock en rayon).</p><div class='grille2'>"+
    "<div><label>Allées (séparées par des virgules)</label><input id='ge-a' value='"+esc(allees.join(",") || "A,B,C,D")+"'></div><div><label>Travées (racks) par allée</label><input id='ge-t' type='number' min='1' class='petit' value='2'></div>"+
    "<div><label>Niveau le plus bas</label><input id='ge-n0' type='number' class='petit' value='0'></div><div><label>Niveau le plus haut</label><input id='ge-n1' type='number' class='petit' value='5'></div><div><label>Positions par niveau</label><input id='ge-p' type='number' min='1' class='petit' value='2'></div></div>"+
    "<div class='ligne-btn'><button class='btn' onclick='genererEmp()'>Générer</button></div></div>"+
    "<div class='carte'><h2>Emplacements ("+st.length+")</h2><p>"+allees.map(function(a){ return "Allée "+a+" : "+st.filter(function(e){ return e.allee === a; }).length; }).join(" · ")+"</p><p class='aide'>Imprime les étiquettes depuis le menu « Étiquettes ».</p></div>";
};
function genererEmp(){
  const occupe = S.stock.some(function(l){ const e = emplacement(l.adr); return e && e.type === "stock"; });
  if (occupe) { alert("Il reste du stock en rayon. Vide d'abord les opérations (onglet Scénario)."); return; }
  const allees = $("ge-a").value.split(",").map(function(x){ return x.trim().toUpperCase(); }).filter(Boolean);
  const e = genererEmplacements(allees, +$("ge-t").value, +$("ge-n0").value, +$("ge-n1").value, +$("ge-p").value);
  S.emplacements = e; sauver(); flash("ok", (e.length - 3)+" emplacements créés."); aller("prof/emplacements");
}

PROF.parametres = function(){
  return "<div class='grille2'><div class='carte'><h2>Paramètres</h2><label>Nom de l'entrepôt</label><input id='pa-nom' style='width:100%' value='"+esc(S.config.nom)+"'><label>Code professeur</label><input id='pa-pin' class='moyen' value='"+esc(S.config.pin)+"'>"+
    "<label>Fournisseurs (un par ligne)</label><textarea id='pa-f'>"+esc(S.tiers.fournisseurs.join("\n"))+"</textarea><label>Clients</label><textarea id='pa-c'>"+esc(S.tiers.clients.join("\n"))+"</textarea><label>Transporteurs</label><textarea id='pa-t'>"+esc(S.tiers.transporteurs.join("\n"))+"</textarea>"+
    "<div class='ligne-btn'><button class='btn' onclick='sauverParam()'>Enregistrer</button></div></div>"+
    "<div class='carte'><h2>Sauvegarde</h2><p>Exporte l'entrepôt dans un fichier pour le garder, le copier sur un autre poste ou repartir d'une situation préparée.</p><div class='ligne-btn'><button class='btn' onclick='exporter()'>⬇ Exporter (fichier .json)</button></div>"+
    "<label style='margin-top:18px'>Importer un fichier de sauvegarde</label><input type='file' id='pa-imp' accept='.json'><div class='ligne-btn'><button class='btn orange' onclick='importer()'>⬆ Importer</button></div></div></div>";
};
function lignesTxt(id){ return $(id).value.split(/\n/).map(function(x){ return x.trim(); }).filter(Boolean); }
function sauverParam(){ S.config.nom = $("pa-nom").value.trim() || "Entrepôt"; S.config.pin = $("pa-pin").value.trim() || "prof"; S.tiers.fournisseurs = lignesTxt("pa-f"); S.tiers.clients = lignesTxt("pa-c"); S.tiers.transporteurs = lignesTxt("pa-t"); sauver(); flash("ok","Paramètres enregistrés."); aller("prof/parametres"); }
function exporter(){
  const b = new Blob([JSON.stringify(S, null, 1)], { type:"application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "simulog-"+aujourdhui()+".json"; document.body.appendChild(a); a.click(); a.remove();
}
function importer(){
  const f = $("pa-imp").files[0]; if (!f) { alert("Choisis un fichier."); return; }
  const r = new FileReader(); r.onload = function(){ try { const d = JSON.parse(r.result); if (!d.articles || !d.emplacements) throw 0; if (!confirm("Remplacer l'entrepôt de ce poste par ce fichier ?")) return; S = d; sauver(); flash("ok","Sauvegarde importée."); aller("tableau"); } catch(e){ alert("Fichier invalide."); } };
  r.readAsText(f);
}

/* ================= Démarrage ================= */
charger(); routeur();
