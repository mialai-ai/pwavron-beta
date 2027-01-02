// Socle commun Pwavron : canal, version et espace de noms des données.
// Code original, aucune dépendance.

export const CANAL = "beta";
export const VERSION = "0.13.12-beta.1";
export const NOM = "Pwavron";

// Dépôt GitHub du canal courant : la promotion ne change que CANAL,
// le lien suit donc tout seul, bêta et production chacun chez soi.
export const LIEN_GITHUB =
  `https://github.com/mialai-ai/pwavron${CANAL === "beta" ? "-beta" : ""}`;

// Toutes les données locales sont préfixées par le canal, pour que la bêta
// et la production ne se marchent jamais dessus sur une même origine.
export function espaceDeNoms(application = "portail") {
  return `pwavron-${CANAL}:${application}:`;
}

export function libelleCanal() {
  return CANAL === "beta" ? "Bêta" : "Production";
}

// --- « Tout sélectionner » système sur les surfaces virtualisées ---
// Retour de Miai du 2027-01-02 : sur un fichier de beaucoup de lignes,
// le « Tout sélectionner » du menu système Android ne prend que la partie
// visible. Cause : l'éditeur virtualisé (CodeMirror) ne met que les
// lignes rendues dans le DOM, et la sélection système opère sur le DOM.
// Le geste arrive donc comme une sélection qui couvre exactement, d'un
// seul saut depuis une petite sélection (le mot touché à l'appui long),
// tout le texte rendu, alors que le document continue au-delà. Critère
// strict pour ne pas élargir en silence une sélection partielle
// volontaire : bornes exactement égales à la zone rendue, document plus
// grand que la zone rendue, et saut franc depuis une sélection qui
// couvrait moins du quart de la zone rendue. Un glissé de poignées
// produit des étapes intermédiaires proches des bords : le dernier pas
// est petit, il ne déclenche pas l'extension.
export function doitEtendreSelectionSysteme({
  precedente, actuelle, rendu, longueur,
} = {}) {
  if (!precedente || !actuelle || !rendu || !(longueur > 0)) return false;
  const debut = Math.min(actuelle.debut, actuelle.fin);
  const fin = Math.max(actuelle.debut, actuelle.fin);
  if (debut !== rendu.debut || fin !== rendu.fin) return false;
  if (rendu.debut <= 0 && rendu.fin >= longueur) return false;
  const longueurRendue = rendu.fin - rendu.debut;
  if (longueurRendue <= 0) return false;
  const longueurPrecedente = Math.abs(precedente.fin - precedente.debut);
  if (longueurPrecedente >= longueurRendue / 4) return false;
  return longueurRendue - longueurPrecedente >= longueurRendue / 2;
}

// Nombre de lignes d'un texte, sans compter la ligne vide finale créée
// par le retour de ligne terminal habituel des fichiers texte.
export function compterLignes(texte) {
  const contenu = String(texte ?? "");
  if (!contenu) return 0;
  return contenu.replace(/\n$/, "").split("\n").length;
}

// Copie de texte dans le presse-papiers, avec repli pour les navigateurs
// où l'API Clipboard est absente ou refuse (contexte non sécurisé,
// activation perdue après une longue extraction). Ne lève jamais :
// renvoie vrai si la copie a eu lieu, faux sinon, à l'appelant de le dire.
export async function copierTextePressePapiers(texte, {
  navigateur = globalThis.navigator, document: doc = globalThis.document,
} = {}) {
  const contenu = String(texte ?? "");
  try {
    if (navigateur?.clipboard?.writeText) {
      await navigateur.clipboard.writeText(contenu);
      return true;
    }
  } catch { /* repli ci-dessous */ }
  try {
    if (!doc?.createElement || !doc.body?.append) return false;
    const zone = doc.createElement("textarea");
    zone.value = contenu;
    zone.setAttribute?.("readonly", "");
    zone.style.position = "fixed";
    zone.style.opacity = "0";
    doc.body.append(zone);
    zone.select?.();
    zone.setSelectionRange?.(0, contenu.length);
    const ok = doc.execCommand?.("copy") === true;
    zone.remove?.();
    return ok;
  } catch {
    return false;
  }
}
