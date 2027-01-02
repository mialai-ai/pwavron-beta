// Texte stylisé Unicode Pwavron : transformations pures, aucune dépendance.
// Les lettres accentuées sont ramenées à leur lettre de base pour les styles
// qui n'existent qu'en ASCII ; les autres caractères sont conservés.

const ALPHABET = "abcdefghijklmnopqrstuvwxyz";
const CHIFFRES = "0123456789";

function table(departMajuscule, departMinuscule, departChiffre, exceptions = {}) {
  const correspondance = new Map(Object.entries(exceptions));
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].forEach((lettre, i) => {
    if (!correspondance.has(lettre)) {
      correspondance.set(lettre, String.fromCodePoint(departMajuscule + i));
    }
  });
  [...ALPHABET].forEach((lettre, i) => {
    if (!correspondance.has(lettre)) {
      correspondance.set(lettre, String.fromCodePoint(departMinuscule + i));
    }
  });
  if (departChiffre) {
    [...CHIFFRES].forEach((chiffre, i) => {
      if (!correspondance.has(chiffre)) {
        correspondance.set(chiffre, String.fromCodePoint(departChiffre + i));
      }
    });
  }
  return correspondance;
}

function depuisChaines(majuscules, minuscules, chiffres = "") {
  const correspondance = new Map();
  [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].forEach((l, i) => correspondance.set(l, [...majuscules][i] ?? l));
  [...ALPHABET].forEach((l, i) => correspondance.set(l, [...minuscules][i] ?? l));
  [...CHIFFRES].forEach((c, i) => correspondance.set(c, [...chiffres][i] ?? c));
  return correspondance;
}

const baseAscii = (caractere) => {
  const decompose = caractere.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return decompose.length === 1 ? decompose : caractere;
};

function appliquer(correspondance) {
  return (texte) => [...String(texte ?? "")]
    .map((caractere) => correspondance.get(baseAscii(caractere)) ?? caractere)
    .join("");
}

const combinant = (marque) => (texte) => [...String(texte ?? "")]
  .map((caractere) => caractere === " " || caractere === "\n"
    ? caractere : caractere + marque)
  .join("");

const RETOURNE = depuisChaines(
  "∀BƆᗡƎℲ⅁HIᒋꓘ⅃WNOԀΌᴚS⊥∩ΛMX⅄Z",
  "ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz",
  "0Ɩ2Ɛ4ϛ97686",
);

