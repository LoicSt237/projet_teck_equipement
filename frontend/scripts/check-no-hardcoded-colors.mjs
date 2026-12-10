// Interdit les couleurs littérales (hexadécimal, rgb(), hsl()…) en dehors du fichier de jetons.
// Les composants et écrans doivent passer par les jetons sémantiques (classes Tailwind ou var(--color-*)).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
// Seuls lieux autorisés : le fichier de jetons et le module qui convertit ses valeurs pour l'affichage.
const ALLOWED = [join("src", "styles", "tokens.css"), join("src", "design", "tokens.ts")];
const EXTENSIONS = new Set([".ts", ".tsx", ".css", ".html"]);

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g;
// rgb()/hsl() littéraux ; rgb(var(--x)) reste autorisé car il lit un jeton.
const FUNC = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*(?!var\()/g;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "coverage") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

/** Renvoie la liste des violations d'un texte : { line, match }. */
export function findHardcodedColors(text) {
  const violations = [];
  text.split(/\r?\n/).forEach((lineText, index) => {
    // <meta name="theme-color"> ne peut pas lire un jeton CSS : sa valeur littérale est vérifiée par src/pwa/manifest.test.ts
    // (elle doit égaler le jeton correspondant).
    if (/<meta\s+name="theme-color"/.test(lineText)) return;
    // Ignore les ancres d'URL et identifiants (ex. href="#main") : un hexadécimal valide mais précédé d'un guillemet
    // seul est ambigu ; on ne signale que les valeurs de 3/4/6/8 chiffres hexadécimaux.
    for (const m of lineText.matchAll(HEX)) {
      const before = lineText[m.index - 1];
      if (before === "&") continue; // entité HTML (&#123;)
      if (/href=["']$/.test(lineText.slice(0, m.index))) continue;
      violations.push({ line: index + 1, match: m[0] });
    }
    for (const m of lineText.matchAll(FUNC)) violations.push({ line: index + 1, match: m[0] });
  });
  return violations;
}

function main() {
  const files = [...walk(join(root, "src")), join(root, "index.html"), join(root, "tailwind.config.ts")];
  const problems = [];
  for (const file of files) {
    const rel = relative(root, file);
    if (ALLOWED.includes(rel.split("/").join(sep))) continue;
    const dot = rel.lastIndexOf(".");
    if (!EXTENSIONS.has(rel.slice(dot))) continue;
    for (const v of findHardcodedColors(readFileSync(file, "utf8"))) problems.push(`${rel}:${v.line}  ${v.match}`);
  }
  if (problems.length > 0) {
    console.error("Couleurs littérales interdites (utiliser les jetons de src/styles/tokens.css) :");
    for (const p of problems) console.error("  " + p);
    process.exit(1);
  }
  console.log("Aucune couleur littérale hors du fichier de jetons.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
