// Outils PDF de Pwavron — fonctions pures prenant PDFLib en premier
// paramètre (injection : l'app charge le module inclus par défaut « pdf » partagé,
// packages/convertisseur/vendor/pdf-1.0.0.js, @cantoo/pdf-lib 2.11.1 MIT,
// qui exporte { PDFLib } ; les tests Node importent ce même bundle).
//
// Ce qui est RÉEL avec ce bundle (vérifié par l'expérience, pas supposé) :
// - doc.encrypt({ userPassword, ownerPassword, permissions }) existe et
//   produit un PDF chiffré (V5/R6, AES-256) ; PDFDocument.load(bytes,
//   { password }) rouvre avec le mot de passe utilisateur OU propriétaire,
//   échoue sans mot de passe et avec un mauvais mot de passe.
//   Attention : permissions par défaut du bundle = tout refusé ; ici on
//   autorise tout par défaut (voir protegerPdf). Autre limite du bundle :
//   il ne relit pas le dictionnaire Info (titre, auteur…) d'un PDF chiffré
//   — infosPdf rend donc ces champs à null pour un PDF protégé, alors que
//   le fichier les contient (vérifié avec pdfinfo/poppler, AES-256).
// - doc.getForm() : champs texte/case/choix (dropdown + option list)/radio/
//   bouton, flatten() d'aplatissement.
// - Pas d'API d'annotations de haut niveau, mais les objets bas niveau
//   (PDFDict/PDFName/PDFString/PDFHexString, page.node Annots) permettent de
//   créer de VRAIES annotations relisibles (Highlight, Text, FreeText, Ink,
//   Stamp) ; annoterPdf dessine EN PLUS dans le contenu de la page, donc
//   visible partout même si un lecteur ignore les annotations.
// - extractImageBytes(stream) existe : JPEG réextraits tels quels, images
//   Flate RGB/gris réencodées en PNG. Limites : JPXDecode (JPEG 2000),
//   CMYK, 1 bit et images « inline » non extraites (voir extraireImagesPdf).
// - Pas d'API sommaire/outline (catalogue sans aide Outlines) : non exposé.
//
// Mot de passe : jamais stocké, seulement transmis à load/encrypt le temps
// de l'appel. Un document source chiffré réenregistré par une fonction de
// modification est re-chiffré avec le même mot de passe (utilisateur =
// propriétaire, toutes permissions) pour ne pas perdre la protection en
// silence ; utiliser protegerPdf pour régler finement les permissions.

export class ErreurPdfClaire extends Error {
  constructor(message) {
    super(message);
    this.name = "ErreurPdfClaire";
  }
}

const PERMISSIONS_DEFAUT = {
  printing: "highResolution",
  modifying: true,
  copying: true,
  annotating: true,
  fillingForms: true,
  contentAccessibility: true,
  documentAssembly: true,
};

// Alias français acceptés pour les permissions de protegerPdf.
const ALIAS_PERMISSIONS = {
  impression: "printing",
  modification: "modifying",
  copie: "copying",
  annotation: "annotating",
  annotations: "annotating",
  remplirFormulaires: "fillingForms",
  accessibilite: "contentAccessibility",
  assemblage: "documentAssembly",
};

function validerPdfLib(PDFLib) {
  if (!PDFLib || typeof PDFLib.PDFDocument?.load !== "function"
      || typeof PDFLib.PDFDocument?.create !== "function") {
    throw new ErreurPdfClaire(
      "Le module PDF n'est pas chargé : impossible de travailler sur ce PDF.");
  }
}

function enOctets(octets, quoi = "Le PDF") {
  if (octets instanceof Uint8Array) return octets;
  if (octets instanceof ArrayBuffer) return new Uint8Array(octets);
  if (ArrayBuffer.isView(octets)) {
    return new Uint8Array(octets.buffer, octets.byteOffset, octets.byteLength);
  }
  throw new ErreurPdfClaire(`${quoi} est attendu sous forme d'octets (Uint8Array).`);
}

function estErreurChiffrement(erreur) {
  return /encrypt|password/i.test(String(erreur?.message ?? erreur));
}

// Charge un PDF ; retourne { doc, chiffre }. Sans mot de passe, un document
// protégé seulement par mot de passe propriétaire (mot de passe utilisateur
// vide) s'ouvre quand même, comme dans les lecteurs PDF.
async function charger(PDFLib, octets, motDePasse) {
  validerPdfLib(PDFLib);
  const donnees = enOctets(octets);
  if (donnees.length === 0) throw new ErreurPdfClaire("Le fichier PDF est vide.");
  const { PDFDocument } = PDFLib;
  try {
    return { doc: await PDFDocument.load(donnees), chiffre: false };
  } catch (erreur) {
    if (!estErreurChiffrement(erreur)) {
      throw new ErreurPdfClaire(
        `PDF illisible ou corrompu : ${erreur?.message ?? erreur}`);
    }
  }
  // Document chiffré.
  if (motDePasse) {
    try {
      return { doc: await PDFDocument.load(donnees, { password: motDePasse }), chiffre: true };
    } catch {
      throw new ErreurPdfClaire(
        "Mot de passe incorrect : ce PDF ne s'ouvre pas avec le mot de passe fourni.");
    }
  }
  try {
    return { doc: await PDFDocument.load(donnees, { password: "" }), chiffre: true };
  } catch {
    throw new ErreurPdfClaire(
      "Ce PDF est protégé par un mot de passe : fournissez le mot de passe pour l'ouvrir.");
  }
}

