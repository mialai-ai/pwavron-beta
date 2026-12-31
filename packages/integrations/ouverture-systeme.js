// Intégration système Pwavron : « Ouvrir avec » et Partager.
//
// Deux portes d'entrée du système d'exploitation vers les applications
// installées, sans serveur et sans aucun envoi réseau :
//
// - file_handlers (manifeste) : Chrome et Edge de bureau seulement
//   (Windows, macOS, Linux, ChromeOS). Chrome Android ignore ce membre :
//   l'association « Ouvrir avec » n'existe pas pour une PWA sur Android.
//   Les fichiers arrivent par window.launchQueue. Une réinstallation de
//   l'application peut être nécessaire après un changement du manifeste
//   pour que le système écrive la nouvelle association.
// - share_target (manifeste) : menu Partager d'Android après
//   installation. Le service worker intercepte le POST multipart, dépose
//   les fichiers dans un cache cloisonné par application, puis redirige
//   vers l'application qui les consomme et nettoie le cache. Aucun
//   contenu ne passe dans l'URL, seulement un drapeau « partage=1 ».
//
// Les déclarations ci-dessous sont la source de vérité : les manifestes
// et les listes passées au service worker doivent les refléter, ce que
// tests/ouverture-systeme.test.mjs vérifie. Code original, aucune
// dépendance.

export const LIMITE_FICHIER_SYSTEME = 512 * 1024 * 1024;
export const LIMITE_TOTAL_SYSTEME = 512 * 1024 * 1024;
export const LIMITE_NOMBRE_SYSTEME = 50;
export const DUREE_PARTAGE_MS = 3_600_000;

export function nomCachePartage(application) {
  return `pwavron-beta-partage-${application}`;
}

