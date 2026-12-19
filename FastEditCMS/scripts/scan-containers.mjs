#!/usr/bin/env node
/**
 * Script d'auto-détection des routes, conteneurs sémantiques, titres et images
 * d'un projet Next.js (App Router) pour préparer le schéma `src/content/*.json`.
 *
 * Usage : node lfdev-cms-kit/scripts/scan-containers.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const APP_DIR = path.join(ROOT, "src", "app");
const COMPONENTS_DIR = path.join(ROOT, "src", "components");
const IGNORED_DIRS = new Set(["api", "edit", "keystatic", "admin", ".well-known"]);

function walk(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), results);
    } else if (/\.(tsx|jsx)$/.test(entry.name)) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results;
}

function analyzeFile(filePath) {
  const rel = path.relative(ROOT, filePath).replace(/\\/g, "/");
  const src = fs.readFileSync(filePath, "utf-8");

  const tags = ["header", "footer", "main", "section", "article", "h1", "h2", "h3", "details"];
  const counts = {};
  for (const tag of tags) {
    const matches = src.match(new RegExp(`<${tag}(\\s|>)`, "g"));
    if (matches?.length) counts[tag] = matches.length;
  }

  const images = [];
  const imgRegex = /<(?:Image|img)\b[^>]*src=\{?["'`]([^"'`]+)["'`]/g;
  let m;
  while ((m = imgRegex.exec(src))) {
    images.push(m[1]);
  }

  const isMetadataStatic = /export\s+const\s+metadata/.test(src);
  const isDynamicRoute = /\[[^\]]+\]/.test(rel);
  const usesDangerously = /dangerouslySetInnerHTML/.test(src);

  return { rel, counts, images, isMetadataStatic, isDynamicRoute, usesDangerously };
}

const appFiles = walk(APP_DIR);
const componentFiles = walk(COMPONENTS_DIR);

console.log("=== AUDIT LFDEV-CMS : ROUTES & CONTENEURS DETECTES ===\n");

console.log(`-- Pages & Layouts (${appFiles.length}) --`);
for (const file of appFiles) {
  const info = analyzeFile(file);
  const tagsSummary = Object.entries(info.counts)
    .map(([k, v]) => `${k}:${v}`)
    .join(", ");
  const flags = [
    info.isDynamicRoute ? "DYNAMIQUE" : null,
    info.isMetadataStatic ? "SEO-STATIQUE" : null,
    info.usesDangerously ? "HTML-BRUT" : null,
  ]
    .filter(Boolean)
    .join(" | ");
  console.log(`- ${info.rel}${flags ? ` [${flags}]` : ""}`);
  if (tagsSummary) console.log(`    Balises : ${tagsSummary}`);
  if (info.images.length) console.log(`    Images  : ${info.images.join(", ")}`);
}

console.log(`\n-- Composants (${componentFiles.length}) --`);
for (const file of componentFiles) {
  const info = analyzeFile(file);
  const tagsSummary = Object.entries(info.counts)
    .map(([k, v]) => `${k}:${v}`)
    .join(", ");
  console.log(`- ${info.rel}`);
  if (tagsSummary) console.log(`    Balises : ${tagsSummary}`);
  if (info.images.length) console.log(`    Images  : ${info.images.join(", ")}`);
}

console.log("\n=== FIN DE L'AUDIT ===");
