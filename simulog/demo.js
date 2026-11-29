// Données de démonstration SimuLog — entrepôt ÔFil de l'eau (articles de sport)
function donneesDemo(){
  const articles = [
    ["KR-RUN42","Chaussures running Kicko T42","paire",6,4.8,"A",24,"Kicko Ltd"],
    ["KR-RUN43","Chaussures running Kicko T43","paire",6,4.9,"A",24,"Kicko Ltd"],
    ["KR-RUN44","Chaussures running Kicko T44","paire",6,5.0,"A",18,"Kicko Ltd"],
    ["KR-TRAIL40","Chaussures trail Kicko T40","paire",6,5.4,"B",12,"Kicko Ltd"],
    ["KR-TRAIL41","Chaussures trail Kicko T41","paire",6,5.5,"B",12,"Kicko Ltd"],
    ["KR-KID30","Baskets enfant Kicko T30","paire",8,3.2,"B",16,"Kicko Ltd"],
    ["KR-KID32","Baskets enfant Kicko T32","paire",8,3.4,"C",8,"Kicko Ltd"],
    ["SPX-TSHIRT-S","T-shirt technique Sportex S","pièce",20,3.0,"A",40,"Sportex"],
    ["SPX-TSHIRT-M","T-shirt technique Sportex M","pièce",20,3.2,"A",60,"Sportex"],
    ["SPX-TSHIRT-L","T-shirt technique Sportex L","pièce",20,3.4,"A",40,"Sportex"],
    ["SPX-SHORT-M","Short running Sportex M","pièce",20,2.6,"B",20,"Sportex"],
    ["SPX-SHORT-L","Short running Sportex L","pièce",20,2.8,"B",20,"Sportex"],
    ["SPX-SWEAT-M","Sweat Sportex M","pièce",10,6.0,"C",10,"Sportex"],
    ["SPX-SWEAT-L","Sweat Sportex L","pièce",10,6.2,"C",10,"Sportex"],
    ["SPX-LEGG-M","Legging sport Sportex M","pièce",20,2.4,"B",20,"Sportex"],
    ["BAL-FOOT5","Ballon football taille 5","pièce",10,4.5,"A",20,"Ballonia"],
    ["BAL-FOOT4","Ballon football taille 4","pièce",10,4.0,"C",10,"Ballonia"],
    ["BAL-BASK7","Ballon basket taille 7","pièce",8,5.0,"B",8,"Ballonia"],
    ["BAL-VOLL","Ballon volley","pièce",10,3.0,"C",5,"Ballonia"],
    ["BAL-HAND2","Ballon handball taille 2","pièce",10,3.8,"C",5,"Ballonia"],
    ["ACC-GOURDE","Gourde 750 ml","pièce",24,6.0,"A",48,"Accessport"],
    ["ACC-SAC20","Sac à dos sport 20 L","pièce",10,5.5,"B",10,"Accessport"],
    ["ACC-CHAUSS","Chaussettes sport (lot de 3)","lot",30,3.0,"A",60,"Accessport"],
    ["ACC-CASQ","Casquette running","pièce",25,2.0,"C",10,"Accessport"],
    ["ACC-TAPIS","Tapis de yoga","pièce",6,7.2,"B",6,"Accessport"],
    ["ACC-CORDE","Corde à sauter","pièce",20,2.5,"C",10,"Accessport"],
    ["FIT-HALT2","Haltères 2 kg (paire)","paire",6,13.0,"B",6,"Fitpro"],
    ["FIT-HALT5","Haltères 5 kg (paire)","paire",4,21.0,"C",4,"Fitpro"],
    ["FIT-ELAST","Bandes élastiques (kit)","kit",12,3.6,"B",12,"Fitpro"],
    ["FIT-BALL","Ballon de gym 65 cm","pièce",6,7.8,"C",6,"Fitpro"]
  ].map(function(a){ return { code:a[0], des:a[1], unite:a[2], colis:a[3], poidsColis:a[4], abc:a[5], secu:a[6], fournisseur:a[7] }; });

  const emplacements = genererEmplacements(["A","B","C","D"], 2, 0, 5, 2);
  // Stock initial : un emplacement par article
  const stock = [];
  const libres = emplacements.filter(function(e){ return e.type === "stock"; });
  const adrPour = { A:[], B:[], C:[] };
  libres.forEach(function(e){ if (e.niveau <= 1) adrPour.A.push(e.adr); else if (e.niveau <= 3) adrPour.B.push(e.adr); else adrPour.C.push(e.adr); });
  // Répartir les articles sur les 4 allées plutôt que de tout mettre dans l'allée A
  ["A","B","C"].forEach(function(k){ adrPour[k].sort(function(x,y){ const px = x.split("-"), py = y.split("-"); return (px[3]+px[2]+px[1]+px[0]) < (py[3]+py[2]+py[1]+py[0]) ? -1 : 1; }); });
  const quantites = [36,30,24,18,12,40,16,120,160,100,60,40,30,20,40,50,20,24,10,10,96,20,150,25,12,20,12,8,24,6];
  articles.forEach(function(a, i){
    const liste = adrPour[a.abc].length ? adrPour[a.abc] : adrPour.B;
    stock.push({ art:a.code, adr:liste.shift(), qte:quantites[i], lot:"", dlc:"" });
  });

  return {
    version:1,
    config:{ nom:"Entrepôt ÔFil de l'eau", pin:"prof", seuilAlerteParDefaut:10 },
    articles:articles,
    emplacements:emplacements,
    stock:stock,
    tiers:{
      fournisseurs:["Kicko Ltd","Sportex","Ballonia","Accessport","Fitpro"],
      clients:["Magasin 12 – Versailles","Magasin 7 – Saint-Germain","Magasin 21 – Poissy","Magasin 3 – Cergy","Client web"],
      transporteurs:["Transport Express+","RoutiLog","DHL Freight","Messagerie Colis+"]
    },
    receptions:[
      { id:"REC-0001", fournisseur:"Kicko Ltd", transporteur:"DHL Freight", datePrevue:aujourdhui(), commandeFournisseur:"CF-2026-118", statut:"attendue",
        lignes:[["KR-RUN42",48],["KR-RUN43",48],["KR-TRAIL40",24],["KR-KID32",24]].map(function(l){ return { art:l[0], attendu:l[1] }; }) },
      { id:"REC-0002", fournisseur:"Sportex", transporteur:"Transport Express+", datePrevue:aujourdhui(), commandeFournisseur:"CF-2026-121", statut:"attendue",
        lignes:[["SPX-TSHIRT-M",100],["SPX-SHORT-L",40],["SPX-LEGG-M",40]].map(function(l){ return { art:l[0], attendu:l[1] }; }) }
    ],
    commandes:[
      { id:"CMD-0001", client:"Magasin 12 – Versailles", dateLivraison:aujourdhui(), priorite:"normale", statut:"a_preparer",
        lignes:[["KR-RUN42",12],["KR-RUN43",6],["SPX-TSHIRT-M",20],["SPX-SHORT-L",10],["BAL-FOOT5",4]].map(function(l){ return { art:l[0], qte:l[1] }; }) },
      { id:"CMD-0002", client:"Magasin 7 – Saint-Germain", dateLivraison:aujourdhui(), priorite:"normale", statut:"a_preparer",
        lignes:[["ACC-GOURDE",24],["ACC-CHAUSS",30],["SPX-TSHIRT-L",20]].map(function(l){ return { art:l[0], qte:l[1] }; }) },
      { id:"CMD-0003", client:"Magasin 21 – Poissy", dateLivraison:aujourdhui(), priorite:"normale", statut:"a_preparer",
        lignes:[["KR-TRAIL41",6],["SPX-SWEAT-M",10],["ACC-SAC20",5],["FIT-ELAST",6]].map(function(l){ return { art:l[0], qte:l[1] }; }) },
      { id:"CMD-0004", client:"Client web", dateLivraison:aujourdhui(), priorite:"urgente", statut:"a_preparer",
        lignes:[["ACC-TAPIS",1],["FIT-HALT2",1],["ACC-GOURDE",2]].map(function(l){ return { art:l[0], qte:l[1] }; }) }
    ],
    rangements:[], inventaires:[], mouvements:[],
    compteurs:{ REC:2, CMD:4, RNG:0, INV:0, BL:0, MVT:0 }
  };
}

function genererEmplacements(allees, travees, nivMin, nivMax, positions){
  const liste = [
    { adr:"QUAI-REC", type:"quai", libelle:"Quai de réception" },
    { adr:"QUAI-EXP", type:"quai", libelle:"Quai d'expédition" },
    { adr:"QUARANTAINE", type:"quai", libelle:"Zone de quarantaine (produits bloqués)" }
  ];
  allees.forEach(function(a){
    for (let t = 1; t <= travees; t++) for (let n = nivMin; n <= nivMax; n++) for (let p = 1; p <= positions; p++) {
      liste.push({ adr:a+"-"+String(t).padStart(2,"0")+"-"+n+"-"+p, allee:a, travee:t, niveau:n, position:p, type:"stock" });
    }
  });
  return liste;
}
function aujourdhui(){ return new Date().toISOString().slice(0,10); }
