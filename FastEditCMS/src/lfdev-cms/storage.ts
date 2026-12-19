import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { detectSafeImageType, hasForbiddenKeys } from "./security";

const GITHUB_API_BASE = "https://api.github.com";
const ALLOWED_CONTENT_PREFIX = "src/content/";
const ALLOWED_MEDIA_PREFIX = "public/media/";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 Mo

const ALLOWED_IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
]);

function getGitHubConfig() {
  const token = process.env.GITHUB_TOKEN || "";
  const owner = process.env.GITHUB_OWNER || "";
  const repoName = process.env.GITHUB_REPO || "";
  const combined = owner && repoName ? `${owner}/${repoName}` : "";
  const branch = process.env.GITHUB_BRANCH || "main";
  return { token, repo: combined, branch };
}

export function isValidContentPath(relativeFile: string): boolean {
  if (
    !relativeFile ||
    relativeFile.includes("..") ||
    relativeFile.includes("\\") ||
    relativeFile.startsWith("/") ||
    path.isAbsolute(relativeFile)
  ) {
    return false;
  }
  const normalized = path.posix.normalize(relativeFile);
  if (normalized !== relativeFile || normalized.startsWith("..") || normalized.startsWith("/")) {
    return false;
  }
  return /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.json$/.test(normalized);
}

export function isValidMediaFilename(filename: string): boolean {
  if (
    !filename ||
    filename.includes("..") ||
    filename.includes("/") ||
    filename.includes("\\")
  ) {
    return false;
  }
  const lower = filename.toLowerCase();
  return Array.from(ALLOWED_IMAGE_EXTENSIONS).some((ext) => lower.endsWith(ext));
}

function isDev(): boolean {
  return process.env.NODE_ENV !== "production";
}

