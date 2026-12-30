// Socle commun Pwavron : canal, version et espace de noms des données.
// Code original, aucune dépendance.

export const CANAL = "beta";
export const VERSION = "0.11.0-beta.1";
export const NOM = "Pwavron";

// Toutes les données locales sont préfixées par le canal, pour que la bêta
// et la production ne se marchent jamais dessus sur une même origine.
export function espaceDeNoms(application = "portail") {
  return `pwavron-${CANAL}:${application}:`;
}

export function libelleCanal() {
  return CANAL === "beta" ? "Bêta" : "Production";
}
