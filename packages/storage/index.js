// Stockage local cloisonné par canal et par application.
// Code original, aucune dépendance.

import { espaceDeNoms } from "../core/index.js";

export function creerStockage(application = "portail") {
  const prefixe = espaceDeNoms(application);
  return {
    lire(cle, valeurParDefaut = null) {
      try {
        const brut = localStorage.getItem(prefixe + cle);
        return brut === null ? valeurParDefaut : JSON.parse(brut);
      } catch {
        return valeurParDefaut;
      }
    },
    ecrire(cle, valeur) {
      localStorage.setItem(prefixe + cle, JSON.stringify(valeur));
    },
    effacer(cle) {
      localStorage.removeItem(prefixe + cle);
    },
  };
}