// Types réellement ouverts par chaque application. `accept` est la carte
// MIME -> extensions de file_handlers ; le partage accepte les mêmes
// types MIME et extensions.
export const DECLARATIONS_SYSTEME = {
  editeur: {
    texte: true,
    accept: {
      "text/plain": [".txt", ".text", ".log", ".ini", ".cfg", ".conf", ".env",
        ".gitignore", ".ts", ".tsx", ".jsx", ".java", ".kt", ".kts", ".c",
        ".h", ".cpp", ".cxx", ".hpp", ".cs", ".rs", ".go", ".php", ".rb",
        ".pl", ".lua", ".r", ".swift", ".toml", ".sql"],
      "text/markdown": [".md", ".markdown", ".mdown"],
      "text/x-tex": [".tex", ".latex", ".sty", ".cls", ".bib"],
      "text/x-python": [".py", ".pyw"],
      "text/javascript": [".js", ".mjs", ".cjs"],
      "text/html": [".html", ".htm"],
      "application/xhtml+xml": [".xhtml"],
      "text/css": [".css"],
      "text/x-scss": [".scss"],
      "text/x-less": [".less"],
      "application/json": [".json", ".jsonc"],
      "application/xml": [".xml"],
      "image/svg+xml": [".svg"],
      "application/yaml": [".yml", ".yaml"],
      "text/x-shellscript": [".sh", ".bash", ".zsh"],
      "text/csv": [".csv"],
      "text/tab-separated-values": [".tsv"],
    },
  },
  "lecteur-multimedia": {
    texte: false,
    accept: {
      "image/png": [".png"],
      "image/jpeg": [".jpg", ".jpeg"],
      "image/gif": [".gif"],
      "image/webp": [".webp"],
      "image/avif": [".avif"],
      "image/svg+xml": [".svg"],
      "image/bmp": [".bmp"],
      "image/x-icon": [".ico"],
      "image/heic": [".heic"],
      "image/heif": [".heif"],
      "image/tiff": [".tiff", ".tif"],
      "audio/mpeg": [".mp3"],
      "audio/ogg": [".ogg"],
      "audio/opus": [".opus"],
      "audio/wav": [".wav"],
      "audio/flac": [".flac"],
      "audio/mp4": [".m4a"],
      "audio/aac": [".aac"],
      "audio/webm": [".weba"],
      "audio/midi": [".mid", ".midi"],
      "video/mp4": [".mp4", ".m4v"],
      "video/webm": [".webm"],
      "video/x-matroska": [".mkv"],
      "video/quicktime": [".mov"],
    },
  },
  convertisseur: {
    texte: true,
    accept: {
      "image/png": [".png"],
      "image/jpeg": [".jpg", ".jpeg"],
      "image/webp": [".webp"],
      "image/avif": [".avif"],
      "image/gif": [".gif"],
      "image/bmp": [".bmp"],
      "image/tiff": [".tiff", ".tif"],
      "image/x-icon": [".ico"],
      "image/svg+xml": [".svg"],
      "image/heic": [".heic"],
      "image/heif": [".heif"],
      "audio/mpeg": [".mp3"],
      "audio/opus": [".opus"],
      "audio/ogg": [".ogg"],
      "audio/wav": [".wav"],
      "audio/flac": [".flac"],
      "audio/mp4": [".m4a"],
      "audio/aac": [".aac"],
      "audio/webm": [".weba"],
      "video/mp4": [".mp4", ".m4v"],
      "video/webm": [".webm"],
      "video/x-matroska": [".mkv"],
      "video/quicktime": [".mov"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "application/vnd.oasis.opendocument.text": [".odt"],
      "application/rtf": [".rtf"],
      "application/epub+zip": [".epub"],
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
      "application/vnd.oasis.opendocument.spreadsheet": [".ods"],
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
      "application/vnd.oasis.opendocument.presentation": [".odp"],
      "application/pdf": [".pdf"],
      "application/json": [".json"],
      "text/csv": [".csv"],
      "text/tab-separated-values": [".tsv"],
      "application/xml": [".xml"],
      "application/yaml": [".yaml", ".yml"],
      "application/x-ndjson": [".ndjson"],
      "application/zip": [".zip"],
      "application/x-7z-compressed": [".7z"],
      "application/vnd.rar": [".rar"],
      "application/x-tar": [".tar"],
      "application/gzip": [".gz", ".tgz"],
      "text/plain": [".txt"],
      "text/markdown": [".md", ".markdown"],
      "text/html": [".html", ".htm"],
      "text/x-tex": [".tex"],
    },
  },
  "editeur-media": {
    texte: false,
    accept: {
      "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"],
      "image/gif": [".gif"], "image/webp": [".webp"], "image/avif": [".avif"],
      "image/svg+xml": [".svg"], "image/bmp": [".bmp"], "image/x-icon": [".ico"],
      "image/heic": [".heic"], "image/heif": [".heif"],
      "image/tiff": [".tiff", ".tif"], "image/apng": [".apng"],
      "video/mp4": [".mp4", ".m4v"], "video/webm": [".webm"],
      "video/x-matroska": [".mkv"], "video/quicktime": [".mov"],
      "application/pdf": [".pdf"],
    },
  },
  documents: {
    texte: true,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "application/vnd.oasis.opendocument.text": [".odt"],
      "application/rtf": [".rtf"],
      "text/plain": [".txt"],
      "text/markdown": [".md", ".markdown"],
      "text/html": [".html", ".htm"],
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
      "application/vnd.oasis.opendocument.spreadsheet": [".ods"],
      "text/csv": [".csv"],
      "text/tab-separated-values": [".tsv"],
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
      "application/vnd.oasis.opendocument.presentation": [".odp"],
      "application/epub+zip": [".epub"],
    },
  },
  "gestionnaire-fichiers": {
    texte: false,
    accept: {
      "application/zip": [".zip"],
      "application/x-7z-compressed": [".7z"],
      "application/vnd.rar": [".rar"],
      "application/x-tar": [".tar"],
      "application/gzip": [".gz", ".tgz"],
    },
  },
};

