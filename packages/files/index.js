// Module fichiers et dossiers partagé Pwavron.
// Code original, aucune dépendance. browser-fs-access (Apache-2.0) a été
// audité le 2026-12-28 puis écarté : il ne couvre que l'ouverture et
// l'enregistrement de fichiers, renvoie des listes de File et masque les
// handles de dossier dont ce module a besoin (parcours, écriture,
// renommage, copie, suppression, mémorisation). L'API native de Chrome est
// donc enveloppée directement, avec des replis honnêtes ailleurs :
// espace interne OPFS, import par sélection, export par téléchargement
// ou partage. Aucun faux semblant : chaque capacité est détectée et
// annoncée telle quelle aux applications.

export class ErreurFichiers extends Error {
  constructor(message, code = "inconnue") {
    super(message);
    this.name = "ErreurFichiers";
    this.code = code;
  }
}

const MESSAGES = {
  AbortError: "Action annulée.",
  NotAllowedError: "Autorisation refusée pour ce dossier. Choisissez-le à nouveau pour redonner l'accès.",
  SecurityError: "Le navigateur bloque l'accès à ce dossier, souvent parce qu'il est sensible ou système. Choisissez un autre dossier.",
  NotFoundError: "Élément introuvable : il a peut-être été déplacé ou supprimé entre-temps.",
  InvalidModificationError: "Modification impossible : un élément du même nom existe peut-être déjà, ou le dossier n'est pas vide.",
  QuotaExceededError: "Espace de stockage insuffisant pour terminer l'opération.",
  NoModificationAllowedError: "Modification refusée : le fichier est peut-être ouvert ailleurs ou en lecture seule.",
  TypeMismatchError: "Type inattendu : un fichier et un dossier portent peut-être le même nom.",
};

export function normaliserErreur(erreur, contexte = "") {
  if (erreur instanceof ErreurFichiers) return erreur;
  const message = MESSAGES[erreur?.name]
    ?? (erreur?.message ? `Opération impossible : ${erreur.message}` : "Opération impossible.");
  return new ErreurFichiers(contexte ? `${contexte} ${message}` : message, erreur?.name ?? "inconnue");
}

export function capacitesFichiers(env = globalThis) {
  const nav = env.navigator ?? {};
  return {
    dossierDirect: typeof env.showDirectoryPicker === "function",
    fichiersDirects: typeof env.showOpenFilePicker === "function",
    espaceInterne: typeof nav.storage?.getDirectory === "function",
    partageFichiers: typeof nav.share === "function" && typeof nav.canShare === "function",
    memorisationDossier: typeof env.indexedDB !== "undefined",
  };
}

export function validerNom(nom) {
  const propre = String(nom ?? "").trim();
  if (!propre) throw new ErreurFichiers("Le nom ne peut pas être vide.", "nom-vide");
  if (propre === "." || propre === ".." || /[/\\]/.test(propre) || propre.includes("\0")) {
    throw new ErreurFichiers("Le nom ne peut pas contenir « / » ni « \\ », ni être « . » ou « .. ».", "nom-invalide");
  }
  if (propre.length > 255) throw new ErreurFichiers("Le nom est trop long (255 caractères maximum).", "nom-trop-long");
  return propre;
}

export function formaterTaille(octets) {
  if (!Number.isFinite(octets) || octets < 0) return "taille inconnue";
  if (octets < 1024) return `${octets} o`;
  const unites = ["Kio", "Mio", "Gio", "Tio"];
  let valeur = octets / 1024;
  let unite = unites[0];
  for (let i = 1; i < unites.length && valeur >= 1024; i++) { valeur /= 1024; unite = unites[i]; }
  return `${valeur.toLocaleString("fr-FR", { maximumFractionDigits: valeur < 10 ? 1 : 0 })} ${unite}`;
}

const CATEGORIES = [
  ["image", ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "bmp", "ico", "heic", "heif", "tiff", "tif"]],
  ["audio", ["mp3", "ogg", "opus", "wav", "flac", "m4a", "aac", "weba", "mid", "midi"]],
  ["video", ["mp4", "webm", "mkv", "mov", "avi", "m4v"]],
  ["document", ["pdf", "odt", "docx", "doc", "rtf", "txt", "md", "ods", "xlsx", "odp", "pptx", "epub"]],
  ["code", ["js", "mjs", "ts", "html", "css", "json", "py", "java", "kt", "c", "h", "cpp", "rs", "go", "sh", "xml", "yml", "yaml", "toml"]],
  ["archive", ["zip", "7z", "rar", "tar", "gz", "xz", "bz2"]],
];
export function categorieFichier(nom) {
  const extension = String(nom).split(".").pop()?.toLowerCase() ?? "";
  for (const [categorie, extensions] of CATEGORIES) {
    if (extensions.includes(extension)) return categorie;
  }
  return "fichier";
}
export function extensionFichier(nom) {
  const morceaux = String(nom).split(".");
  return morceaux.length > 1 ? morceaux.pop().toLowerCase() : "";
}