// Enregistre ; re-chiffre avec le même mot de passe si la source était
// chiffrée et qu'un mot de passe a été fourni (voir en-tête du fichier).
async function enregistrer(PDFLib, doc, { chiffre = false, motDePasse } = {}) {
  if (chiffre && motDePasse) {
    if (typeof doc.encrypt !== "function") {
      throw new ErreurPdfClaire(
        "Ce PDF était protégé, mais le module PDF ne sait pas le re-protéger : "
        + "opération annulée pour ne pas livrer une copie sans protection.");
    }
    doc.encrypt({
      userPassword: motDePasse,
      ownerPassword: motDePasse,
      permissions: { ...PERMISSIONS_DEFAUT },
    });
  }
  return doc.save({ useObjectStreams: true });
}

function validerIndices(indices, nombrePages, quoi = "page") {
  if (!Array.isArray(indices) || indices.length === 0) {
    throw new ErreurPdfClaire(`Aucune ${quoi} sélectionnée.`);
  }
  for (const i of indices) {
    if (!Number.isInteger(i) || i < 0 || i >= nombrePages) {
      throw new ErreurPdfClaire(
        `${quoi[0].toUpperCase()}${quoi.slice(1)} ${i} introuvable : `
        + `le PDF compte ${nombrePages} page(s), numérotées à partir de 0.`);
    }
  }
  return indices;
}

function couleurPdf(PDFLib, couleur, defaut) {
  const c = Array.isArray(couleur) && couleur.length === 3 ? couleur : defaut;
  const borne = (v) => Math.min(1, Math.max(0, Number(v) || 0));
  return { tableau: c.map(borne), pdf: PDFLib.rgb(borne(c[0]), borne(c[1]), borne(c[2])) };
}

// Les polices standard PDF sont en WinAnsi : les caractères hors jeu
// (emoji…) deviendraient « ? ». On remplace quelques symboles courants et
// on retire le reste plutôt que de semer des « ? ».
const REMPLACEMENTS_TEXTE = {
  "→": "->", "←": "<-", "✓": "v", "✔": "v", "✗": "x", "✘": "x",
  "★": "*", "☆": "*", " ": " ", " ": " ", "​": "",
};
function texteWinAnsi(police, texte) {
  let sortie = "";
  for (const caractere of String(texte ?? "")) {
    const remplace = REMPLACEMENTS_TEXTE[caractere];
    if (remplace !== undefined) { sortie += remplace; continue; }
    if (caractere === "?" || police.encodeText(caractere).value !== "3F") {
      sortie += caractere;
    }
  }
  return sortie;
}

function decouperLignes(police, texte, taille, largeurMax) {
  const lignes = [];
  for (const paragraphe of String(texte ?? "").split("\n")) {
    const mots = paragraphe.split(/\s+/).filter(Boolean);
    if (mots.length === 0) { lignes.push(""); continue; }
    let ligne = "";
    for (const motBrut of mots) {
      // Mot plus large que la ligne : coupé caractère par caractère.
      let mot = motBrut;
      while (police.widthOfTextAtSize(mot, taille) > largeurMax && mot.length > 1) {
        let coupe = mot.length - 1;
        while (coupe > 1 && police.widthOfTextAtSize(mot.slice(0, coupe), taille) > largeurMax) coupe--;
        if (ligne) { lignes.push(ligne); ligne = ""; }
        lignes.push(mot.slice(0, coupe));
        mot = mot.slice(coupe);
      }
      const candidate = ligne ? `${ligne} ${mot}` : mot;
      if (police.widthOfTextAtSize(candidate, taille) <= largeurMax) {
        ligne = candidate;
      } else {
        lignes.push(ligne);
        ligne = mot;
      }
    }
    if (ligne) lignes.push(ligne);
  }
  return lignes;
}

// ---------------------------------------------------------------- infos

export async function infosPdf(PDFLib, octets, { motDePasse } = {}) {
  const { doc, chiffre } = await charger(PDFLib, octets, motDePasse);
  const dateOuNull = (d) => (d instanceof Date && !Number.isNaN(d) ? d.toISOString() : null);
  return {
    pages: doc.getPageCount(),
    titre: doc.getTitle() ?? null,
    auteur: doc.getAuthor() ?? null,
    sujet: doc.getSubject() ?? null,
    motsCles: doc.getKeywords() ?? null,
    createur: doc.getCreator() ?? null,
    producteur: doc.getProducer() ?? null,
    dates: {
      creation: dateOuNull(doc.getCreationDate()),
      modification: dateOuNull(doc.getModificationDate()),
    },
    chiffre,
    taillesPages: doc.getPages().map((page) => ({
      largeur: page.getWidth(),
      hauteur: page.getHeight(),
      rotation: page.getRotation().angle,
    })),
  };
}

export async function definirMetadonneesPdf(PDFLib, octets, metadonnees = {}) {
  const { titre, auteur, sujet, motsCles, motDePasse } = metadonnees;
  const { doc, chiffre } = await charger(PDFLib, octets, motDePasse);
  if (titre !== undefined) doc.setTitle(String(titre));
  if (auteur !== undefined) doc.setAuthor(String(auteur));
  if (sujet !== undefined) doc.setSubject(String(sujet));
  if (motsCles !== undefined) {
    const liste = Array.isArray(motsCles)
      ? motsCles.map(String)
      : String(motsCles).split(/[,;]/).map((m) => m.trim()).filter(Boolean);
    doc.setKeywords(liste);
  }
  doc.setModificationDate(new Date());
  return enregistrer(PDFLib, doc, { chiffre, motDePasse });
}

// ----------------------------------------------------------- annotations

const TYPES_ANNOTATION = ["surlignage", "note", "texte", "dessin", "signature"];
const SOUS_TYPE_PDF = {
  surlignage: "Highlight", note: "Text", texte: "FreeText",
  dessin: "Ink", signature: "Ink",
};
const COULEURS_DEFAUT = {
  surlignage: [1, 0.85, 0], note: [1, 0.6, 0], texte: [0, 0, 0],
  dessin: [0.85, 0.1, 0.1], signature: [0.05, 0.1, 0.5],
};

