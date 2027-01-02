// Horloge Pwavron : calculs purs, aucune dépendance. Fuseaux via Intl,
// aucun serveur, aucune donnée envoyée.

export const FUSEAUX_COURANTS = [
  "Europe/Paris", "Europe/London", "Europe/Madrid", "Europe/Rome",
  "Europe/Berlin", "Africa/Casablanca", "Africa/Dakar", "America/Montreal",
  "America/New_York", "America/Chicago", "America/Denver",
  "America/Los_Angeles", "America/Sao_Paulo", "Asia/Dubai", "Asia/Karachi",
  "Asia/Kolkata", "Asia/Bangkok", "Asia/Shanghai", "Asia/Tokyo",
  "Australia/Sydney", "Pacific/Auckland", "UTC",
];

export function listeFuseaux() {
  try {
    const tous = Intl.supportedValuesOf?.("timeZone");
    if (Array.isArray(tous) && tous.length) return tous;
  } catch { /* repli ci-dessous */ }
  return [...FUSEAUX_COURANTS];
}

export function formaterHeure(date, { format12 = false, secondes = true, fuseau } = {}) {
  return new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit", minute: "2-digit",
    ...(secondes ? { second: "2-digit" } : {}),
    hour12: format12, ...(fuseau ? { timeZone: fuseau } : {}),
  }).format(date);
}

export function formaterDate(date, { fuseau } = {}) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    ...(fuseau ? { timeZone: fuseau } : {}),
  }).format(date);
}

// Durée lisible : 01:23:45.6 ou 04:05 selon les centièmes demandés.
export function formaterDuree(ms, { centiemes = false } = {}) {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3600000);
  const m = Math.floor(total % 3600000 / 60000);
  const s = Math.floor(total % 60000 / 1000);
  const base = h > 0
    ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return centiemes
    ? `${base}.${String(Math.floor(total % 1000 / 10)).padStart(2, "0")}` : base;
}

// Prochain déclenchement d'une alarme { heure:"07:30", jours:[0..6] }.
// jours vide = une seule fois, au prochain passage de l'heure.
export function prochainDeclenchement(alarme, maintenant = new Date()) {
  const [h, m] = String(alarme.heure ?? "07:00").split(":").map(Number);
  for (let ajout = 0; ajout < 8; ajout++) {
    const candidat = new Date(maintenant);
    candidat.setDate(candidat.getDate() + ajout);
    candidat.setHours(h || 0, m || 0, 0, 0);
    if (candidat <= maintenant) continue;
    const jours = alarme.jours ?? [];
    if (jours.length && !jours.includes(candidat.getDay())) continue;
    return candidat;
  }
  return null;
}

export function resteAvant(cible, maintenant = new Date()) {
  return Math.max(0, new Date(cible).getTime() - maintenant.getTime());
}