async function githubRequest(endpoint: string, init: RequestInit = {}) {
  const { token, repo } = getGitHubConfig();
  if (!token || !repo) {
    throw new Error(
      "Configuration GitHub manquante (GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO)."
    );
  }
  return fetch(`${GITHUB_API_BASE}/repos/${repo}${endpoint}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
}

export async function listContentFiles(): Promise<
  Array<{ name: string; path: string; size: number }>
> {
  if (isDev()) {
    const contentRoot = path.resolve(process.cwd(), "src", "content");
    const results: Array<{ name: string; path: string; size: number }> = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile() && entry.name.endsWith(".json")) {
          const rel = path.relative(contentRoot, full).replace(/\\/g, "/");
          results.push({
            name: rel,
            path: `src/content/${rel}`,
            size: fs.statSync(full).size,
          });
        }
      }
    };
    walk(contentRoot);
    return results.sort((a, b) => a.name.localeCompare(b.name));
  }

  const { branch } = getGitHubConfig();
  const collect = async (
    dirPath: string
  ): Promise<Array<{ name: string; path: string; size: number }>> => {
    const res = await githubRequest(
      `/contents/${dirPath}?ref=${encodeURIComponent(branch)}`
    );
    if (!res.ok) {
      throw new Error(`Impossible de lister ${dirPath} (HTTP ${res.status}).`);
    }
    const entries = (await res.json()) as Array<{
      name: string;
      path: string;
      type: string;
      size: number;
    }>;
    const out: Array<{ name: string; path: string; size: number }> = [];
    for (const e of entries) {
      if (e.type === "file" && e.name.endsWith(".json")) {
        const rel = e.path.startsWith(ALLOWED_CONTENT_PREFIX)
          ? e.path.slice(ALLOWED_CONTENT_PREFIX.length)
          : e.name;
        out.push({ name: rel, path: e.path, size: e.size });
      } else if (e.type === "dir") {
        out.push(...(await collect(e.path)));
      }
    }
    return out;
  };
  const files = await collect(ALLOWED_CONTENT_PREFIX.slice(0, -1));
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

export async function readContentJson(
  relativeFile: string
): Promise<Record<string, unknown>> {
  if (!isValidContentPath(relativeFile)) {
    throw new Error(`Chemin de contenu non autorisé : ${relativeFile}`);
  }
  if (isDev()) {
    const contentRoot = path.resolve(process.cwd(), "src", "content");
    const absPath = path.resolve(contentRoot, relativeFile);
    if (!absPath.startsWith(contentRoot + path.sep)) {
      throw new Error("Accès hors de src/content/ interdit.");
    }
    const raw = fs.readFileSync(absPath, "utf-8");
    return JSON.parse(raw) as Record<string, unknown>;
  }
  const { branch } = getGitHubConfig();
  const repoPath = `${ALLOWED_CONTENT_PREFIX}${relativeFile}`;
  const res = await githubRequest(
    `/contents/${repoPath}?ref=${encodeURIComponent(branch)}`
  );
  if (!res.ok) {
    throw new Error(`Impossible de lire ${repoPath} (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { content: string };
  const decoded = Buffer.from(data.content, "base64").toString("utf-8");
  return JSON.parse(decoded) as Record<string, unknown>;
}

export async function writeContentJson(
  relativeFile: string,
  data: Record<string, unknown>,
  commitMessage?: string
): Promise<void> {
  if (!isValidContentPath(relativeFile)) {
    throw new Error(`Chemin de contenu non autorisé : ${relativeFile}`);
  }
  if (hasForbiddenKeys(data)) {
    throw new Error("Clés JSON interdites détectées (protection prototype pollution).");
  }
  const formatted = JSON.stringify(data, null, 2) + "\n";

  if (isDev()) {
    const contentRoot = path.resolve(process.cwd(), "src", "content");
    const absPath = path.resolve(contentRoot, relativeFile);
    if (!absPath.startsWith(contentRoot + path.sep)) {
      throw new Error("Accès hors de src/content/ interdit.");
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, formatted, "utf-8");
    return;
  }

  const { branch } = getGitHubConfig();
  const repoPath = `${ALLOWED_CONTENT_PREFIX}${relativeFile}`;
  let existingSha: string | undefined;
  const getRes = await githubRequest(
    `/contents/${repoPath}?ref=${encodeURIComponent(branch)}`
  );
  if (getRes.ok) {
    const existing = (await getRes.json()) as { sha: string };
    existingSha = existing.sha;
  }

  const putRes = await githubRequest(`/contents/${repoPath}`, {
    method: "PUT",
    body: JSON.stringify({
      message: commitMessage || `lfdev-cms: mise à jour de ${relativeFile}`,
      content: Buffer.from(formatted, "utf-8").toString("base64"),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const text = await putRes.text();
    throw new Error(
      `Échec de la sauvegarde GitHub pour ${repoPath} (HTTP ${putRes.status}) : ${text}`
    );
  }
}

export async function saveMediaFile(
  filename: string,
  buffer: Buffer
): Promise<string> {
  if (buffer.length === 0) {
    throw new Error("Fichier image vide.");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Image trop volumineuse (maximum 5 Mo).");
  }

  // Vérification stricte des magic bytes (bloque SVG, HTML, exécutables déguisés)
  const detected = detectSafeImageType(buffer);
  if (!detected) {
    throw new Error(
      "Format d'image non autorisé ou invalide. Seuls JPG, PNG, WebP et AVIF sont acceptés (SVG bloqué)."
    );
  }

  const baseName = path
    .basename(filename, path.extname(filename))
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 50) || "image";

  const randomSuffix = crypto.randomBytes(4).toString("hex");
  const safeName = `${baseName}-${Date.now()}-${randomSuffix}${detected.ext}`;

  if (!isValidMediaFilename(safeName)) {
    throw new Error("Nom de fichier image invalide.");
  }

  if (isDev()) {
    const mediaRoot = path.resolve(process.cwd(), "public", "media");
    const absPath = path.resolve(mediaRoot, safeName);
    if (!absPath.startsWith(mediaRoot + path.sep)) {
      throw new Error("Accès hors de public/media/ interdit.");
    }
    fs.mkdirSync(mediaRoot, { recursive: true });
    fs.writeFileSync(absPath, buffer);
    return `/media/${safeName}`;
  }

  const { branch } = getGitHubConfig();
  const repoPath = `${ALLOWED_MEDIA_PREFIX}${safeName}`;
  let existingSha: string | undefined;
  const getRes = await githubRequest(
    `/contents/${repoPath}?ref=${encodeURIComponent(branch)}`
  );
  if (getRes.ok) {
    const existing = (await getRes.json()) as { sha: string };
    existingSha = existing.sha;
  }

  const putRes = await githubRequest(`/contents/${repoPath}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `lfdev-cms: upload média ${safeName}`,
      content: buffer.toString("base64"),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!putRes.ok) {
    const text = await putRes.text();
    throw new Error(
      `Échec de l'upload GitHub (HTTP ${putRes.status}) : ${text}`
    );
  }

  return `/media/${safeName}`;
}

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
    if (!Number.isInteger(idx) || idx < 0) {
      throw new Error(`Index invalide dans ${dotPath}`);
    }
    current[idx] = value;
  } else if (current && typeof current === "object") {
    (current as Record<string, unknown>)[last] = value;
  }
}
