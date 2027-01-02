// Socle commun Pwavron : canal, version et espace de noms des données.
// Code original, aucune dépendance.

export const CANAL = "beta";
export const VERSION = "0.13.11-beta.1";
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
