#!/usr/bin/env node
/**
 * Script de vérification post-installation PowerAICMS.
 * Détecte :
 *  1) Les pages publiques qui ne chargent pas leur contenu via Supabase SSR
 *     (`getContentOrFallback` / `getContent` / helper `@/lib/content`)
 *  2) Les balises éditoriales potentiellement non branchées (`<h1>`, `<h2>`, `<h3>`,
 *     `<p>`, `<img>`, `<Image>`) dans les pages publiques et composants partagés
 *  3) Les badges flottants au survol interdits dans `EditableText.tsx`
 *
 * Ignore automatiquement les routes techniques/auth/app/paiement et les
 * composants tarifaires (prix et boutons d'achat Stripe/Supabase verrouillés).
 *
 * Usage : node PowerAICMS/scripts/scan-unwired.mjs [racine_du_projet]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
const CANDIDATE_SRCS = ["src", "frontend/src", "web/src", "apps/web/src"];
const SRC_DIR =
  CANDIDATE_SRCS.map((rel) => path.join(ROOT, rel)).find((p) =>
    fs.existsSync(path.join(p, "app"))
  ) ?? path.join(ROOT, "src");

const APP_DIR = path.join(SRC_DIR, "app");
const COMPONENTS_DIR = path.join(SRC_DIR, "components");

const IGNORED_APP_DIRS = new Set([
  "api",
  "edit",
  "admin",
  "app",
  "login",
  "signup",
  "register",
  "reset-password",
  "compte",
  "account",
  "checkout",
  ".well-known",
]);

const IGNORED_COMPONENT_PATTERNS = [
  /Pricing/i,
  /Checkout/i,
  /Stripe/i,
  /Auth/i,
  /Login/i,
  /Turnstile/i,
  /JsonLd/i,
  /ProtectedSiret/i,
  /BrandLogo/i,
];

function walk(dir, ignoredDirs = new Set(), out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (ignoredDirs.has(entry.name)) continue;
      walk(path.join(dir, entry.name), ignoredDirs, out);
    } else if (/\.(tsx|jsx)$/.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

function countRawTag(src, tag) {
  const re = new RegExp(`<${tag}(\\s|>)`, "g");
  return (src.match(re) ?? []).length;
}

function checkFile(filePath, isPage) {
  const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
  const src = fs.readFileSync(filePath, "utf8");
  const hasEditableText = /<EditableText\b/.test(src);
  const hasEditableImage = /<EditableImage\b/.test(src);
  const delegatesToComponent =
    isPage && /return\s+(?:await\s+)?<[A-Z]\w+/.test(src) && !/<main\b/.test(src);
  const loadsCmsContent =
    /getContentOrFallback|getContent|getHomeContent|getLegalContent|getVerticalPageData|from\s+["']@\/lib\/content["']|useLiveContentValue/.test(
      src
    );

  const headings =
    countRawTag(src, "h1") + countRawTag(src, "h2") + countRawTag(src, "h3");
  const images = countRawTag(src, "img") + countRawTag(src, "Image");

  const warnings = [];
  if (isPage && !loadsCmsContent) {
    warnings.push("aucun chargement SSR Supabase (`getContentOrFallback` / `@/lib/content`)");
  }
  if (!delegatesToComponent && headings > 0 && !hasEditableText) {
    warnings.push(`${headings} titre(s) H1-H3 sans <EditableText>`);
  }
  if (!delegatesToComponent && images > 0 && !hasEditableImage) {
    warnings.push(`${images} image(s) <img>/<Image> sans <EditableImage>`);
  }

  return { rel, warnings, hasEditableText, hasEditableImage, loadsCmsContent };
}

console.log("=== VÉRIFICATION POWERAICMS : COUVERTURE ÉDITABLE & PERSISTANCE ===\n");
console.log(`Source détectée : ${path.relative(ROOT, SRC_DIR).replace(/\\/g, "/") || "src"}\n`);

let totalWarnings = 0;

const pageFiles = walk(APP_DIR, IGNORED_APP_DIRS).filter((f) =>
  /\/page\.(tsx|jsx)$/.test(f.replace(/\\/g, "/"))
);
console.log(`-- Pages publiques (${pageFiles.length}) --`);
for (const file of pageFiles) {
  const res = checkFile(file, true);
  if (res.warnings.length) {
    totalWarnings += res.warnings.length;
    console.log(`⚠ ${res.rel}`);
    for (const w of res.warnings) console.log(`    • ${w}`);
  } else {
    console.log(`✓ ${res.rel}`);
  }
}

const compFiles = walk(COMPONENTS_DIR).filter(
  (f) => !IGNORED_COMPONENT_PATTERNS.some((re) => re.test(path.basename(f)))
);
console.log(`\n-- Composants de contenu (${compFiles.length}) --`);
for (const file of compFiles) {
  const res = checkFile(file, false);
  if (res.warnings.length) {
    totalWarnings += res.warnings.length;
    console.log(`⚠ ${res.rel}`);
    for (const w of res.warnings) console.log(`    • ${w}`);
  } else {
    console.log(`✓ ${res.rel}`);
  }
}

const editableTextPath = path.join(SRC_DIR, "powerai-cms", "components", "EditableText.tsx");
if (fs.existsSync(editableTextPath)) {
  const et = fs.readFileSync(editableTextPath, "utf8");
  if (/showLabelBadge/.test(et)) {
    totalWarnings++;
    console.log(`\n⚠ ${path.relative(ROOT, editableTextPath).replace(/\\/g, "/")}`);
    console.log("    • Badge flottant au survol détecté (`showLabelBadge`) — à supprimer");
  }
}

const layoutPath = ["layout.tsx", "layout.jsx"]
  .map((f) => path.join(APP_DIR, f))
  .find((p) => fs.existsSync(p));
if (layoutPath) {
  const layoutSrc = fs.readFileSync(layoutPath, "utf8");
  const missingProps = [];
  if (!/initialSite\s*=/.test(layoutSrc)) missingProps.push("initialSite");
  if (!/initialNav\s*=/.test(layoutSrc)) missingProps.push("initialNav");
  if (!/chromeConfig\s*=/.test(layoutSrc)) missingProps.push("chromeConfig");
  if (!/initialSeoPages\s*=/.test(layoutSrc)) missingProps.push("initialSeoPages");
  if (missingProps.length) {
    totalWarnings += missingProps.length;
    console.log(`\n⚠ ${path.relative(ROOT, layoutPath).replace(/\\/g, "/")}`);
    console.log(
      `    • Props <EditorBar> manquantes (cache Header/Footer/SEO) : ${missingProps.join(", ")}`
    );
  }
}

const projectRoot = path.dirname(SRC_DIR);
const tailwindPath = ["tailwind.config.js", "tailwind.config.ts", "tailwind.config.mjs"]
  .map((f) => path.join(projectRoot, f))
  .find((p) => fs.existsSync(p));
if (tailwindPath) {
  const twSrc = fs.readFileSync(tailwindPath, "utf8");
  if (!twSrc.includes("powerai-cms")) {
    totalWarnings++;
    console.log(`\n⚠ ${path.relative(ROOT, tailwindPath).replace(/\\/g, "/")}`);
    console.log(
      '    • "./src/powerai-cms/**/*.{js,ts,jsx,tsx,mdx}" manquant dans `content` (casse le CSS/scroll/couleurs des modales CMS)'
    );
  }
}

console.log(`\n=== RÉSUMÉ : ${totalWarnings} point(s) à corriger ===`);
process.exit(totalWarnings > 0 ? 1 : 0);