// Registre des ouvreurs : point d'extension pour les futures applications
// Pwavron (lecteur, éditeur de code, documents). Tant qu'aucune application
// n'enregistre d'ouvreur pour une catégorie, ouvreurPour renvoie null et
// l'interface doit le dire honnêtement.
const ouvreurs = new Map();
const ouvreursParExtension = new Map();
export function enregistrerOuvreur(categorie, ouvreur) { ouvreurs.set(categorie, ouvreur); }
// Ouvreur fin par extensions, prioritaire sur la catégorie : l'Éditeur de code
// ouvre les fichiers texte sans revendiquer PDF ou DOCX, par exemple.
export function enregistrerOuvreurPourExtensions(extensions, ouvreur) {
  for (const extension of extensions) ouvreursParExtension.set(extension.toLowerCase(), ouvreur);
}
export function ouvreurPour(nom) {
  return ouvreursParExtension.get(extensionFichier(nom))
    ?? ouvreurs.get(categorieFichier(nom)) ?? null;
}

// Passage d'un fichier d'une application à une autre (Gestionnaire de
// fichiers vers Éditeur de code) : un handle ne voyage pas dans une URL, donc la
// demande est déposée en stockage local même origine ; l'application
// cible rouvre le dossier mémorisé ou l'espace interne et résout le
// chemin. Aucune donnée ne quitte l'appareil.
export const CLE_OUVERTURE_EN_ATTENTE = "pwavron-beta:ouverture-en-attente";
export function preparerOuverture(infos) {
  try {
    localStorage.setItem(CLE_OUVERTURE_EN_ATTENTE,
      JSON.stringify({ ...infos, horodatage: Date.now() }));
    return true;
  } catch { return false; }
}
export function lireOuvertureEnAttente({ consommer = true } = {}) {
  try {
    const brut = localStorage.getItem(CLE_OUVERTURE_EN_ATTENTE);
    if (!brut) return null;
    if (consommer) localStorage.removeItem(CLE_OUVERTURE_EN_ATTENTE);
    const infos = JSON.parse(brut);
    // Une demande vieille de plus d'une heure est périmée.
    if (!infos?.nom || Date.now() - (infos.horodatage ?? 0) > 3_600_000) return null;
    return infos;
  } catch { return null; }
}

export function trierEntrees(entrees, tri = "nom") {
  const copie = [...entrees];
  const parNom = (a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true, sensitivity: "base" });
  copie.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
    if (tri === "date") return (b.modifieLe ?? 0) - (a.modifieLe ?? 0) || parNom(a, b);
    if (tri === "taille") return (b.taille ?? 0) - (a.taille ?? 0) || parNom(a, b);
    if (tri === "type") return categorieFichier(a.nom).localeCompare(categorieFichier(b.nom)) || parNom(a, b);
    return parNom(a, b);
  });
  return copie;
}

export function filtrerEntrees(entrees, { recherche = "", afficherCaches = false } = {}) {
  const aiguille = recherche.trim().toLocaleLowerCase("fr");
  return entrees.filter((entree) => {
    if (!afficherCaches && entree.nom.startsWith(".")) return false;
    return !aiguille || entree.nom.toLocaleLowerCase("fr").includes(aiguille);
  });
}

// Un dossier manipulable, vrai dossier de l'appareil choisi sous Chrome ou
// espace interne OPFS. Les entrées portent handle, parent et segments.
export class DossierPwavron {
  constructor(handle, { nom = handle?.name ?? "Dossier", type = "reel", segments = [] } = {}) {
    this.handle = handle;
    this.nom = nom;
    this.type = type;
    this.segments = segments;
  }
  get chemin() { return this.segments.join("/"); }

