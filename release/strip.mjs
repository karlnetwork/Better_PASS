// Retire les commentaires de fichiers JS, CSS et HTML sans toucher aux chaînes, gabarits ni expressions régulières.
// Usage : node strip.mjs <fichier>...   (réécrit les fichiers en place)
import fs from "node:fs";

function stripJS(src) {
  let out = "", i = 0, lastSig = "";
  const stack = []; // profondeur des ${ } dans les gabarits
  const regexOK = () => !lastSig || /[(,=:[!&|?{};+\-*%<>~^]$/.test(lastSig) || /\b(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/.test(lastSig);
  const emit = (s) => { out += s; if (/\S/.test(s)) lastSig = (lastSig + s).replace(/\s+/g, " ").slice(-12).trimEnd(); };
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && n === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 2; out += " "; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === "\\") j++; j++; }
      emit(src.slice(i, j + 1)); i = j + 1; continue;
    }
    if (c === "`" || (c === "}" && stack.length && stack[stack.length - 1] === 0)) {
      if (c === "}") stack.pop();
      let j = i + 1;
      while (j < src.length) {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === "`") { j++; break; }
        if (src[j] === "$" && src[j + 1] === "{") { j += 2; stack.push(0); break; }
        j++;
      }
      emit(src.slice(i, j)); i = j; continue;
    }
    if (c === "{" && stack.length) stack[stack.length - 1]++;
    if (c === "}" && stack.length) stack[stack.length - 1]--;
    if (c === "/" && regexOK()) {
      let j = i + 1, cls = false;
      while (j < src.length) {
        if (src[j] === "\\") { j += 2; continue; }
        if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false;
        else if (src[j] === "/" && !cls) break;
        else if (src[j] === "\n") break;
        j++;
      }
      j++; while (/[a-z]/i.test(src[j] || "")) j++;
      emit(src.slice(i, j)); i = j; continue;
    }
    emit(c); i++;
  }
  return tidy(out);
}

function stripCSS(src) {
  let out = "", i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === "'" || c === '"') { let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === "\\") j++; j++; } out += src.slice(i, j + 1); i = j + 1; continue; }
    out += c; i++;
  }
  return tidy(out);
}

function stripHTML(src) {
  src = src.replace(/<!--[\s\S]*?-->/g, "");
  src = src.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, b, c) => a + "\n" + stripCSS(b).trim() + "\n" + c);
  src = src.replace(/(<script(?![^>]*\bsrc=)[^>]*>)([\s\S]*?)(<\/script>)/gi, (_, a, b, c) => a + "\n" + stripJS(b).trim() + "\n" + c);
  return tidy(src);
}

// lignes vides en trop et espaces de fin de ligne laissés par les commentaires retirés
const tidy = (s) => s.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").replace(/^\s*\n/, "");

for (const f of process.argv.slice(2)) {
  const src = fs.readFileSync(f, "utf8");
  const out = f.endsWith(".js") || f.endsWith(".mjs") ? stripJS(src) : f.endsWith(".css") ? stripCSS(src) : f.endsWith(".html") ? stripHTML(src) : src;
  fs.writeFileSync(f, out.endsWith("\n") ? out : out + "\n");
}
