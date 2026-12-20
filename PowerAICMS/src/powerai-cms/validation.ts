import { hasForbiddenKeys } from "./security";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 Mo
export const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 Mo
export const MAX_UPDATES_PER_BATCH = 500;

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
]);

export const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

/**
 * Normalise un nom de scope éditorial (ex: "home.json" -> "home",
 * "src/content/services/plomberie.json" -> "services/plomberie").
 */
export function normalizeScope(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^src\/content\//, "")
    .replace(/\.json$/i, "");
}

/**
 * Valide un nom de scope autorisé dans `cms_content.scope`.
 * Bloque path traversal, caractères spéciaux et chaînes vides.
 */
export function isValidScope(scope: string): boolean {
  if (
    !scope ||
    scope.length > 120 ||
    scope.includes("..") ||
    scope.includes("\\") ||
    scope.startsWith("/") ||
    scope.endsWith("/")
  ) {
    return false;
  }
  return /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(scope);
}

/**
 * Valide un nom de fichier image sûr pour le bucket Storage `cms-media`.
 */
export function isValidMediaFilename(filename: string): boolean {
  if (
    !filename ||
    filename.length > 160 ||
    filename.includes("..") ||
    filename.includes("/") ||
    filename.includes("\\")
  ) {
    return false;
  }
  const lower = filename.toLowerCase();
  return Array.from(ALLOWED_IMAGE_EXTENSIONS).some((ext) =>
    lower.endsWith(ext)
  );
}

/**
 * Met à jour une propriété imbriquée via un chemin pointé (ex: "hero.title" ou "items.0.label").
 * Protégé contre la pollution de prototype et la création de tableaux clairsemés.
 */
export function setNestedValue(
  obj: Record<string, unknown>,
  dotPath: string,
  value: unknown
): void {
  if (hasForbiddenKeys(value)) {
    throw new Error("Valeur contenant des clés interdites.");
  }
  const segments = dotPath.split(".").filter(Boolean);
  if (segments.length === 0 || segments.length > 10) {
    throw new Error(`Chemin invalide : ${dotPath}`);
  }

  let current: unknown = obj;
  for (let i = 0; i < segments.length - 1; i++) {
    const key = segments[i];
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      throw new Error("Chemin de propriété interdit.");
    }
    if (Array.isArray(current)) {
      const idx = Number(key);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        throw new Error(`Index invalide dans ${dotPath}`);
      }
      current = current[idx];
    } else if (current && typeof current === "object") {
      const rec = current as Record<string, unknown>;
      if (!(key in rec) || rec[key] === null || typeof rec[key] !== "object") {
        rec[key] = {};
      }
      current = rec[key];
    } else {
      throw new Error(`Chemin invalide : ${dotPath}`);
    }
  }

  const last = segments[segments.length - 1];
  if (last === "__proto__" || last === "constructor" || last === "prototype") {
    throw new Error("Chemin de propriété interdit.");
  }
  if (Array.isArray(current)) {
    const idx = Number(last);
    if (!Number.isInteger(idx) || idx < 0 || idx > current.length) {
      throw new Error(`Index invalide dans ${dotPath}`);
    }
    current[idx] = value;
  } else if (current && typeof current === "object") {
    (current as Record<string, unknown>)[last] = value;
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

function deepMergeSafe(
  target: Record<string, unknown>,
  patch: Record<string, unknown>,
  depth = 0
): void {
  if (depth > 15) {
    throw new Error("Profondeur maximale de fusion JSON dépassée.");
  }
  for (const [key, val] of Object.entries(patch)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      throw new Error("Clé JSON interdite détectée.");
    }
    if (
      val !== null &&
      typeof val === "object" &&
      !Array.isArray(val) &&
      target[key] !== null &&
      typeof target[key] === "object" &&
      !Array.isArray(target[key])
    ) {
      deepMergeSafe(
        target[key] as Record<string, unknown>,
        val as Record<string, unknown>,
        depth + 1
      );
    } else {
      target[key] = structuredClone(val);
    }
  }
}

/**
 * Applique le JSONB d'un brouillon sur l'objet de contenu existant.
 * Supporte à la fois :
 * - les clés en notation pointée (ex: `{ "hero.title": "Nouveau titre" }`),
 * - les objets imbriqués partiels ou complets (ex: `{ hero: { title: "Nouveau titre" } }`).
 */
export function applyDraftData(
  baseData: Record<string, unknown>,
  draftData: Record<string, unknown>
): Record<string, unknown> {
  if (hasForbiddenKeys(draftData)) {
    throw new Error("Brouillon contenant des clés JSON interdites.");
  }
  const next = structuredClone(baseData);
  const nestedPatch: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(draftData)) {
    if (key.includes(".")) {
      setNestedValue(next, key, value);
    } else {
      nestedPatch[key] = value;
    }
  }

  if (Object.keys(nestedPatch).length > 0) {
    deepMergeSafe(next, nestedPatch);
  }
  return next;
}