  // metadonnees:false évite un getFile() par fichier, le coût dominant
  // d'un gros dossier : taille et date s'enrichissent ensuite, par lots.
  // surEntree reçoit chaque entrée dès qu'elle est vue (affichage
  // progressif) ; signal annule le parcours.
  async lister({ metadonnees = true, surEntree = null, signal = null } = {}) {
    const entrees = [];
    try {
      for await (const [nom, handle] of this.handle.entries()) {
        if (signal?.aborted) break;
        const entree = { nom, kind: handle.kind, handle, parent: this, segments: [...this.segments, nom] };
        if (metadonnees && handle.kind === "file") {
          try {
            const fichier = await handle.getFile();
            entree.taille = fichier.size;
            entree.modifieLe = fichier.lastModified;
            entree.typeMime = fichier.type;
          } catch { /* métadonnées indisponibles */ }
        }
        entrees.push(entree);
        surEntree?.(entree);
      }
    } catch (erreur) { throw normaliserErreur(erreur, "Lecture du dossier impossible."); }
    return entrees;
  }
  async enrichirMetadonnees(entrees, { signal = null, surLot = null } = {}) {
    const aFaire = entrees.filter((e) => e.kind === "file" && e.taille === undefined && e.handle?.getFile);
    for (let i = 0; i < aFaire.length; i += 32) {
      if (signal?.aborted) break;
      await Promise.all(aFaire.slice(i, i + 32).map(async (entree) => {
        try {
          const fichier = await entree.handle.getFile();
          entree.taille = fichier.size;
          entree.modifieLe = fichier.lastModified;
          entree.typeMime = fichier.type;
        } catch { entree.taille = 0; }
      }));
      surLot?.(Math.min(i + 32, aFaire.length), aFaire.length);
    }
    return entrees;
  }

  async existe(nom) {
    try { await this.handle.getDirectoryHandle(nom); return true; } catch { /* pas un dossier */ }
    try { await this.handle.getFileHandle(nom); return true; } catch { return false; }
  }

  async sousDossier(nom, { creer = false } = {}) {
    try {
      const handle = await this.handle.getDirectoryHandle(validerNom(nom), { create: creer });
      return new DossierPwavron(handle, { type: this.type, segments: [...this.segments, nom] });
    } catch (erreur) {
      throw normaliserErreur(erreur, creer ? "Création du dossier impossible." : "Ouverture du dossier impossible.");
    }
  }

  async creerDossier(nom) {
    nom = validerNom(nom);
    if (await this.existe(nom)) throw new ErreurFichiers(`« ${nom} » existe déjà dans ce dossier.`, "existe-deja");
    return this.sousDossier(nom, { creer: true });
  }

  async ecrireFichier(nom, donnees, { ecraser = false } = {}) {
    nom = validerNom(nom);
    if (!ecraser && await this.existe(nom)) {
      throw new ErreurFichiers(`« ${nom} » existe déjà dans ce dossier.`, "existe-deja");
    }
    try {
      const handle = await this.handle.getFileHandle(nom, { create: true });
      const flux = await handle.createWritable();
      try { await flux.write(donnees); } finally { await flux.close(); }
      return { nom, kind: "file", handle, parent: this, segments: [...this.segments, nom] };
    } catch (erreur) { throw normaliserErreur(erreur, "Écriture du fichier impossible."); }
  }

  creerFichierVide(nom) { return this.ecrireFichier(nom, new Blob([])); }

  async lireFichier(entree) {
    try { return await entree.handle.getFile(); }
    catch (erreur) { throw normaliserErreur(erreur, "Lecture du fichier impossible."); }
  }

  async supprimer(entree, { recursif = false } = {}) {
    try { await this.handle.removeEntry(entree.nom, { recursive: recursif }); }
    catch (erreur) { throw normaliserErreur(erreur, "Suppression impossible."); }
  }

  async copierVers(entree, destination, { nouveauNom = entree.nom, ecraser = false } = {}) {
    nouveauNom = validerNom(nouveauNom);
    if (destination.handle === this.handle && nouveauNom === entree.nom) {
      throw new ErreurFichiers("La source et la destination sont identiques.", "meme-emplacement");
    }
    if (entree.kind === "directory"
        && (destination.segments.join("/") === entree.segments.join("/")
          || destination.segments.join("/").startsWith(entree.segments.join("/") + "/"))) {
      throw new ErreurFichiers("Un dossier ne peut pas être copié dans lui-même.", "dans-lui-meme");
    }
    const existe = await destination.existe(nouveauNom);
    if (existe && !ecraser) {
      throw new ErreurFichiers(`« ${nouveauNom} » existe déjà dans le dossier de destination.`, "existe-deja");
    }
    if (entree.kind === "file") {
      const fichier = await this.lireFichier(entree);
      return destination.ecrireFichier(nouveauNom, fichier, { ecraser: true });
    }
    if (existe && ecraser) await destination.supprimer({ nom: nouveauNom }, { recursif: true });
    const source = new DossierPwavron(entree.handle, { type: this.type, segments: entree.segments });
    const cible = await destination.sousDossier(nouveauNom, { creer: true });
    for (const enfant of await source.lister()) await source.copierVers(enfant, cible, { ecraser: true });
    return { nom: nouveauNom, kind: "directory", handle: cible.handle, parent: destination, segments: cible.segments };
  }

