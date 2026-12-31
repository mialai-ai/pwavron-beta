// Registre des modules complémentaires : moteurs partagés entre
// applications. Moins de 10 Mo : téléchargés et précachés par défaut
// avec l'application qui les utilise, non supprimables séparément.
// À partir de 10 Mo : optionnels, téléchargés sur demande explicite
// avec poids et licence affichés, puis supprimables.
// Code original, aucune dépendance. Aucun module n'est encore enregistré.

export const SEUIL_MODULE_DEFAUT_OCTETS = 10_000_000;
export function moduleParDefaut(module) {
  return Number.isFinite(module?.poidsOctets)
    && module.poidsOctets < SEUIL_MODULE_DEFAUT_OCTETS;
}

const registre = new Map();

export function enregistrerModule(module) {
  if (!module?.id || !module?.nom || !module?.licence) {
    throw new Error("Un module doit déclarer id, nom et licence.");
  }
  registre.set(module.id, { poidsOctets: null, ...module });
}

export function listerModules() {
  return [...registre.values()];
}
