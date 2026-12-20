import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { detectSafeImageType, hasForbiddenKeys } from "./security";

const GITHUB_API_BASE = "https://api.github.com";
const ALLOWED_CONTENT_PREFIX = "src/content/";
const ALLOWED_MEDIA_PREFIX = "public/media/";
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 Mo

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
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
      message: commitMessage || `fastai-cms: mise à jour de ${relativeFile}`,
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

export async function writeMultipleContentJson(
  entries: Array<{ file: string; data: Record<string, unknown> }>,
  commitMessage?: string
): Promise<void> {
  if (entries.length === 0) return;
  for (const entry of entries) {
    if (!isValidContentPath(entry.file)) {
      throw new Error(`Chemin de contenu non autorisé : ${entry.file}`);
    }
    if (hasForbiddenKeys(entry.data)) {
      throw new Error(
        "Clés JSON interdites détectées (protection prototype pollution)."
      );
    }
  }

  if (entries.length === 1) {
    await writeContentJson(entries[0].file, entries[0].data, commitMessage);
    return;
  }

  if (isDev()) {
    for (const entry of entries) {
      await writeContentJson(entry.file, entry.data, commitMessage);
    }
    return;
  }

  // Commit atomique unique via l'API Git Data (1 seul commit = 1 seul rebuild Vercel)
  const { branch } = getGitHubConfig();
  const refRes = await githubRequest(
    `/git/ref/heads/${encodeURIComponent(branch)}`
  );
  if (!refRes.ok) {
    throw new Error(`Impossible de lire la branche ${branch} (HTTP ${refRes.status}).`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const parentSha = refData.object.sha;

  const commitRes = await githubRequest(`/git/commits/${parentSha}`);
  if (!commitRes.ok) {
    throw new Error(`Impossible de lire le commit parent (HTTP ${commitRes.status}).`);
  }
  const commitData = (await commitRes.json()) as { tree: { sha: string } };

  const treeRes = await githubRequest("/git/trees", {
    method: "POST",
    body: JSON.stringify({
      base_tree: commitData.tree.sha,
      tree: entries.map((entry) => ({
        path: `${ALLOWED_CONTENT_PREFIX}${entry.file}`,
        mode: "100644",
        type: "blob",
        content: JSON.stringify(entry.data, null, 2) + "\n",
      })),
    }),
  });
  if (!treeRes.ok) {
    const text = await treeRes.text();
    throw new Error(`Échec de création de l'arbre Git (HTTP ${treeRes.status}) : ${text}`);
  }
  const newTree = (await treeRes.json()) as { sha: string };

  const newCommitRes = await githubRequest("/git/commits", {
    method: "POST",
    body: JSON.stringify({
      message:
        commitMessage ||
        `fastai-cms: mise à jour de ${entries.length} fichier(s)`,
      tree: newTree.sha,
      parents: [parentSha],
    }),
  });
  if (!newCommitRes.ok) {
    const text = await newCommitRes.text();
    throw new Error(`Échec de création du commit Git (HTTP ${newCommitRes.status}) : ${text}`);
  }
  const newCommit = (await newCommitRes.json()) as { sha: string };

  const updateRefRes = await githubRequest(
    `/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    }
  );
  if (!updateRefRes.ok) {
    const text = await updateRefRes.text();
    throw new Error(`Échec de mise à jour de la branche ${branch} (HTTP ${updateRefRes.status}) : ${text}`);
  }
}

export async function listMediaFiles(): Promise<
  Array<{ name: string; url: string }>
> {
  if (isDev()) {
    const mediaDir = path.join(process.cwd(), "public", "media");
    if (!fs.existsSync(mediaDir)) return [];
    return fs
      .readdirSync(mediaDir, { withFileTypes: true })
      .filter((e) => {
        if (!e.isFile()) return false;
        return ALLOWED_IMAGE_EXTENSIONS.has(path.extname(e.name).toLowerCase());
      })
      .map((e) => ({ name: e.name, url: `/media/${e.name}` }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const { branch } = getGitHubConfig();
  const res = await githubRequest(
    `/contents/${ALLOWED_MEDIA_PREFIX.slice(0, -1)}?ref=${encodeURIComponent(branch)}`
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Impossible de lister les médias (HTTP ${res.status}).`);
  }
  const entries = (await res.json()) as Array<{ name: string; type: string }>;
  return entries
    .filter((e) => {
      if (e.type !== "file") return false;
      return ALLOWED_IMAGE_EXTENSIONS.has(path.extname(e.name).toLowerCase());
    })
    .map((e) => ({ name: e.name, url: `/media/${e.name}` }))
    .sort((a, b) => a.name.localeCompare(b.name));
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
      message: `fastai-cms: upload média ${safeName}`,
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
    if (!Number.isInteger(idx) || idx < 0 || idx > current.length) {
      throw new Error(`Index invalide dans ${dotPath}`);
    }
    current[idx] = value;
  } else if (current && typeof current === "object") {
    (current as Record<string, unknown>)[last] = value;
  }
}
