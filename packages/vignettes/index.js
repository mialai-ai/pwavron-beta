// Vignettes réduites partagées : génération paresseuse, file limitée,
// cache local borné par fichier, date et taille. Code original.
export function cleVignette(item, taillePx = 320) {
  const chemin = (item.segments ?? [item.nom]).join("/");
  return `${chemin}|${item.taille ?? "?"}|${item.modifieLe ?? "?"}|${taillePx}`;
}

// Vignette JPEG intégrée à l'EXIF (IFD1, tags 0x0201/0x0202) quand
// l'appareil photo en a écrit une : aucun décodage pleine résolution.
export function extraireVignetteExif(octets) {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  if (octets.length < 4 || vue.getUint16(0) !== 0xffd8) return null;
  let pos = 2;
  while (pos + 4 <= octets.length) {
    if (octets[pos] !== 0xff) return null;
    const marqueur = octets[pos + 1];
    const longueur = vue.getUint16(pos + 2);
    if (marqueur === 0xe1 && longueur > 8
        && String.fromCharCode(...octets.slice(pos + 4, pos + 10)) === "Exif\0\0") {
      const tiff = pos + 10;
      const petitBout = String.fromCharCode(octets[tiff], octets[tiff + 1]) === "II";
      const u16 = (o) => vue.getUint16(tiff + o, petitBout);
      const u32 = (o) => vue.getUint32(tiff + o, petitBout);
      let ifd = u32(4);
      for (let niveau = 0; niveau < 2 && ifd; niveau += 1) {
        const nombre = u16(ifd);
        let offset = null, taille = null;
        for (let i = 0; i < nombre; i += 1) {
          const entree = ifd + 2 + i * 12;
          const tag = u16(entree);
          if (tag === 0x0201) offset = u32(entree + 8);
          if (tag === 0x0202) taille = u32(entree + 8);
        }
        if (offset !== null && taille > 0 && tiff + offset + taille <= octets.length) {
          return new Blob([octets.slice(tiff + offset, tiff + offset + taille)],
            { type: "image/jpeg" });
        }
        ifd = u32(ifd + 2 + nombre * 12);
      }
      return null;
    }
    if (marqueur === 0xda) return null;
    pos += 2 + longueur;
  }
  return null;
}

export async function genererVignette(fichier, { taillePx = 320 } = {}) {
  if (/jpe?g$/i.test(fichier.name ?? "") || fichier.type === "image/jpeg") {
    try {
      const debut = new Uint8Array(await fichier.slice(0, 512 * 1024).arrayBuffer());
      const exif = extraireVignetteExif(debut);
      if (exif) return exif;
    } catch { /* repli décodage réduit */ }
  }
  let bitmap = null;
  try {
    bitmap = await createImageBitmap(fichier, {
      resizeWidth: taillePx, resizeQuality: "medium",
    });
  } catch {
    bitmap = await createImageBitmap(fichier);
  }
  try {
    const ratio = Math.min(1, taillePx / Math.max(bitmap.width, bitmap.height));
    const largeur = Math.max(1, Math.round(bitmap.width * ratio));
    const hauteur = Math.max(1, Math.round(bitmap.height * ratio));
    const toile = document.createElement("canvas");
    toile.width = largeur; toile.height = hauteur;
    toile.getContext("2d").drawImage(bitmap, 0, 0, largeur, hauteur);
    return await new Promise((resoudre) => {
      toile.toBlob((blob) => resoudre(blob), "image/webp", 0.75);
    }) ?? await new Promise((resoudre) => {
      toile.toBlob((blob) => resoudre(blob), "image/jpeg", 0.75);
    });
  } finally { bitmap.close?.(); }
}

// Cache IndexedDB borné : 800 vignettes, purge des plus anciennes.
const NOM_BASE = "pwavron-vignettes";
function ouvrirBase() {
  return new Promise((resoudre, rejeter) => {
    const demande = indexedDB.open(NOM_BASE, 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore("vignettes");
    demande.onsuccess = () => resoudre(demande.result);
    demande.onerror = () => rejeter(demande.error);
  });
}
async function transaction(mode, action) {
  const base = await ouvrirBase();
  try {
    return await new Promise((resoudre, rejeter) => {
      const tx = base.transaction("vignettes", mode);
      const requete = action(tx.objectStore("vignettes"));
      tx.oncomplete = () => resoudre(requete?.result);
      tx.onerror = () => rejeter(tx.error);
    });
  } finally { base.close(); }
}
export async function lireVignetteCache(cle) {
  try {
    const entree = await transaction("readonly", (s) => s.get(cle));
    return entree?.blob ?? null;
  } catch { return null; }
}
export async function ecrireVignetteCache(cle, blob) {
  if (!blob) return;
  try {
    await transaction("readwrite", (s) => s.put(
      { blob, date: Date.now(), taille: blob.size }, cle));
    const cles = await transaction("readonly", (s) => s.getAllKeys());
    if (cles.length > 800) {
      const entrees = await transaction("readonly", (s) => s.getAll());
      const triees = cles.map((k, i) => [k, entrees[i]?.date ?? 0])
        .sort((a, b) => a[1] - b[1]);
      await transaction("readwrite", (s) => {
        for (const [k] of triees.slice(0, cles.length - 800)) s.delete(k);
      });
    }
  } catch { /* cache optionnel */ }
}
export async function viderCacheVignettes() {
  try { await transaction("readwrite", (s) => s.clear()); } catch { /* rien */ }
}

// File priorisée, concurrence limitée, annulation des tâches en attente
// (vignette sortie de l'écran avant son tour).
export function creerFileVignettes({ concurrence = 3 } = {}) {
  const attente = [];
  let actives = 0;
  function pomper() {
    while (actives < concurrence && attente.length) {
      attente.sort((a, b) => b.priorite - a.priorite);
      const tache = attente.shift();
      actives += 1;
      tache.executer().then(tache.resoudre, tache.rejeter)
        .finally(() => { actives -= 1; pomper(); });
    }
  }
  return {
    demander(cle, executer, priorite = 0) {
      const existante = attente.find((t) => t.cle === cle);
      if (existante) return existante.promesse;
      let resoudre, rejeter;
      const promesse = new Promise((r, j) => { resoudre = r; rejeter = j; });
      attente.push({ cle, executer, priorite, promesse, resoudre, rejeter });
      pomper();
      return promesse;
    },
    annuler(cle) {
      const index = attente.findIndex((t) => t.cle === cle);
      if (index >= 0) {
        const [tache] = attente.splice(index, 1);
        tache.resoudre(null);
        return true;
      }
      return false;
    },
    get enAttente() { return attente.length; },
  };
}

// N'appelle charger que quand l'élément approche de l'écran ; annule
// si l'élément repart avant chargement.
export function observerVignette(element, charger, annuler) {
  if (typeof IntersectionObserver !== "function") { charger(); return; }
  const observateur = new IntersectionObserver((entrees) => {
    for (const entree of entrees) {
      if (entree.isIntersecting) { observateur.disconnect(); charger(); }
    }
  }, { rootMargin: "400px" });
  observateur.observe(element);
  element.dataset.vignetteObservee = "1";
  return () => { observateur.disconnect(); annuler?.(); };
}