export function extensionsSysteme(application) {
  const declaration = DECLARATIONS_SYSTEME[application];
  if (!declaration) return [];
  return Object.values(declaration.accept).flat()
    .map((ext) => ext.replace(/^\./, ""));
}

export function acceptPartage(application) {
  const declaration = DECLARATIONS_SYSTEME[application];
  if (!declaration) return [];
  return [...Object.keys(declaration.accept),
    ...Object.values(declaration.accept).flat()];
}

// Nom de fichier reçu du système : jamais de chemin, jamais de caractère
// de contrôle, jamais « . » ni « .. », longueur bornée. Le nom d'origine
// n'est qu'un libellé ; aucun enregistrement ne l'utilise sans les
// contrôles d'écrasement habituels de l'application.
export function assainirNomFichier(nom) {
  let propre = String(nom ?? "").split(/[\\/]/).pop() ?? "";
  propre = propre.replace(/[\0-\x1f\x7f]/g, "").trim();
  if (!propre || propre === "." || propre === "..") propre = "fichier-partage";
  if (propre.length > 200) {
    const point = propre.lastIndexOf(".");
    const extension = point > 0 ? propre.slice(point) : "";
    propre = propre.slice(0, 200 - extension.length) + extension;
  }
  return propre;
}

function extensionDe(nom) {
  const base = String(nom ?? "").toLowerCase();
  const point = base.lastIndexOf(".");
  return point > 0 ? base.slice(point + 1) : "";
}

// Validation à la réception, quelle que soit la porte d'entrée : type
// déclaré pour l'application, nombre et tailles bornés. Les refus sont
// nommés pour un message lisible, jamais silencieux.
export function filtrerFichiersSysteme(application, fichiers) {
  const extensions = new Set(extensionsSysteme(application));
  const acceptes = [];
  const refuses = [];
  let total = 0;
  for (const fichier of fichiers ?? []) {
    const nom = assainirNomFichier(fichier?.name);
    if (acceptes.length >= LIMITE_NOMBRE_SYSTEME) {
      refuses.push({ nom, raison: `plus de ${LIMITE_NOMBRE_SYSTEME} fichiers` });
      continue;
    }
    if (!extensions.has(extensionDe(nom))) {
      refuses.push({ nom, raison: "type non pris en charge par cette application" });
      continue;
    }
    if ((fichier.size ?? 0) > LIMITE_FICHIER_SYSTEME) {
      refuses.push({ nom, raison: "fichier trop gros (512 Mo maximum)" });
      continue;
    }
    if (total + (fichier.size ?? 0) > LIMITE_TOTAL_SYSTEME) {
      refuses.push({ nom, raison: "total trop gros (512 Mo maximum)" });
      continue;
    }
    total += fichier.size ?? 0;
    acceptes.push(fichier.name === nom ? fichier
      : new File([fichier], nom, {
        type: fichier.type ?? "", lastModified: fichier.lastModified ?? Date.now(),
      }));
  }
  return { acceptes, refuses };
}

export function messageRefus(refuses) {
  if (!refuses?.length) return "";
  const detail = refuses.slice(0, 3)
    .map((refus) => `« ${refus.nom} » (${refus.raison})`).join(", ");
  const reste = refuses.length > 3 ? ` et ${refuses.length - 3} autre(s)` : "";
  return `Non chargé(s) : ${detail}${reste}.`;
}

function urlPartage(nom) {
  return new URL(nom, globalThis.location?.href ?? "https://pwavron.invalid/").href;
}

