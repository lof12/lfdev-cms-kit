#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
const srcDir = fs.existsSync(path.join(root, "frontend/src"))
  ? path.join(root, "frontend/src")
  : path.join(root, "src");

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(tsx|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(srcDir);
const usage = new Map();

for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf8");
  const re = /import\s+\w+\s+from\s+["']@\/components\/([^"']+)["']/g;
  let m;
  while ((m = re.exec(content))) {
    const comp = m[1];
    if (!usage.has(comp)) usage.set(comp, new Set());
    usage.get(comp).add(rel);
  }
}

console.log("=== BLOCS PARTAGÉS / SYNCHRONISÉS DÉTECTÉS ===");
let found = 0;
for (const [comp, users] of [...usage.entries()].sort((a, b) => b[1].size - a[1].size)) {
  if (users.size >= 2) {
    found++;
    console.log(`- ${comp} (${users.size} fichiers) :`);
    for (const u of users) console.log(`    • ${u}`);
  }
}
if (!found) console.log("Aucun composant partagé détecté.");
