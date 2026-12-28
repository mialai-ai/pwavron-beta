// Registre des modules optionnels : gros moteurs téléchargés une fois,
// sur demande, partagés entre applications, supprimables.
// Code original, aucune dépendance. Aucun module n'est encore enregistré.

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
