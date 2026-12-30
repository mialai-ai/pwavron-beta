// Exécution isolée de code pour l'Éditeur de code Pwavron.
// Code original, aucune dépendance. JavaScript tourne dans un worker
// jetable sans réseau ; Python tourne dans un worker Pyodide séparé
// (apps/editeur/python-worker.js). Arrêter = terminer le worker.

export const LIMITE_JS_MS = 10_000;
export const LIMITE_PYTHON_MS = 120_000;

// Code du worker JavaScript. Aucun accès au DOM, réseau désactivé,
// console relayée ligne par ligne vers l'application.
export function codeWorkerJavascript() {
  return `
    const envoyer = (type, texte) => postMessage({ type, texte: String(texte) });
    const formater = (v) => {
      if (typeof v === "string") return v;
      try { return JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); }
    };
    for (const niveau of ["log", "info", "warn", "error", "debug"]) {
      console[niveau] = (...args) => envoyer(niveau === "error" || niveau === "warn" ? "erreur" : "sortie", args.map(formater).join(" "));
    }
    // Pas de réseau pour le code exécuté.
    globalThis.fetch = () => Promise.reject(new Error("Réseau désactivé dans l'exécution Pwavron."));
    globalThis.XMLHttpRequest = undefined;
    globalThis.WebSocket = undefined;
    globalThis.importScripts = undefined;
    onmessage = async (evenement) => {
      const { code } = evenement.data;
      try {
        const fonction = new Function('"use strict"; return (async () => {\\n' + code + '\\n})();');
        const resultat = await fonction();
        if (resultat !== undefined) envoyer("sortie", formater(resultat));
        postMessage({ type: "termine" });
      } catch (erreur) {
        envoyer("erreur", erreur?.stack || erreur?.message || String(erreur));
        postMessage({ type: "termine", erreur: true });
      }
    };
  `;
}

// Préambule Python : backend Agg sans fenêtre, plt.show() sans effet
// (les figures sont récoltées après exécution et affichées en images).
export const PREAMBULE_PYTHON = `
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
plt.show = lambda *a, **k: None
`;

// Récolte des figures matplotlib en PNG base64, après le code utilisateur.
export const RECOLTE_FIGURES_PYTHON = `
def _pwavron_figures():
    import io, base64
    images = []
    try:
        import matplotlib.pyplot as plt
        for numero in plt.get_fignums():
            figure = plt.figure(numero)
            tampon = io.BytesIO()
            figure.savefig(tampon, format="png", dpi=130, bbox_inches="tight")
            images.append(base64.b64encode(tampon.getvalue()).decode("ascii"))
        plt.close("all")
    except Exception:
        pass
    return images
_pwavron_figures()
`;
