// Table des matières Markdown Pwavron : extraction pure des titres,
// partagée par Documents et l'Éditeur de code. Code original,
// aucune dépendance. Titres ATX (# …) et Setext (=== / ---),
// blocs de code clôturés ignorés, mise en forme en ligne retirée.

function nettoyerTitre(texte) {
  return texte
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // images : texte alternatif
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // liens : libellé
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Renvoie [{ niveau: 1..6, texte, ligne }] avec ligne en base 0.
export function extraireTitresMarkdown(texte = "") {
  const lignes = String(texte).split(/\r?\n/);
  const titres = [];
  let cloture = null; // "```" ou "~~~" en cours
  for (let i = 0; i < lignes.length; i++) {
    const ligne = lignes[i];
    const debutCloture = ligne.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (debutCloture) {
      const marque = debutCloture[1][0].repeat(3);
      if (!cloture) cloture = marque;
      else if (cloture === marque) cloture = null;
      continue;
    }
    if (cloture) continue;
    const atx = ligne.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (atx) {
      const titre = nettoyerTitre(atx[2]);
      if (titre) titres.push({ niveau: atx[1].length, texte: titre, ligne: i });
      continue;
    }
    // Setext : ligne de texte suivie de === (h1) ou --- (h2).
    const suivante = lignes[i + 1] ?? "";
    if (ligne.trim() && !/^\s{0,3}([-*+]|\d+[.)])\s/.test(ligne)
      && /^\s{0,3}(=+|-+)\s*$/.test(suivante)) {
      const titre = nettoyerTitre(ligne);
      if (titre) {
        titres.push({
          niveau: suivante.trim().startsWith("=") ? 1 : 2,
          texte: titre, ligne: i,
        });
        i++; // la ligne de soulignement est consommée
      }
    }
  }
  return titres;
}