// Consomme le partage déposé par le service worker : fichiers reconstruits,
// cache nettoyé dans tous les cas, partage périmé jeté. Renvoie null
// quand il n'y a rien à consommer.
export async function consommerPartage(application, cachesImpl = globalThis.caches) {
  if (!cachesImpl) return null;
  const nomCache = nomCachePartage(application);
  let cache;
  try { cache = await cachesImpl.open(nomCache); } catch { return null; }
  try {
    const reponseMeta = await cache.match(urlPartage("partage-meta"));
    if (!reponseMeta) return null;
    const meta = await reponseMeta.json();
    if (Date.now() - (meta.horodatage ?? 0) > DUREE_PARTAGE_MS) return null;
    const fichiers = [];
    for (let i = 0; i < (meta.fichiers?.length ?? 0); i++) {
      const infos = meta.fichiers[i];
      const reponse = await cache.match(urlPartage(`partage-fichier-${i}`));
      if (!reponse) continue;
      const blob = await reponse.blob();
      fichiers.push(new File([blob], assainirNomFichier(infos.nom), {
        type: infos.type ?? blob.type ?? "",
        lastModified: infos.dernierModifie ?? meta.horodatage,
      }));
    }
    return {
      fichiers,
      titre: meta.titre ?? "",
      texte: meta.texte ?? "",
      url: meta.url ?? "",
      refuses: meta.refuses ?? [],
    };
  } catch {
    return null;
  } finally {
    // Nettoyage après consommation, succès ou non : le cache de partage
    // ne doit pas garder de copie des fichiers de l'utilisateur.
    try { await cachesImpl.delete(nomCache); } catch { /* sans gravité */ }
  }
}

// Branche les deux portes d'entrée. À appeler dès le démarrage du module
// de l'application : le consommateur launchQueue doit être enregistré
// avant que le navigateur ne livre les fichiers « Ouvrir avec ».
// `recevoir({ fichiers, titre, texte, url, source })` charge les fichiers
// déjà validés dans la bonne vue ; `signaler(message)` affiche les refus
// et erreurs lisiblement.
export function brancherOuvertureSysteme(application, recevoir, {
  signaler = () => {},
  fenetre = globalThis,
} = {}) {
  const livrer = async (bruts, { titre = "", texte = "", url = "", source }) => {
    const { acceptes, refuses } = filtrerFichiersSysteme(application, bruts);
    if (refuses.length) signaler(messageRefus(refuses));
    if (!acceptes.length && !texte && !url) {
      if (!refuses.length) signaler("Aucun fichier reçu du système.");
      return;
    }
    await recevoir({ fichiers: acceptes, titre, texte, url, source });
  };

  if ("launchQueue" in fenetre && fenetre.launchQueue?.setConsumer) {
    fenetre.launchQueue.setConsumer(async (params) => {
      try {
        const handles = params?.files ?? [];
        if (!handles.length) return;
        const fichiers = [];
        for (const handle of handles) {
          try { fichiers.push(await handle.getFile()); }
          catch { signaler("Un fichier « Ouvrir avec » n'a pas pu être lu."); }
        }
        await livrer(fichiers, { source: "ouvrir-avec" });
      } catch (erreur) {
        signaler(`Ouverture depuis le système impossible : ${erreur.message}`);
      }
    });
  }

  // Partage Android : le service worker a déposé puis redirigé avec
  // ?partage=1 (ou partage=erreur). On consomme aussi sans drapeau, au
  // cas où la redirection aurait perdu le paramètre.
  const verifierPartage = async () => {
    try {
      const parametres = new URLSearchParams(fenetre.location?.search ?? "");
      const drapeau = parametres.get("partage");
      if (drapeau) {
        parametres.delete("partage");
        const reste = parametres.toString();
        fenetre.history?.replaceState(null, "",
          fenetre.location.pathname + (reste ? `?${reste}` : ""));
      }
      const partage = await consommerPartage(application, fenetre.caches);
      if (partage) {
        if (partage.refuses?.length) signaler(messageRefus(partage.refuses));
        await livrer(partage.fichiers, { ...partage, source: "partage" });
      } else if (drapeau === "erreur") {
        signaler("Le partage reçu n'a pas pu être lu (type ou taille refusés, "
          + "ou stockage plein). Rien n'a été chargé.");
      }
    } catch (erreur) {
      signaler(`Partage reçu illisible : ${erreur.message}`);
    }
  };
  verifierPartage();
  return { verifierPartage };
}