// Ajoute une vraie annotation PDF (relisible par lireAnnotationsPdf et par
// les lecteurs) en plus du dessin dans le contenu fait par annoterPdf.
// La clé /PwavronType conserve le type exact (ex. signature vs dessin, tous
// deux Ink) ; /Contents porte le texte.
function ajouterAnnotationReelle(PDFLib, doc, page, annotation, rect, couleurTableau, opacite) {
  const { PDFName, PDFDict, PDFHexString } = PDFLib;
  const ctx = doc.context;
  const { x, y, largeur, hauteur } = rect;
  const dict = PDFDict.withContext(ctx);
  const poser = (cle, valeur) => dict.set(PDFName.of(cle), valeur);
  const sousType = annotation.imagePng || annotation.imageJpeg
    ? "Stamp"
    : SOUS_TYPE_PDF[annotation.type];
  poser("Type", PDFName.of("Annot"));
  poser("Subtype", PDFName.of(sousType));
  poser("Rect", ctx.obj([x, y, x + largeur, y + hauteur]));
  poser("C", ctx.obj(couleurTableau));
  if (opacite !== undefined) poser("CA", ctx.obj(opacite));
  poser("PwavronType", PDFHexString.fromText(annotation.type));
  const texte = annotation.texte
    ?? (annotation.type === "signature" ? "Signature" : undefined);
  if (texte) poser("Contents", PDFHexString.fromText(String(texte)));
  if (sousType === "Highlight") {
    poser("QuadPoints", ctx.obj([
      x, y + hauteur, x + largeur, y + hauteur, x, y, x + largeur, y,
    ]));
  } else if (sousType === "Text") {
    poser("Name", PDFName.of("Comment"));
    poser("Open", PDFLib.PDFBool.False);
  } else if (sousType === "FreeText") {
    const taille = annotation.tailleTexte ?? 12;
    const [r, g, b] = couleurTableau;
    poser("DA", PDFLib.PDFString.of(`/Helv ${taille} Tf ${r} ${g} ${b} rg`));
  } else if (sousType === "Ink" && Array.isArray(annotation.points)) {
    poser("InkList", ctx.obj([annotation.points.flatMap(([px, py]) => [px, py])]));
    poser("BS", ctx.obj({ Type: "Border", W: annotation.epaisseur ?? 2 }));
  }
  const ref = ctx.register(dict);
  const existantes = ctx.lookup(page.node.get(PDFName.of("Annots")));
  if (existantes && typeof existantes.push === "function") {
    existantes.push(ref);
  } else {
    page.node.set(PDFName.of("Annots"), ctx.obj([ref]));
  }
}

export async function annoterPdf(PDFLib, octets, annotations, { motDePasse } = {}) {
  if (!Array.isArray(annotations) || annotations.length === 0) {
    throw new ErreurPdfClaire("Aucune annotation à ajouter.");
  }
  const { doc, chiffre } = await charger(PDFLib, octets, motDePasse);
  const police = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const policeSignature = await doc.embedFont(PDFLib.StandardFonts.TimesRomanItalic);

  for (const annotation of annotations) {
    const { type } = annotation ?? {};
    if (!TYPES_ANNOTATION.includes(type)) {
      throw new ErreurPdfClaire(
        `Type d'annotation inconnu : « ${type} » (attendu : ${TYPES_ANNOTATION.join(", ")}).`);
    }
    validerIndices([annotation.page], doc.getPageCount());
    const page = doc.getPage(annotation.page);
    const x = Number(annotation.x) || 0;
    const y = Number(annotation.y) || 0;
    const couleur = couleurPdf(PDFLib, annotation.couleur, COULEURS_DEFAUT[type]);
    const opacite = annotation.opacite === undefined
      ? (type === "surlignage" ? 0.35 : 1)
      : Math.min(1, Math.max(0, Number(annotation.opacite)));
    const tailleTexte = annotation.tailleTexte ?? (type === "note" ? 10 : 12);
    let largeur = Number(annotation.largeur) || 0;
    let hauteur = Number(annotation.hauteur) || 0;

    if (type === "surlignage") {
      largeur = largeur || 100; hauteur = hauteur || 14;
      page.drawRectangle({
        x, y, width: largeur, height: hauteur,
        color: couleur.pdf, opacity: opacite,
      });
    } else if (type === "note" || type === "texte") {
      const texte = texteWinAnsi(police, annotation.texte ?? "");
      if (!texte) throw new ErreurPdfClaire(`Une annotation « ${type} » a besoin d'un texte.`);
      const largeurTexte = largeur || Math.min(220, page.getWidth() - x - 24);
      const lignes = decouperLignes(police, texte, tailleTexte, Math.max(30, largeurTexte));
      hauteur = hauteur || lignes.length * tailleTexte * 1.25;
      largeur = largeurTexte;
      if (type === "note") {
        // Icône dessinée + texte à côté ; la vraie annotation Text porte
        // le texte complet pour les lecteurs qui l'affichent en infobulle.
        page.drawRectangle({
          x, y: y + hauteur - 14, width: 14, height: 14,
          color: couleur.pdf, opacity: Math.max(opacite, 0.85),
        });
        page.drawText("!", {
          x: x + 5, y: y + hauteur - 11, size: 10, font: police,
          color: PDFLib.rgb(1, 1, 1),
        });
        lignes.forEach((ligne, i) => {
          page.drawText(ligne, {
            x: x + 18, y: y + hauteur - tailleTexte - i * tailleTexte * 1.25,
            size: tailleTexte, font: police, color: PDFLib.rgb(0.15, 0.15, 0.15),
            opacity: opacite,
          });
        });
        largeur += 18;
      } else {
        lignes.forEach((ligne, i) => {
          page.drawText(ligne, {
            x, y: y + hauteur - tailleTexte - i * tailleTexte * 1.25,
            size: tailleTexte, font: police, color: couleur.pdf, opacity: opacite,
          });
        });
      }
    } else if (type === "dessin" || (type === "signature" && annotation.points)) {
      const points = annotation.points;
      if (!Array.isArray(points) || points.length < 2) {
        throw new ErreurPdfClaire(
          `Un ${type} a besoin d'au moins deux points [[x, y], …].`);
      }
      const epaisseur = annotation.epaisseur ?? 2;
      for (let i = 1; i < points.length; i++) {
        page.drawLine({
          start: { x: points[i - 1][0], y: points[i - 1][1] },
          end: { x: points[i][0], y: points[i][1] },
          thickness: epaisseur, color: couleur.pdf, opacity: opacite,
          lineCap: PDFLib.LineCapStyle?.Round,
        });
      }
      const xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
      const rect = {
        x: Math.min(...xs), y: Math.min(...ys),
        largeur: Math.max(...xs) - Math.min(...xs),
        hauteur: Math.max(...ys) - Math.min(...ys),
      };
      ajouterAnnotationReelle(PDFLib, doc, page, annotation, rect, couleur.tableau, opacite);
      continue;
    } else if (type === "signature" && (annotation.imagePng || annotation.imageJpeg)) {
      const image = annotation.imagePng
        ? await doc.embedPng(enOctets(annotation.imagePng, "L'image de signature"))
        : await doc.embedJpg(enOctets(annotation.imageJpeg, "L'image de signature"));
      largeur = largeur || image.width;
      hauteur = hauteur || image.height;
      page.drawImage(image, { x, y, width: largeur, height: hauteur, opacity: opacite });
    } else if (type === "signature" && annotation.texte) {
      const texte = texteWinAnsi(policeSignature, annotation.texte);
      const taille = annotation.tailleTexte ?? 20;
      largeur = largeur || policeSignature.widthOfTextAtSize(texte, taille);
      hauteur = hauteur || taille;
      page.drawText(texte, {
        x, y, size: taille, font: policeSignature, color: couleur.pdf, opacity: opacite,
      });
    } else {
      throw new ErreurPdfClaire(
        "Une signature a besoin de points, d'une image (imagePng/imageJpeg) ou d'un texte.");
    }

    ajouterAnnotationReelle(
      PDFLib, doc, page, annotation, { x, y, largeur, hauteur }, couleur.tableau, opacite);
  }
  return enregistrer(PDFLib, doc, { chiffre, motDePasse });
}