  async deplacerVers(entree, destination, options = {}) {
    const copie = await this.copierVers(entree, destination, options);
    await this.supprimer(entree, { recursif: true });
    return copie;
  }

  async renommer(entree, nouveauNom) {
    nouveauNom = validerNom(nouveauNom);
    if (nouveauNom === entree.nom) return entree;
    if (await this.existe(nouveauNom)) {
      throw new ErreurFichiers(`« ${nouveauNom} » existe déjà dans ce dossier.`, "existe-deja");
    }
    if (typeof entree.handle.move === "function") {
      try {
        await entree.handle.move(nouveauNom);
        return { ...entree, nom: nouveauNom, segments: [...this.segments, nouveauNom] };
      } catch { /* repli copie ci-dessous */ }
    }
    const copie = await this.copierVers(entree, this, { nouveauNom });
    await this.supprimer(entree, { recursif: true });
    return copie;
  }
}

export async function resoudreDossier(racine, segments) {
  let courant = racine;
  for (const segment of segments) courant = await courant.sousDossier(segment);
  return courant;
}
export async function resoudreEntree(racine, segments) {
  const parent = await resoudreDossier(racine, segments.slice(0, -1));
  const nom = segments[segments.length - 1];
  // Résolution directe par handle : lister le parent lisait les
  // métadonnées de chaque fichier du dossier, très lent sur un gros
  // album. Repli sur le listage si le handle direct échoue.
  try {
    const handle = await parent.handle.getFileHandle(nom);
    const entree = { nom, kind: "file", handle, parent, segments: [...parent.segments, nom] };
    try {
      const fichier = await handle.getFile();
      entree.taille = fichier.size;
      entree.modifieLe = fichier.lastModified;
      entree.typeMime = fichier.type;
    } catch { /* métadonnées indisponibles */ }
    return { parent, entree };
  } catch { /* peut-être un dossier, ou absent : vérifier ci-dessous */ }
  try {
    const handle = await parent.handle.getDirectoryHandle(nom);
    return { parent, entree: { nom, kind: "directory", handle, parent, segments: [...parent.segments, nom] } };
  } catch { /* absent */ }
  throw new ErreurFichiers(`« ${nom} » est introuvable.`, "introuvable");
}

export const NOM_CORBEILLE = ".pwavron-corbeille";

// Corbeille propre au dossier racine ouvert : supprimer déplace dans
// .pwavron-corbeille, rien n'est détruit. Suppression définitive seulement
// depuis la corbeille, après confirmation dans l'interface.
export async function mettreALaCorbeille(racine, segments, { horodatage = Date.now() } = {}) {
  if (segments[0] === NOM_CORBEILLE) {
    throw new ErreurFichiers("Cet élément est déjà dans la corbeille.", "deja-corbeille");
  }
  const { parent, entree } = await resoudreEntree(racine, segments);
  const corbeille = await racine.sousDossier(NOM_CORBEILLE, { creer: true });
  let nomCible = `${horodatage}-${entree.nom}`;
  let suffixe = 2;
  while (await corbeille.existe(nomCible)) nomCible = `${horodatage}-${entree.nom} (${suffixe++})`;
  return parent.deplacerVers(entree, corbeille, { nouveauNom: nomCible });
}

export async function choisirDossier({ mode = "readwrite", id = "pwavron" } = {}) {
  if (!capacitesFichiers().dossierDirect) {
    throw new ErreurFichiers(
      "Ce navigateur ne permet pas d'ouvrir un vrai dossier de l'appareil. Utilisez l'espace interne ou l'import de fichiers.",
      "dossier-direct-indisponible",
    );
  }
  try {
    const handle = await window.showDirectoryPicker({ mode, id });
    return new DossierPwavron(handle, { type: "reel" });
  } catch (erreur) {
    if (erreur?.name === "AbortError") return null;
    throw normaliserErreur(erreur, "Ouverture du dossier impossible.");
  }
}

