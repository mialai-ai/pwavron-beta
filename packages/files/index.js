// Accès aux fichiers et dossiers, partagé entre applications.
// API dossier de Chrome quand elle existe, replis par sélection ailleurs.
// Code original, aucune dépendance.

export function capacitesFichiers() {
  return {
    dossierDirect: typeof window !== "undefined" && "showDirectoryPicker" in window,
    fichiersDirects: typeof window !== "undefined" && "showOpenFilePicker" in window,
  };
}

// Ouvre le sélecteur de dossier de Chrome. Renvoie null si l'API est absente
// ou si l'utilisateur annule.
export async function choisirDossier() {
  if (!capacitesFichiers().dossierDirect) return null;
  try {
    return await window.showDirectoryPicker();
  } catch {
    return null;
  }
}

// Repli universel : sélection de fichiers par champ de fichier classique.
export function choisirFichiers({ multiple = true, accept = "" } = {}) {
  return new Promise((resoudre) => {
    const champ = document.createElement("input");
    champ.type = "file";
    champ.multiple = multiple;
    if (accept) champ.accept = accept;
    champ.addEventListener("change", () => resoudre([...champ.files]), { once: true });
    champ.addEventListener("cancel", () => resoudre([]), { once: true });
    champ.click();
  });
}