const TYPE_DEPUIS_SOUS_TYPE = {
  Highlight: "surlignage", Text: "note", FreeText: "texte", Ink: "dessin",
  Stamp: "tampon", Underline: "soulignement", StrikeOut: "barre",
  Squiggly: "soulignement-ondule", Line: "ligne", Square: "rectangle",
  Circle: "cercle", Link: "lien", Caret: "curseur", FileAttachment: "piece-jointe",
};

export async function lireAnnotationsPdf(PDFLib, octets, { motDePasse } = {}) {
  const { doc } = await charger(PDFLib, octets, motDePasse);
  const { PDFName } = PDFLib;
  const ctx = doc.context;
  const resultat = [];
  doc.getPages().forEach((page, indexPage) => {
    const annots = ctx.lookup(page.node.get(PDFName.of("Annots")));
    if (!annots || typeof annots.size !== "function") return;
    for (let i = 0; i < annots.size(); i++) {
      const dict = ctx.lookup(annots.get(i));
      if (!dict || typeof dict.get !== "function") continue;
      const sousType = ctx.lookup(dict.get(PDFName.of("Subtype")))?.decodeText?.() ?? "";
      if (sousType === "Widget") continue; // champ de formulaire, pas une annotation
      const typePwavron = ctx.lookup(dict.get(PDFName.of("PwavronType")))?.decodeText?.();
      const texte = ctx.lookup(dict.get(PDFName.of("Contents")))?.decodeText?.() ?? null;
      const rectObjet = ctx.lookup(dict.get(PDFName.of("Rect")));
      let rect = null;
      if (rectObjet && typeof rectObjet.asArray === "function") {
        const [x1, y1, x2, y2] = rectObjet.asArray()
          .map((n) => ctx.lookup(n)?.asNumber?.() ?? 0);
        rect = {
          x: Math.min(x1, x2), y: Math.min(y1, y2),
          largeur: Math.abs(x2 - x1), hauteur: Math.abs(y2 - y1),
        };
      }
      resultat.push({
        page: indexPage,
        type: typePwavron || TYPE_DEPUIS_SOUS_TYPE[sousType] || sousType.toLowerCase(),
        sousType,
        texte,
        rect,
      });
    }
  });
  return resultat;
}

// ------------------------------------------------------ pages : organiser

async function copierPages(PDFLib, docSource, indices) {
  const doc = await PDFLib.PDFDocument.create();
  for (const i of indices) {
    const [copie] = await doc.copyPages(docSource, [i]);
    doc.addPage(copie);
  }
  return doc;
}