export const STYLES = [
  { id: "gras", nom: "Gras", transformer: appliquer(table(0x1d400, 0x1d41a, 0x1d7ce)) },
  { id: "italique", nom: "Italique",
    transformer: appliquer(table(0x1d434, 0x1d44e, null, { h: "ℎ" })) },
  { id: "gras-italique", nom: "Gras italique",
    transformer: appliquer(table(0x1d468, 0x1d482, null)) },
  { id: "script", nom: "Script",
    transformer: appliquer(table(0x1d49c, 0x1d4b6, null, {
      B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ",
      e: "ℯ", g: "ℊ", o: "ℴ",
    })) },
  { id: "script-gras", nom: "Script gras",
    transformer: appliquer(table(0x1d4d0, 0x1d4ea, null)) },
  { id: "gothique", nom: "Gothique",
    transformer: appliquer(table(0x1d504, 0x1d51e, null, {
      C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ",
    })) },
  { id: "gothique-gras", nom: "Gothique gras",
    transformer: appliquer(table(0x1d56c, 0x1d586, null)) },
  { id: "double-barre", nom: "Double barre",
    transformer: appliquer(table(0x1d538, 0x1d552, 0x1d7d8, {
      C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ",
    })) },
  { id: "sans", nom: "Sans empattements",
    transformer: appliquer(table(0x1d5a0, 0x1d5ba, 0x1d7e2)) },
  { id: "sans-gras", nom: "Sans gras",
    transformer: appliquer(table(0x1d5d4, 0x1d5ee, 0x1d7ec)) },
  { id: "sans-italique", nom: "Sans italique",
    transformer: appliquer(table(0x1d608, 0x1d622, null)) },
  { id: "sans-gras-italique", nom: "Sans gras italique",
    transformer: appliquer(table(0x1d63c, 0x1d656, null)) },
  { id: "monospace", nom: "Monospace",
    transformer: appliquer(table(0x1d670, 0x1d68a, 0x1d7f6)) },
  { id: "bulles", nom: "Bulles",
    transformer: appliquer(depuisChaines(
      "ⒶⒷⒸⒹⒺⒻⒼⒽⒾⒿⓀⓁⓂⓃⓄⓅⓆⓇⓈⓉⓊⓋⓌⓍⓎⓏ",
      "ⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩ",
      "⓪①②③④⑤⑥⑦⑧⑨")) },
  { id: "bulles-pleines", nom: "Bulles pleines",
    transformer: appliquer(depuisChaines(
      "🅐🅑🅒🅓🅔🅕🅖🅗🅘🅙🅚🅛🅜🅝🅞🅟🅠🅡🅢🅣🅤🅥🅦🅧🅨🅩",
      "🅐🅑🅒🅓🅔🅕🅖🅗🅘🅙🅚🅛🅜🅝🅞🅟🅠🅡🅢🅣🅤🅥🅦🅧🅨🅩",
      "⓿❶❷❸❹❺❻❼❽❾")) },
  { id: "carres", nom: "Carrés",
    transformer: appliquer(depuisChaines(
      "🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉",
      "🄰🄱🄲🄳🄴🄵🄶🄷🄸🄹🄺🄻🄼🄽🄾🄿🅀🅁🅂🅃🅄🅅🅆🅇🅈🅉")) },
  { id: "carres-pleins", nom: "Carrés pleins",
    transformer: appliquer(depuisChaines(
      "🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉",
      "🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉")) },
  { id: "pleine-largeur", nom: "Pleine largeur",
    transformer: (texte) => [...String(texte ?? "")].map((caractere) => {
      const code = baseAscii(caractere).codePointAt(0);
      if (code >= 0x21 && code <= 0x7e) return String.fromCodePoint(code + 0xfee0);
      return caractere === " " ? "　" : caractere;
    }).join("") },
  { id: "petites-capitales", nom: "Petites capitales",
    transformer: appliquer(depuisChaines(
      "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘꞯʀꜱᴛᴜᴠᴡxʏᴢ")) },
  { id: "petit-texte", nom: "Petit texte en exposant",
    transformer: appliquer(depuisChaines(
      "ᴬᴮᶜᴰᴱᶠᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᵠᴿˢᵀᵁⱽᵂˣʸᶻ",
      "ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖ۹ʳˢᵗᵘᵛʷˣʸᶻ",
      "⁰¹²³⁴⁵⁶⁷⁸⁹")) },
  { id: "indice", nom: "Indice",
    transformer: appliquer(depuisChaines(
      "ₐ₈꜀𝒹ₑ𝒻₉ₕᵢⱼₖₗₘₙₒₚqᵣₛₜᵤᵥ𝓌ₓᵧ𝓏",
      "ₐ♭꜀𝒹ₑ𝒻₉ₕᵢⱼₖₗₘₙₒₚqᵣₛₜᵤᵥ𝓌ₓᵧ𝓏",
      "₀₁₂₃₄₅₆₇₈₉")) },
  { id: "retourne", nom: "Retourné",
    transformer: (texte) => [...appliquer(RETOURNE)(texte)].reverse().join("") },
  { id: "espace", nom: "Espacé",
    transformer: (texte) => [...String(texte ?? "")].join(" ") },
  { id: "barre", nom: "Barré", transformer: combinant("\u0336") },
  { id: "souligne", nom: "Souligné", transformer: combinant("\u0332") },
  { id: "double-souligne", nom: "Double souligné", transformer: combinant("\u0333") },
  // Cercle combinant U+20DD : l'ancien U+20D9 « entouré de points »
  // rendait en rectangles vides sur le téléphone de Miai (2027-01-02),
  // absent des polices Android courantes ; U+20DD est couvert par
  // Noto Sans Symbols, embarquée en sous-ensemble pour l'aperçu.
  { id: "entoure", nom: "Entouré d'un cercle", transformer: combinant("\u20dd") },
  { id: "majuscules", nom: "MAJUSCULES",
    transformer: (texte) => String(texte ?? "").toLocaleUpperCase("fr") },
  { id: "minuscules", nom: "minuscules",
    transformer: (texte) => String(texte ?? "").toLocaleLowerCase("fr") },
  { id: "alternant", nom: "AlTeRnAnT",
    transformer: (texte) => [...String(texte ?? "")]
      .map((c, i) => i % 2 ? c.toLocaleUpperCase("fr") : c.toLocaleLowerCase("fr"))
      .join("") },
];

export function styliser(texte, idStyle) {
  const style = STYLES.find((s) => s.id === idStyle);
  return style ? style.transformer(texte) : String(texte ?? "");
}

export function tousLesStyles(texte) {
  return STYLES.map((style) => ({
    id: style.id, nom: style.nom, resultat: style.transformer(texte),
  }));
}