export async function etatAutorisation(handle, mode = "readwrite") {
  if (typeof handle?.queryPermission !== "function") return "granted";
  try { return await handle.queryPermission({ mode }); } catch { return "prompt"; }
}
export async function demanderAutorisation(handle, mode = "readwrite") {
  if (await etatAutorisation(handle, mode) === "granted") return true;
  if (typeof handle?.requestPermission !== "function") return false;
  try { return await handle.requestPermission({ mode }) === "granted"; } catch { return false; }
}

// Mémorisation du handle dans IndexedDB ; réautorisation sur geste après
// redémarrage, protection du navigateur.
const BASE = "pwavron-beta-fichiers";
function ouvrirBase() {
  return new Promise((resoudre, rejeter) => {
    const demande = indexedDB.open(BASE, 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore("dossiers");
    demande.onsuccess = () => resoudre(demande.result);
    demande.onerror = () => rejeter(demande.error);
  });
}
async function operationBase(mode, action) {
  const base = await ouvrirBase();
  try {
    return await new Promise((resoudre, rejeter) => {
      const demande = action(base.transaction("dossiers", mode).objectStore("dossiers"));
      demande.onsuccess = () => resoudre(demande.result);
      demande.onerror = () => rejeter(demande.error);
    });
  } finally { base.close(); }
}
export async function memoriserDossier(cle, handle) {
  if (!capacitesFichiers().memorisationDossier) return false;
  try { await operationBase("readwrite", (m) => m.put(handle, cle)); return true; } catch { return false; }
}
export async function relireDossierMemorise(cle) {
  if (!capacitesFichiers().memorisationDossier) return null;
  try {
    const handle = await operationBase("readonly", (m) => m.get(cle));
    return handle ? new DossierPwavron(handle, { type: "reel" }) : null;
  } catch { return null; }
}
export async function oublierDossierMemorise(cle) {
  if (!capacitesFichiers().memorisationDossier) return;
  try { await operationBase("readwrite", (m) => m.delete(cle)); } catch { /* sans gravité */ }
}

export async function ouvrirEspaceInterne(nom = "Pwavron") {
  if (!capacitesFichiers().espaceInterne) {
    throw new ErreurFichiers("L'espace interne n'est pas disponible dans ce navigateur.", "interne-indisponible");
  }
  try {
    const racine = await navigator.storage.getDirectory();
    const handle = await racine.getDirectoryHandle(validerNom(nom), { create: true });
    return new DossierPwavron(handle, { nom: "Espace interne", type: "interne" });
  } catch (erreur) { throw normaliserErreur(erreur, "Ouverture de l'espace interne impossible."); }
}

export function choisirFichiers({ multiple = true, accept = "", dossier = false } = {}) {
  return new Promise((resoudre) => {
    const champ = document.createElement("input");
    champ.type = "file";
    champ.multiple = multiple;
    if (accept) champ.accept = accept;
    if (dossier) champ.webkitdirectory = true;
    champ.addEventListener("change", () => resoudre([...champ.files]), { once: true });
    champ.addEventListener("cancel", () => resoudre([]), { once: true });
    champ.click();
  });
}

export async function importerDans(destination, fichiers, { ecraser = false } = {}) {
  let importes = 0;
  for (const fichier of fichiers) {
    const segments = (fichier.webkitRelativePath || fichier.name).split("/").filter(Boolean).map(validerNom);
    let cible = destination;
    for (const segment of segments.slice(0, -1)) cible = await cible.sousDossier(segment, { creer: true });
    let nom = segments[segments.length - 1];
    if (!ecraser) {
      let suffixe = 2;
      const point = nom.lastIndexOf(".");
      const base = point > 0 ? nom.slice(0, point) : nom;
      const extension = point > 0 ? nom.slice(point) : "";
      while (await cible.existe(nom)) nom = `${base} (${suffixe++})${extension}`;
    }
    await cible.ecrireFichier(nom, fichier, { ecraser: true });
    importes += 1;
  }
  return importes;
}

export function exporterFichier(fichier, nom = fichier.name) {
  const url = URL.createObjectURL(fichier);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function partagerFichier(fichier, nom = fichier.name) {
  const aPartager = fichier.name === nom ? fichier : new File([fichier], nom, { type: fichier.type });
  if (!capacitesFichiers().partageFichiers || !navigator.canShare({ files: [aPartager] })) return false;
  try { await navigator.share({ files: [aPartager], title: nom }); return true; }
  catch (erreur) { return erreur?.name === "AbortError"; }
}