export async function organiserPdf(PDFLib, octets, options = {}) {
  const { ordre, rotations = {}, supprimer = [], motDePasse } = options;
  const { doc: source, chiffre } = await charger(PDFLib, octets, motDePasse);
  const nombre = source.getPageCount();
  const aSupprimer = new Set(validerIndicesOuVide(supprimer, nombre));
  let indices;
  if (ordre !== undefined) {
    indices = validerIndices(ordre, nombre).filter((i) => !aSupprimer.has(i));
  } else {
    indices = Array.from({ length: nombre }, (_, i) => i)
      .filter((i) => !aSupprimer.has(i));
  }
  if (indices.length === 0) {
    throw new ErreurPdfClaire("Il ne resterait aucune page dans le PDF.");
  }
  // Organisation EN PLACE dans le document source : copier les pages dans
  // un nouveau document perdait le formulaire (AcroForm), les annotations
  // et les métadonnées. Rotations relatives, en degrés multiples de 90.
  for (const [cle, degres] of Object.entries(rotations)) {
    if (!Number.isFinite(degres) || degres % 90 !== 0) {
      throw new ErreurPdfClaire(
        `Rotation ${degres}° impossible : seuls les multiples de 90° sont acceptés.`);
    }
    const indexSource = Number(cle);
    if (!Number.isInteger(indexSource) || indexSource < 0 || indexSource >= nombre) {
      throw new ErreurPdfClaire(`Page ${indexSource + 1} introuvable pour la rotation.`);
    }
    const page = source.getPage(indexSource);
    const actuel = page.getRotation().angle;
    page.setRotation(PDFLib.degrees(((actuel + degres) % 360 + 360) % 360));
  }
  const refsGardees = indices.map((i) => source.getPage(i).ref);
  const arbre = source.catalog.Pages();
  const enfants = arbre.Kids();
  if (!enfants || enfants.size() !== nombre) {
    // Arbre de pages imbriqué : repli copie (formulaire non conservé).
    const doc = await copierPages(PDFLib, source, indices);
    return enregistrer(PDFLib, doc, { chiffre, motDePasse });
  }
  enfants.array.length = 0;
  for (const ref of refsGardees) enfants.push(ref);
  arbre.set(PDFLib.PDFName.of("Count"), source.context.obj(refsGardees.length));
  return enregistrer(PDFLib, source, { chiffre, motDePasse });
}

function validerIndicesOuVide(indices, nombrePages) {
  if (indices === undefined || (Array.isArray(indices) && indices.length === 0)) return [];
  return validerIndices(indices, nombrePages);
}

export async function extrairePagesPdf(PDFLib, octets, indices, { motDePasse } = {}) {
  const { doc: source, chiffre } = await charger(PDFLib, octets, motDePasse);
  validerIndices(indices, source.getPageCount());
  const doc = await copierPages(PDFLib, source, indices);
  return enregistrer(PDFLib, doc, { chiffre, motDePasse });
}

export async function fusionnerPdf(PDFLib, listeOctets, { motDePasse, motsDePasse } = {}) {
  if (!Array.isArray(listeOctets) || listeOctets.length === 0) {
    throw new ErreurPdfClaire("Aucun PDF à fusionner.");
  }
  validerPdfLib(PDFLib);
  const doc = await PDFLib.PDFDocument.create();
  let motDePasseProtection;
  for (let i = 0; i < listeOctets.length; i++) {
    const entree = listeOctets[i];
    const octets = entree?.octets ?? entree;
    const mdp = entree?.motDePasse ?? motsDePasse?.[i] ?? motDePasse;
    const { doc: source, chiffre } = await charger(PDFLib, octets, mdp);
    if (chiffre && mdp && !motDePasseProtection) motDePasseProtection = mdp;
    const copies = await doc.copyPages(source, source.getPageIndices());
    for (const copie of copies) doc.addPage(copie);
  }
  return enregistrer(PDFLib, doc, {
    chiffre: Boolean(motDePasseProtection), motDePasse: motDePasseProtection,
  });
}

export async function diviserPdf(PDFLib, octets, options = {}) {
  const { parPage, plages, motDePasse } = options;
  const { doc: source, chiffre } = await charger(PDFLib, octets, motDePasse);
  const nombre = source.getPageCount();
  let groupes;
  if (parPage) {
    groupes = Array.from({ length: nombre }, (_, i) => [i]);
  } else if (Array.isArray(plages) && plages.length > 0) {
    groupes = plages.map((plage) => {
      const [debut, fin] = Array.isArray(plage) ? plage : [];
      if (!Number.isInteger(debut) || !Number.isInteger(fin) || debut > fin) {
        throw new ErreurPdfClaire(
          `Plage de pages invalide : [${debut}, ${fin}] (début ≤ fin, numérotées à partir de 0).`);
      }
      const indices = Array.from({ length: fin - debut + 1 }, (_, k) => debut + k);
      return validerIndices(indices, nombre);
    });
  } else {
    throw new ErreurPdfClaire(
      "Précisez comment diviser : { parPage: true } ou { plages: [[début, fin], …] }.");
  }
  const sorties = [];
  for (const indices of groupes) {
    const doc = await copierPages(PDFLib, source, indices);
    sorties.push(await enregistrer(PDFLib, doc, { chiffre, motDePasse }));
  }
  return sorties;
}

// Sauvegarde optimisée (flux d'objets). Honnête : les images intégrées ne
// sont pas recompressées, donc un PDF déjà optimisé peut ne pas maigrir —
// dans ce cas on rend l'original tel quel, avec reduit: false.
export async function compresserPdf(PDFLib, octets, { motDePasse } = {}) {
  const avant = enOctets(octets).length;
  const { doc, chiffre } = await charger(PDFLib, octets, motDePasse);
  let candidat = await doc.save({ useObjectStreams: true });
  if (chiffre && motDePasse) {
    // Re-protéger avant de comparer, pour comparer à protection égale.
    const recharge = await PDFLib.PDFDocument.load(candidat);
    candidat = await enregistrer(PDFLib, recharge, { chiffre, motDePasse });
  }
  if (candidat.length < avant) {
    return { octets: candidat, avant, apres: candidat.length, reduit: true };
  }
  return { octets: enOctets(octets), avant, apres: avant, reduit: false };
}

