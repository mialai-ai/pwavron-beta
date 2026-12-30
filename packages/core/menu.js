// Menu trois points partagé Pwavron : feuille du bas sur mobile, déroulant
// sur bureau. Le panneau et ses boutons vivent dans le HTML de chaque
// application, avec leurs identifiants et gestionnaires habituels ; ce
// module ne fait qu'ouvrir, fermer et garder l'état aria cohérent.
// Code original, aucune dépendance.

export function initialiserMenusPlus(racine = globalThis.document) {
  if (!racine || typeof racine.querySelectorAll !== "function") return 0;
  let boutons;
  try {
    boutons = [...racine.querySelectorAll("[data-menu-plus]")];
  } catch {
    return 0;
  }
  const panneaux = new Map();
  for (const bouton of boutons) {
    const id = bouton.dataset?.menuPlus ?? bouton.getAttribute?.("data-menu-plus");
    const panneau = id ? racine.getElementById?.(id) : null;
    if (!panneau) continue;
    panneaux.set(bouton, panneau);
    bouton.setAttribute?.("aria-haspopup", "menu");
    bouton.setAttribute?.("aria-expanded", panneau.hidden ? "false" : "true");
    bouton.addEventListener?.("click", () => {
      const ouvrir = panneau.hidden;
      fermerTous();
      if (ouvrir) {
        panneau.hidden = false;
        bouton.setAttribute?.("aria-expanded", "true");
        panneau.querySelector?.("button, a, select, input")?.focus?.();
      }
    });
    // Choisir une action referme le menu, sauf réglage à garder ouvert.
    panneau.addEventListener?.("click", (evenement) => {
      const cible = evenement?.target;
      const action = cible?.closest?.("button, a");
      if (action && !action.dataset?.garderOuvert) fermerTous();
    });
  }
  function fermerTous() {
    for (const [bouton, panneau] of panneaux) {
      panneau.hidden = true;
      bouton.setAttribute?.("aria-expanded", "false");
    }
  }
  racine.addEventListener?.("click", (evenement) => {
    const cible = evenement?.target;
    if (!cible?.closest) return;
    if (cible.closest("[data-menu-plus]")) return;
    for (const panneau of panneaux.values()) {
      if (panneau.contains?.(cible)) return;
    }
    fermerTous();
  });
  racine.addEventListener?.("keydown", (evenement) => {
    if (evenement?.key === "Escape") fermerTous();
  });
  return panneaux.size;
}

// Appui long tactile et clic droit ouvrent le même menu contextuel que le
// bouton d'actions visible. Le rappel reçoit l'élément visé.
export function attacherMenuContextuel(element, rappel, delaiMs = 450) {
  if (!element?.addEventListener || typeof rappel !== "function") return;
  let minuteur = null;
  let declenche = false;
  element.addEventListener("contextmenu", (evenement) => {
    evenement.preventDefault?.();
    rappel(element, evenement);
  });
  element.addEventListener("pointerdown", (evenement) => {
    if (evenement.pointerType && evenement.pointerType !== "touch") return;
    declenche = false;
    minuteur = setTimeout(() => {
      declenche = true;
      rappel(element, evenement);
    }, delaiMs);
  });
  const annuler = () => { if (minuteur) clearTimeout(minuteur); minuteur = null; };
  element.addEventListener("pointerup", annuler);
  element.addEventListener("pointercancel", annuler);
  element.addEventListener("pointermove", annuler);
  element.addEventListener("click", (evenement) => {
    if (declenche) { evenement.preventDefault?.(); evenement.stopPropagation?.(); declenche = false; }
  }, true);
}
