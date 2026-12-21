#!/usr/bin/env node
/**
 * Auto-détecte les champs réellement présents dans le Header/Navbar et le Footer
 * du site cible afin de générer un `chromeConfig` sur mesure pour `<EditorBar>`.
 *
 * Usage : node PowerAICMS/scripts/scan-chrome.mjs [racine_du_projet]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
const CANDIDATE_SRCS = ["src", "frontend/src", "web/src", "apps/web/src"];
const SRC_DIR =
  CANDIDATE_SRCS.map((rel) => path.join(ROOT, rel)).find((p) =>
    fs.existsSync(path.join(p, "app"))
  ) ?? path.join(ROOT, "src");
const COMPONENTS_DIR = path.join(SRC_DIR, "components");

function readFirst(names) {
  for (const name of names) {
    const p = path.join(COMPONENTS_DIR, name);
    if (fs.existsSync(p)) return { file: path.relative(ROOT, p).replace(/\\/g, "/"), src: fs.readFileSync(p, "utf8") };
  }
  return null;
}

const header = readFirst(["Navbar.tsx", "Header.tsx", "SiteHeader.tsx", "TopBar.tsx"]);
const footer = readFirst(["Footer.tsx", "SiteFooter.tsx"]);

const detect = (src, re) => (src ? re.test(src) : false);

const config = {
  header: {
    showLogo: detect(header?.src, /<BrandLogo|<img|<Image|logo/i),
    showName: true,
    showSubtitle: detect(header?.src, /subtitle|tagline|sous-titre/i),
    showPhone: detect(header?.src, /tel:|phone|téléphone|numéro|appeler/i),
    showCta: detect(header?.src, /href=\{?["'`]\/app|cta|Lancer le Studio|Essai gratuit|Demander/i),
    showAccountButton: detect(header?.src, /Mon compte|Connexion|\/login|\/compte/i),
    showLinks: detect(header?.src, /<nav\b/i),
  },
  footer: {
    showLogo: detect(footer?.src, /<BrandLogo|<img|<Image|logo/i),
    showDescription: detect(footer?.src, /<p\b/i),
    showNavTitle: detect(footer?.src, /<h[34]\b/i),
    showContactTitle: detect(footer?.src, /contact/i),
    showPhone: detect(footer?.src, /tel:|phone|téléphone/i),
    showEmail: detect(footer?.src, /mailto:|@[\w.-]+\.\w+/i),
    showAddress: detect(footer?.src, /\b(address|adresse|rue|avenue|boulevard)\b/i),
    showHours: detect(footer?.src, /horaire|hours|lun\s*-|ouvert/i),
    showCopyright: detect(footer?.src, /©|copyright|tous droits/i),
    showLinks: detect(footer?.src, /<Link\b|<a\b/i),
  },
};

console.log("=== SCAN POWERAICMS : CONFIGURATION HEADER & FOOTER ===\n");
console.log(`Header analysé : ${header?.file ?? "non trouvé"}`);
console.log(`Footer analysé : ${footer?.file ?? "non trouvé"}\n`);
console.log("chromeConfig recommandé à passer dans <EditorBar chromeConfig={...} /> :\n");
console.log(JSON.stringify(config, null, 2));