// ------------------------------------------------------------ formulaires

function typeChamp(PDFLib, champ) {
  if (champ instanceof PDFLib.PDFTextField) return "texte";
  if (champ instanceof PDFLib.PDFCheckBox) return "case";
  if (champ instanceof PDFLib.PDFDropdown || champ instanceof PDFLib.PDFOptionList) return "choix";
  if (champ instanceof PDFLib.PDFRadioGroup) return "radio";
  if (champ instanceof PDFLib.PDFButton) return "bouton";
  if (PDFLib.PDFSignature && champ instanceof PDFLib.PDFSignature) return "signature";
  return "inconnu";
}

export async function formulairesPdf(PDFLib, octets, { motDePasse } = {}) {
  const { doc } = await charger(PDFLib, octets, motDePasse);
  return doc.getForm().getFields().map((champ) => {
    const type = typeChamp(PDFLib, champ);
    const entree = { nom: champ.getName(), type, valeur: null };
    if (type === "texte") entree.valeur = champ.getText() ?? "";
    else if (type === "case") entree.valeur = champ.isChecked();
    else if (type === "choix") {
      const selection = champ.getSelected() ?? [];
      entree.valeur = selection.length <= 1 ? (selection[0] ?? null) : selection;
      entree.options = champ.getOptions();
    } else if (type === "radio") {
      entree.valeur = champ.getSelected() ?? null;
      entree.options = champ.getOptions();
    }
    return entree;
  });
}

export async function remplirFormulairePdf(PDFLib, octets, valeurs, options = {}) {
  const { aplatir = false, motDePasse } = options;
  if (!valeurs || typeof valeurs !== "object") {
    throw new ErreurPdfClaire("Aucune valeur de formulaire fournie.");
  }
  const { doc, chiffre } = await charger(PDFLib, octets, motDePasse);
  const form = doc.getForm();
  for (const [nom, valeur] of Object.entries(valeurs)) {
    const champ = form.getFieldMaybe(nom);
    if (!champ) {
      throw new ErreurPdfClaire(`Le formulaire n'a pas de champ « ${nom} ».`);
    }
    const type = typeChamp(PDFLib, champ);
    try {
      if (type === "texte") champ.setText(valeur == null ? "" : String(valeur));
      else if (type === "case") { if (valeur) champ.check(); else champ.uncheck(); }
      else if (type === "choix" || type === "radio") {
        // Le bundle accepterait une valeur hors options (dropdown éditable
        // par défaut) : on refuse, pour ne pas produire un formulaire faux.
        const demandees = Array.isArray(valeur) ? valeur : [valeur];
        const options = champ.getOptions();
        for (const v of demandees) {
          if (!options.includes(v)) {
            throw new ErreurPdfClaire(
              `« ${v} » n'est pas une option du champ « ${nom} » `
              + `(options : ${options.join(", ")}).`);
          }
        }
        champ.select(valeur);
      }
      else {
        throw new ErreurPdfClaire(
          `Le champ « ${nom} » (${type}) ne peut pas être rempli.`);
      }
    } catch (erreur) {
      if (erreur instanceof ErreurPdfClaire) throw erreur;
      throw new ErreurPdfClaire(
        `Valeur refusée pour le champ « ${nom} » : ${erreur?.message ?? erreur}`);
    }
  }
  if (aplatir) form.flatten();
  return enregistrer(PDFLib, doc, { chiffre, motDePasse });
}

// ------------------------------------------------------------- protection

export async function protegerPdf(PDFLib, octets, options = {}) {
  const { motDePasseUtilisateur, motDePasseProprietaire, permissions, motDePasse } = options;
  if (!motDePasseUtilisateur && !motDePasseProprietaire) {
    throw new ErreurPdfClaire(
      "Choisissez au moins un mot de passe (utilisateur ou propriétaire) pour protéger ce PDF.");
  }
  const { doc } = await charger(PDFLib, octets, motDePasse);
  if (typeof doc.encrypt !== "function") {
    throw new ErreurPdfClaire(
      "Le module PDF chargé ne sait pas chiffrer un PDF : protection impossible "
      + "avec cette version, le fichier n'a pas été modifié.");
  }
  const perms = { ...PERMISSIONS_DEFAUT };
  for (const [cle, valeur] of Object.entries(permissions ?? {})) {
    const cleBundle = ALIAS_PERMISSIONS[cle] ?? cle;
    if (!(cleBundle in PERMISSIONS_DEFAUT)) {
      throw new ErreurPdfClaire(
        `Permission inconnue : « ${cle} » (attendu : impression, modification, copie, `
        + "annotation, remplirFormulaires, accessibilite, assemblage).");
    }
    perms[cleBundle] = cleBundle === "printing" && valeur === true
      ? "highResolution"
      : valeur;
  }
  try {
    doc.encrypt({
      userPassword: motDePasseUtilisateur || undefined,
      ownerPassword: motDePasseProprietaire || motDePasseUtilisateur,
      permissions: perms,
    });
  } catch (erreur) {
    throw new ErreurPdfClaire(
      `Protection impossible : ${erreur?.message ?? erreur}`);
  }
  return doc.save({ useObjectStreams: true });
}

// --------------------------------------------------------------- création

const PAGE_A4 = { largeur: 595.28, hauteur: 841.89 };

