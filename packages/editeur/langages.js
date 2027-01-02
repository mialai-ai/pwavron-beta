// Coloration syntaxique légère pour les langages que le bundle
// CodeMirror embarqué ne couvre pas (retour de Miai du 2027-01-02 :
// « il manque la coloration syntaxique, notamment pour JSON », et
// ts, java, c, cpp, rs, go, xml, yaml, toml, sql, php, sh, svg
// tombaient sans aucune coloration).
// Code original, aucune dépendance, aucun téléchargement : des modes
// StreamLanguage simples (mots-clés, chaînes, nombres, commentaires)
// écrits pour Pwavron. Le JSON, Python, JavaScript, HTML, CSS,
// Markdown et LaTeX gardent les vrais analyseurs du bundle.

const MOTS = (texte) => new Set(texte.split(/\s+/).filter(Boolean));

// Fabrique un mode générique de type C / script.
function modeGenerique({
  motsCles, atomes = "", types = "",
  commentaireLigne = ["//"], commentaireBloc = true,
  chaines = ["\"", "'", "`"], prefixeVariable = "",
  insensibleCasse = false,
}) {
  const cles = MOTS(motsCles);
  const atomesSet = MOTS(atomes);
  const typesSet = MOTS(types);
  return {
    startState: () => ({ bloc: false, chaine: null }),
    copyState: (etat) => ({ ...etat }),
    token(stream, etat) {
      if (etat.bloc) {
        if (stream.match(/^.*?\*\//)) etat.bloc = false;
        else stream.skipToEnd();
        return "comment";
      }
      if (etat.chaine) {
        const fermeture = etat.chaine;
        let caractere;
        while ((caractere = stream.next()) != null) {
          if (caractere === "\\") stream.next();
          else if (caractere === fermeture) { etat.chaine = null; break; }
        }
        return "string";
      }
      if (stream.eatSpace()) return null;
      for (const marque of commentaireLigne) {
        if (stream.match(marque)) { stream.skipToEnd(); return "comment"; }
      }
      if (commentaireBloc && stream.match("/*")) {
        if (!stream.match(/^.*?\*\//)) etat.bloc = true;
        return "comment";
      }
      const debut = stream.peek();
      if (chaines.includes(debut)) {
        stream.next();
        etat.chaine = debut;
        let caractere;
        while ((caractere = stream.next()) != null) {
          if (caractere === "\\") stream.next();
          else if (caractere === debut) { etat.chaine = null; break; }
        }
        return "string";
      }
      if (prefixeVariable && debut === prefixeVariable
          && stream.match(new RegExp(`^\\${prefixeVariable}[A-Za-z_]\\w*`))) {
        return "variableName";
      }
      if (/\d/.test(debut)
          && stream.match(/^(0[xX][0-9a-fA-F_]+|\d[\d_]*(\.\d+)?([eE][+-]?\d+)?)/)) {
        return "number";
      }
      if (stream.match(/^#[A-Za-z_]\w*/)) return "meta";
      if (stream.match(/^@[A-Za-z_]\w*/)) return "meta";
      const mot = stream.match(/^[A-Za-z_$][\w$]*/);
      if (mot) {
        const texte = insensibleCasse ? mot[0].toLowerCase() : mot[0];
        if (cles.has(texte)) return "keyword";
        if (atomesSet.has(texte)) return "atom";
        if (typesSet.has(texte) || /^[A-Z]/.test(mot[0])) return "typeName";
        if (stream.match(/^\s*(?=\()/)) return "variableName";
        return null;
      }
      stream.next();
      return /[+\-*/%=<>!&|^~?:]/.test(debut) ? "operator" : null;
    },
  };
}

const CLES_C = "if else for while do switch case default break continue "
  + "return goto sizeof typedef struct union enum static const volatile "
  + "extern inline restrict signed unsigned void";
const TYPES_C = "int char short long float double bool size_t uint8_t "
  + "uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t FILE";

export const MODES = {
  typescript: () => modeGenerique({
    motsCles: "const let var function return if else for while do switch "
      + "case default break continue new delete typeof instanceof in of "
      + "class extends super this import export from default async await "
      + "yield try catch finally throw interface type enum namespace "
      + "public private protected readonly abstract implements keyof "
      + "declare static get set void",
    atomes: "true false null undefined NaN Infinity",
    types: "string number boolean any unknown never object symbol bigint "
      + "Promise Array Record Map Set Date Error",
    commentaireLigne: ["//"],
  }),
  java: () => modeGenerique({
    motsCles: "public private protected class interface enum extends "
      + "implements static final abstract void return if else for while "
      + "do switch case default break continue new this super try catch "
      + "finally throw throws import package instanceof synchronized "
      + "volatile transient native var record sealed permits",
    atomes: "true false null",
    types: "int long short byte char float double boolean String Object "
      + "List Map Set Optional",
  }),
  c: () => modeGenerique({
    motsCles: CLES_C, atomes: "true false NULL nullptr", types: TYPES_C,
  }),
  cpp: () => modeGenerique({
    motsCles: CLES_C + " class namespace template typename virtual "
      + "public private protected friend operator new delete this "
      + "constexpr noexcept override final using auto concept requires",
    atomes: "true false nullptr NULL",
    types: TYPES_C + " string vector map set unique_ptr shared_ptr",
  }),
  csharp: () => modeGenerique({
    motsCles: "public private protected internal class interface struct "
      + "enum namespace using static void return if else for foreach "
      + "while do switch case default break continue new this base try "
      + "catch finally throw async await var out ref in is as sealed "
      + "abstract virtual override readonly event delegate record",
    atomes: "true false null",
    types: "int long short byte char float double decimal bool string "
      + "object List Dictionary Task",
  }),
  rust: () => modeGenerique({
    motsCles: "fn let mut const static struct enum trait impl for in "
      + "if else match while loop return break continue pub use mod "
      + "crate self Self super where type async await move ref dyn "
      + "unsafe extern",
    atomes: "true false None Some Ok Err",
    types: "i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 "
      + "bool char str String Vec Option Result Box",
    chaines: ["\""],
  }),
  go: () => modeGenerique({
    motsCles: "package import func var const type struct interface map "
      + "chan go defer return if else for range switch case default "
      + "break continue select fallthrough goto",
    atomes: "true false nil iota",
    types: "int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 "
      + "float32 float64 bool string byte rune error",
  }),
  kotlin: () => modeGenerique({
    motsCles: "fun val var class object interface companion init "
      + "constructor if else when for while do return break continue "
      + "import package as is in out data sealed enum open final "
      + "abstract override private protected public internal suspend "
      + "inline reified lateinit by lazy",
    atomes: "true false null this super it",
    types: "Int Long Short Byte Char Float Double Boolean String Unit "
      + "List Map Set Any Nothing",
  }),
  swift: () => modeGenerique({
    motsCles: "func let var class struct enum protocol extension "
      + "import if else guard switch case default for while repeat "
      + "return break continue defer do try catch throw throws "
      + "public private internal fileprivate open final static "
      + "override weak lazy mutating inout async await actor",
    atomes: "true false nil self Self super",
    types: "Int Double Float Bool String Character Array Dictionary Set "
      + "Optional Error",
    commentaireLigne: ["//"],
  }),
  php: () => modeGenerique({
    motsCles: "function return if elseif else foreach for while do "
      + "switch case default break continue class interface trait "
      + "extends implements public private protected static final "
      + "abstract new echo print require include require_once "
      + "include_once namespace use as try catch finally throw "
      + "instanceof global fn match enum readonly",
    atomes: "true false null TRUE FALSE NULL",
    commentaireLigne: ["//", "#"],
    prefixeVariable: "$",
  }),
  shell: () => modeGenerique({
    motsCles: "if then else elif fi for while until do done case esac "
      + "function return break continue local export readonly declare "
      + "typeset set unset shift source alias in select time coproc",
    atomes: "true false",
    commentaireLigne: ["#"],
    commentaireBloc: false,
    prefixeVariable: "$",
  }),
  sql: () => modeGenerique({
    motsCles: "select from where insert into values update set delete "
      + "create table view index drop alter add primary key foreign "
      + "references join left right inner outer full on group by order "
      + "having limit offset union all distinct as and or not null is "
      + "in like between exists case when then else end count sum avg "
      + "min max begin commit rollback transaction grant",
    atomes: "true false",
    commentaireLigne: ["--"],
    chaines: ["'", "\""],
    insensibleCasse: true,
  }),
  ruby: () => modeGenerique({
    motsCles: "def end class module if elsif else unless case when "
      + "while until for do begin rescue ensure raise return yield "
      + "self nil require include extend attr_accessor attr_reader "
      + "attr_writer lambda proc loop next redo retry then in",
    atomes: "true false nil",
    commentaireLigne: ["#"],
    commentaireBloc: false,
    prefixeVariable: "@",
  }),
  lua: () => modeGenerique({
    motsCles: "and break do else elseif end false for function goto if "
      + "in local nil not or repeat return then true until while",
    atomes: "true false nil",
    commentaireLigne: ["--"],
    commentaireBloc: false,
  }),
  perl: () => modeGenerique({
    motsCles: "sub my our local use package return if elsif else unless "
      + "while until for foreach next last redo die warn print say "
      + "given when default state",
    atomes: "undef",
    commentaireLigne: ["#"],
    commentaireBloc: false,
    prefixeVariable: "$",
  }),
  r: () => modeGenerique({
    motsCles: "if else for while repeat break next function return in "
      + "library require",
    atomes: "TRUE FALSE NULL NA NaN Inf",
    commentaireLigne: ["#"],
    commentaireBloc: false,
  }),
  xml: () => ({
    startState: () => ({ commentaire: false }),
    copyState: (etat) => ({ ...etat }),
    token(stream, etat) {
      if (etat.commentaire) {
        if (stream.match(/^.*?-->/)) etat.commentaire = false;
        else stream.skipToEnd();
        return "comment";
      }
      if (stream.match("<!--")) {
        if (!stream.match(/^.*?-->/)) etat.commentaire = true;
        return "comment";
      }
      if (stream.match(/^<\?[\s\S]*?\?>/)) return "meta";
      if (stream.match(/^<!\[CDATA\[[\s\S]*?\]\]>/)) return "string";
      if (stream.match(/^<!DOCTYPE[^>]*>/i)) return "meta";
      if (stream.match(/^<\/?[A-Za-z_][\w:.-]*/)) return "tag";
      if (stream.match(/^\/?>/)) return "tag";
      if (stream.match(/^[A-Za-z_][\w:.-]*(?=\s*=)/)) return "attributeName";
      if (stream.match(/^"[^"]*"|^'[^']*'/)) return "string";
      if (stream.match(/^&(#\d+|#x[0-9a-fA-F]+|[A-Za-z]+);/)) return "atom";
      stream.next();
      return null;
    },
  }),
  yaml: () => ({
    startState: () => ({}),
    copyState: (etat) => ({ ...etat }),
    token(stream) {
      if (stream.sol() && stream.match(/^(---|\.\.\.)\s*$/)) return "meta";
      if (stream.eatSpace()) return null;
      if (stream.match("#")) { stream.skipToEnd(); return "comment"; }
      if (stream.sol() || stream.column() <= 2) {
        if (stream.match(/^[^:\s#][^:#]*?(?=:(\s|$))/)) {
          return "propertyName";
        }
      }
      if (stream.match(/^"([^"\\]|\\.)*"|^'[^']*'/)) return "string";
      if (stream.match(/^-?\d[\d_]*(\.\d+)?([eE][+-]?\d+)?\b/)) {
        return "number";
      }
      if (stream.match(/^(true|false|null|yes|no|on|off|~)\b/i)) {
        return "atom";
      }
      if (stream.match(/^[&*][\w-]+/)) return "meta";
      stream.next();
      return null;
    },
  }),
  toml: () => ({
    startState: () => ({}),
    copyState: (etat) => ({ ...etat }),
    token(stream) {
      if (stream.eatSpace()) return null;
      if (stream.match("#") || stream.match(";")) {
        stream.skipToEnd();
        return "comment";
      }
      if (stream.sol() && stream.match(/^\[\[?[^\]]+\]\]?/)) return "tag";
      if (stream.match(/^"([^"\\]|\\.)*"|^'[^']*'/)) return "string";
      if (stream.match(/^-?\d[\d_]*(\.\d+)?([eE][+-]?\d+)?\b/)) {
        return "number";
      }
      if (stream.match(/^(true|false)\b/)) return "atom";
      if (stream.match(/^[A-Za-z0-9_.-]+(?=\s*=)/)) return "propertyName";
      stream.next();
      return null;
    },
  }),
};

export const LANGAGES_COLORES = Object.keys(MODES);