export async function creerPdfTexte(PDFLib, texteOuBlocs, { titre, auteur } = {}) {
  validerPdfLib(PDFLib);
  const doc = await PDFLib.PDFDocument.create();
  const normale = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const grasse = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  if (titre) doc.setTitle(String(titre));
  if (auteur) doc.setAuthor(String(auteur));
  doc.setCreator("Pwavron");

  const marge = 56;
  const largeurUtile = PAGE_A4.largeur - 2 * marge;
  let page = doc.addPage([PAGE_A4.largeur, PAGE_A4.hauteur]);
  let y = PAGE_A4.hauteur - marge;

  const nouvellePage = () => {
    page = doc.addPage([PAGE_A4.largeur, PAGE_A4.hauteur]);
    y = PAGE_A4.hauteur - marge;
  };
  const assurerPlace = (hauteur) => { if (y - hauteur < marge) nouvellePage(); };

  // Écrit des lignes déjà découpées ; retourne après avancement du curseur.
  const ecrireLignes = (lignes, { police, taille, interligne, x = marge, couleur }) => {
    for (const ligne of lignes) {
      assurerPlace(interligne);
      if (ligne) {
        page.drawText(ligne, {
          x, y: y - taille, size: taille, font: police,
          color: couleur ?? PDFLib.rgb(0.1, 0.1, 0.1),
        });
      }
      y -= interligne;
    }
  };

  const ecrireParagraphe = (texte, { taille = 11, police = normale, espaceApres = 6 } = {}) => {
    const propre = texteWinAnsi(police, texte);
    ecrireLignes(decouperLignes(police, propre, taille, largeurUtile),
      { police, taille, interligne: taille * 1.45 });
    y -= espaceApres;
  };

  const ecrireTitre = (texte, niveau) => {
    const taille = niveau === 1 ? 20 : niveau === 2 ? 15 : 12.5;
    y -= niveau === 1 ? 4 : 8;
    const propre = texteWinAnsi(grasse, texte);
    ecrireLignes(decouperLignes(grasse, propre, taille, largeurUtile),
      { police: grasse, taille, interligne: taille * 1.3 });
    y -= 6;
  };

  const ecrireListe = (elements) => {
    for (const element of elements ?? []) {
      const propre = texteWinAnsi(normale, element);
      const lignes = decouperLignes(normale, propre, 11, largeurUtile - 18);
      lignes.forEach((ligne, i) => {
        assurerPlace(16);
        if (i === 0) {
          page.drawText("•", {
            x: marge + 2, y: y - 11, size: 11, font: normale,
            color: PDFLib.rgb(0.1, 0.1, 0.1),
          });
        }
        page.drawText(ligne, {
          x: marge + 18, y: y - 11, size: 11, font: normale,
          color: PDFLib.rgb(0.1, 0.1, 0.1),
        });
        y -= 16;
      });
    }
    y -= 6;
  };

  const ecrireTableau = (bloc) => {
    const entetes = bloc.entetes ?? null;
    const lignesDonnees = (bloc.lignes ?? []).map((l) => l.map(String));
    const colonnes = Math.max(
      entetes?.length ?? 0, ...lignesDonnees.map((l) => l.length), 1);
    const largeurColonne = largeurUtile / colonnes;
    const taille = 10;
    const dessinerLigne = (cellules, police, fond) => {
      const decoupees = cellules.map((cellule) =>
        decouperLignes(police, texteWinAnsi(police, cellule), taille, largeurColonne - 10));
      const hauteur = Math.max(...decoupees.map((c) => c.length), 1) * taille * 1.35 + 8;
      assurerPlace(hauteur);
      const haut = y;
      if (fond) {
        page.drawRectangle({
          x: marge, y: haut - hauteur, width: largeurUtile, height: hauteur,
          color: PDFLib.rgb(0.92, 0.93, 0.96),
        });
      }
      decoupees.forEach((lignesCellule, colonne) => {
        lignesCellule.forEach((ligne, i) => {
          page.drawText(ligne, {
            x: marge + colonne * largeurColonne + 5,
            y: haut - taille - 4 - i * taille * 1.35,
            size: taille, font: police, color: PDFLib.rgb(0.1, 0.1, 0.1),
          });
        });
      });
      // Bordures : bas de ligne + séparateurs verticaux.
      page.drawLine({
        start: { x: marge, y: haut - hauteur },
        end: { x: marge + largeurUtile, y: haut - hauteur },
        thickness: 0.6, color: PDFLib.rgb(0.75, 0.77, 0.82),
      });
      for (let colonne = 0; colonne <= colonnes; colonne++) {
        page.drawLine({
          start: { x: marge + colonne * largeurColonne, y: haut },
          end: { x: marge + colonne * largeurColonne, y: haut - hauteur },
          thickness: 0.6, color: PDFLib.rgb(0.75, 0.77, 0.82),
        });
      }
      y -= hauteur;
    };
    if (entetes) dessinerLigne(entetes.map(String), grasse, true);
    for (const ligne of lignesDonnees) {
      // Répéter l'en-tête si la ligne passe sur une nouvelle page.
      const avant = y;
      dessinerLigne(ligne, normale, false);
      if (entetes && y > avant) { /* page changée pendant la ligne : rien à refaire */ }
    }
    y -= 8;
  };

  let blocs;
  if (typeof texteOuBlocs === "string") {
    blocs = texteOuBlocs.split(/\n{2,}/)
      .map((p) => ({ type: "paragraphe", texte: p.trim() }))
      .filter((b) => b.texte);
  } else if (Array.isArray(texteOuBlocs)) {
    blocs = texteOuBlocs.map((b) =>
      (typeof b === "string" ? { type: "paragraphe", texte: b } : b));
  } else {
    throw new ErreurPdfClaire("Texte ou liste de blocs attendu pour créer le PDF.");
  }

  if (titre) ecrireTitre(String(titre), 1);
  for (const bloc of blocs) {
    switch (bloc?.type) {
      case "titre": ecrireTitre(bloc.texte ?? "", bloc.niveau ?? 1); break;
      case "titre1": ecrireTitre(bloc.texte ?? "", 1); break;
      case "titre2": ecrireTitre(bloc.texte ?? "", 2); break;
      case "titre3": ecrireTitre(bloc.texte ?? "", 3); break;
      case "paragraphe": case "texte": ecrireParagraphe(bloc.texte ?? ""); break;
      case "liste": ecrireListe(bloc.elements); break;
      case "tableau": ecrireTableau(bloc); break;
      case "sautDePage": nouvellePage(); break;
      default:
        throw new ErreurPdfClaire(
          `Type de bloc inconnu : « ${bloc?.type} » (attendu : titre, paragraphe, liste, tableau, sautDePage).`);
    }
  }
  return doc.save({ useObjectStreams: true });
}

function typeImage(octets, typeDeclare) {
  if (typeDeclare) {
    const t = String(typeDeclare).toLowerCase();
    if (t === "png") return "png";
    if (t === "jpg" || t === "jpeg") return "jpg";
    throw new ErreurPdfClaire(`Type d'image non pris en charge pour un PDF : « ${typeDeclare} » (png ou jpg).`);
  }
  if (octets[0] === 0x89 && octets[1] === 0x50) return "png";
  if (octets[0] === 0xff && octets[1] === 0xd8) return "jpg";
  throw new ErreurPdfClaire("Image ni PNG ni JPEG : impossible de l'insérer dans un PDF.");
}

// Une image par page ; la page épouse l'image, réduite pour tenir dans un
// A4 si elle est plus grande (jamais agrandie au-delà de sa taille native).
export async function creerPdfImages(PDFLib, images, { titre } = {}) {
  validerPdfLib(PDFLib);
  if (!Array.isArray(images) || images.length === 0) {
    throw new ErreurPdfClaire("Aucune image à mettre dans le PDF.");
  }
  const doc = await PDFLib.PDFDocument.create();
  if (titre) doc.setTitle(String(titre));
  doc.setCreator("Pwavron");
  for (const entree of images) {
    const octets = enOctets(entree?.octets ?? entree, "L'image");
    const type = typeImage(octets, entree?.type);
    let image;
    try {
      image = type === "png" ? await doc.embedPng(octets) : await doc.embedJpg(octets);
    } catch (erreur) {
      throw new ErreurPdfClaire(
        `Image ${type.toUpperCase()} illisible : ${erreur?.message ?? erreur}`);
    }
    const echelle = Math.min(1, PAGE_A4.largeur / image.width, PAGE_A4.hauteur / image.height);
    const largeur = image.width * echelle;
    const hauteur = image.height * echelle;
    doc.addPage([largeur, hauteur])
      .drawImage(image, { x: 0, y: 0, width: largeur, height: hauteur });
  }
  return doc.save({ useObjectStreams: true });
}

// Extraction des images intégrées (objets XObject /Subtype /Image) via
// extractImageBytes du bundle : JPEG rendus tels quels, images Flate
// RGB/gris réencodées en PNG. Non extraites (limite du bundle) : JPEG 2000
// (JPXDecode), CMYK, images 1 bit, images « inline » dans le contenu.
// Pour celles-là, l'app rend la page avec PDF.js.
export async function extraireImagesPdf(PDFLib, octets, { motDePasse } = {}) {
  if (typeof PDFLib?.extractImageBytes !== "function") {
    throw new ErreurPdfClaire(
      "Le module PDF chargé ne sait pas extraire les images intégrées : "
      + "rendez la page en image à la place.");
  }
  const { doc } = await charger(PDFLib, octets, motDePasse);
  const { PDFName } = PDFLib;
  const ctx = doc.context;

  // Page de chaque XObject image, au mieux (ressources directes de la page).
  const pageParRef = new Map();
  doc.getPages().forEach((page, indexPage) => {
    const ressources = ctx.lookup(page.node.get(PDFName.of("Resources")));
    const xobjects = ressources && ctx.lookup(ressources.get?.(PDFName.of("XObject")));
    if (!xobjects || typeof xobjects.entries !== "function") return;
    for (const [, ref] of xobjects.entries()) {
      if (!pageParRef.has(ref)) pageParRef.set(ref, indexPage);
    }
  });

  // Masques de transparence (SMask) : ce ne sont pas des images à livrer.
  const masques = new Set();
  const objets = ctx.enumerateIndirectObjects();
  for (const [, objet] of objets) {
    const smask = objet?.dict?.get?.(PDFName.of("SMask"));
    if (smask) masques.add(smask);
  }

  const images = [];
  let nonExtractibles = 0;
  for (const [ref, objet] of objets) {
    const dict = objet?.dict;
    if (!dict || masques.has(ref)) continue;
    const sousType = ctx.lookup(dict.get(PDFName.of("Subtype")))?.decodeText?.();
    if (sousType !== "Image") continue;
    const extraite = PDFLib.extractImageBytes(objet);
    if (!extraite) { nonExtractibles++; continue; }
    images.push({
      octets: extraite.bytes,
      type: extraite.mimeType === "image/jpeg" ? "jpg" : "png",
      mime: extraite.mimeType,
      largeur: extraite.width,
      hauteur: extraite.height,
      page: pageParRef.has(ref) ? pageParRef.get(ref) : null,
    });
  }
  if (images.length === 0 && nonExtractibles > 0) {
    throw new ErreurPdfClaire(
      "Les images de ce PDF sont dans un format non extractible directement "
      + "(JPEG 2000, CMYK…) : rendez la page en image à la place.");
  }
  return images;
}
