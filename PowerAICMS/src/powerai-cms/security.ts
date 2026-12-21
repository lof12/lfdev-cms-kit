import crypto from "node:crypto";
import dns from "node:dns/promises";
import type { NextRequest } from "next/server";

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

// Comparaison constante résistante aux attaques temporelles (via hash SHA-256)
export function timingSafeEqualStr(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// Délai artificiel pour ralentir le brute-force
export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Protection CSRF : vérifie que Origin correspond à Host sur les mutations navigateur
export function verifySameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!origin) {
    // En production, exige un en-tête Origin sur les mutations depuis un navigateur
    return process.env.NODE_ENV !== "production";
  }
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

// Vérification Cloudflare Turnstile (optionnelle : active uniquement si TURNSTILE_SECRET_KEY est définie)
// Sinon, PowerAICMS utilise la protection anti-bot Proof-of-Work SHA-256 locale intégrée.
export async function verifyTurnstileToken(
  token: string,
  ip?: string
): Promise<{ ok: boolean; skipped?: boolean; misconfigured?: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim() || "";
  if (!secret) {
    return { ok: true, skipped: true };
  }

  const trimmedToken = token.trim();
  if (!trimmedToken) {
    return {
      ok: false,
      error: "Veuillez valider la vérification anti-robot (Turnstile).",
    };
  }

  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", trimmedToken);
    if (ip && ip !== "unknown") {
      form.set("remoteip", ip);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: "Échec de la vérification anti-robot. Réessayez.",
      };
    }

    const data = (await res.json()) as { success?: boolean };
    if (!data.success) {
      return {
        ok: false,
        error: "Vérification anti-robot refusée ou expirée. Réessayez.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Impossible de joindre le service anti-robot (Turnstile).",
    };
  }
}

// Proof-of-Work SHA-256 local (style ALTCHA — 0 compte tiers, 0 dépendance, 0 tracking)
const POW_TTL_SECONDS = 5 * 60; // 5 minutes
const POW_DEFAULT_DIFFICULTY = 4; // 4 zéros hex (~65k hash max, ~50-200 ms navigateur)

export interface PowChallenge {
  salt: string;
  expiresAt: number;
  difficulty: number;
  signature: string;
}

export interface PowSolution extends PowChallenge {
  nonce: string;
}

function signPowPayload(
  salt: string,
  expiresAt: number,
  difficulty: number,
  secret: string
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`pow:${salt}.${expiresAt}.${difficulty}`)
    .digest("base64url");
}

export function createPowChallenge(
  secret: string,
  difficulty = POW_DEFAULT_DIFFICULTY
): PowChallenge {
  const safeDifficulty = Math.min(Math.max(Math.trunc(difficulty), 3), 6);
  const salt = crypto.randomBytes(16).toString("hex");
  const expiresAt = Math.floor(Date.now() / 1000) + POW_TTL_SECONDS;
  const signature = signPowPayload(salt, expiresAt, safeDifficulty, secret);
  return { salt, expiresAt, difficulty: safeDifficulty, signature };
}

export function verifyPowSolution(
  solution: Partial<PowSolution> | null | undefined,
  secret: string
): { ok: boolean; error?: string } {
  if (!solution) {
    return { ok: false, error: "Vérification anti-bot manquante." };
  }
  const { salt, expiresAt, difficulty, signature, nonce } = solution;
  if (
    typeof salt !== "string" ||
    !/^[0-9a-f]{32}$/.test(salt) ||
    typeof expiresAt !== "number" ||
    !Number.isFinite(expiresAt) ||
    typeof difficulty !== "number" ||
    !Number.isInteger(difficulty) ||
    difficulty < 3 ||
    difficulty > 6 ||
    typeof signature !== "string" ||
    !signature ||
    typeof nonce !== "string" ||
    !/^\d{1,12}$/.test(nonce)
  ) {
    return { ok: false, error: "Vérification anti-bot invalide." };
  }

  const now = Math.floor(Date.now() / 1000);
  if (expiresAt < now || expiresAt > now + POW_TTL_SECONDS + 60) {
    return { ok: false, error: "Vérification anti-bot expirée. Réessayez." };
  }

  const expectedSig = signPowPayload(salt, expiresAt, difficulty, secret);
  if (!timingSafeEqualStr(signature, expectedSig)) {
    return { ok: false, error: "Signature anti-bot invalide." };
  }

  const hash = crypto
    .createHash("sha256")
    .update(`${salt}:${nonce}`)
    .digest("hex");
  if (!hash.startsWith("0".repeat(difficulty))) {
    return { ok: false, error: "Preuve anti-bot incorrecte. Réessayez." };
  }

  return { ok: true };
}

// Rate limiter hybride :
// 1. Upstash Redis (si UPSTASH_REDIS_REST_URL/TOKEN définis)
// 2. Supabase Postgres `cms_login_attempts` (persistant serverless, zéro compte supplémentaire)
// 3. Fallback en mémoire locale (réinitialisé au cold start Vercel)
interface RateEntry {
  count: number;
  resetAt: number;
}
const memoryStore = new Map<string, RateEntry>();

const RATE_LIMIT_WINDOW_SEC = 15 * 60; // 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 5;

function hashIpKey(ip: string): string {
  return crypto.createHash("sha256").update(`powerai_rl:${ip}`).digest("hex");
}

function getSupabaseRestConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export async function checkAuthRateLimit(ip: string): Promise<{
  allowed: boolean;
  retryAfterSec?: number;
}> {
  const key = `powerai_rl_${ip}`;
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      const res = await fetch(`${upstashUrl}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${upstashToken}` },
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { result: string | null };
        const count = Number(data.result || "0");
        if (count >= RATE_LIMIT_MAX_ATTEMPTS) {
          return { allowed: false, retryAfterSec: RATE_LIMIT_WINDOW_SEC };
        }
        return { allowed: true };
      }
    } catch {
      // Repli silencieux sur Supabase / mémoire locale
    }
  }

  const sb = getSupabaseRestConfig();
  if (sb) {
    try {
      const ipHash = hashIpKey(ip);
      const res = await fetch(
        `${sb.url}/rest/v1/cms_login_attempts?ip_hash=eq.${encodeURIComponent(ipHash)}&select=attempts,reset_at`,
        {
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          attempts: number;
          reset_at: string;
        }>;
        const row = rows[0];
        if (!row) return { allowed: true };
        const resetAtMs = Date.parse(row.reset_at);
        const now = Date.now();
        if (!Number.isFinite(resetAtMs) || resetAtMs <= now) {
          return { allowed: true };
        }
        if (row.attempts >= RATE_LIMIT_MAX_ATTEMPTS) {
          return {
            allowed: false,
            retryAfterSec: Math.ceil((resetAtMs - now) / 1000),
          };
        }
        return { allowed: true };
      }
    } catch {
      // Repli silencieux sur la mémoire locale (table absente ou timeout)
    }
  }

  const now = Date.now();
  const entry = memoryStore.get(key);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }
  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  return { allowed: true };
}

export async function recordAuthFailure(ip: string): Promise<void> {
  const key = `powerai_rl_${ip}`;
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      await fetch(`${upstashUrl}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, RATE_LIMIT_WINDOW_SEC],
        ]),
        cache: "no-store",
      });
      return;
    } catch {
      // Repli Supabase / mémoire
    }
  }

  const sb = getSupabaseRestConfig();
  if (sb) {
    try {
      const ipHash = hashIpKey(ip);
      const getRes = await fetch(
        `${sb.url}/rest/v1/cms_login_attempts?ip_hash=eq.${encodeURIComponent(ipHash)}&select=attempts,reset_at`,
        {
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        }
      );
      if (getRes.ok) {
        const rows = (await getRes.json()) as Array<{
          attempts: number;
          reset_at: string;
        }>;
        const now = Date.now();
        const existing = rows[0];
        const existingReset = existing ? Date.parse(existing.reset_at) : 0;
        const active =
          existing && Number.isFinite(existingReset) && existingReset > now;
        const payload = {
          ip_hash: ipHash,
          attempts: active ? existing.attempts + 1 : 1,
          reset_at: active
            ? existing.reset_at
            : new Date(now + RATE_LIMIT_WINDOW_SEC * 1000).toISOString(),
          updated_at: new Date(now).toISOString(),
        };
        const upsertRes = await fetch(
          `${sb.url}/rest/v1/cms_login_attempts?on_conflict=ip_hash`,
          {
            method: "POST",
            headers: {
              apikey: sb.key,
              Authorization: `Bearer ${sb.key}`,
              "Content-Type": "application/json",
              Prefer: "resolution=merge-duplicates",
            },
            body: JSON.stringify(payload),
            cache: "no-store",
            signal: AbortSignal.timeout(4000),
          }
        );
        if (upsertRes.ok) return;
      }
    } catch {
      // Repli mémoire
    }
  }

  const now = Date.now();
  const entry = memoryStore.get(key);
  if (!entry || entry.resetAt <= now) {
    memoryStore.set(key, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_SEC * 1000,
    });
  } else {
    entry.count += 1;
  }
}

export async function clearAuthFailures(ip: string): Promise<void> {
  const key = `powerai_rl_${ip}`;
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (upstashUrl && upstashToken) {
    try {
      await fetch(`${upstashUrl}/del/${encodeURIComponent(key)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${upstashToken}` },
        cache: "no-store",
      });
    } catch {
      // Ignore
    }
  }

  const sb = getSupabaseRestConfig();
  if (sb) {
    try {
      const ipHash = hashIpKey(ip);
      await fetch(
        `${sb.url}/rest/v1/cms_login_attempts?ip_hash=eq.${encodeURIComponent(ipHash)}`,
        {
          method: "DELETE",
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
          },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        }
      );
    } catch {
      // Ignore
    }
  }
  memoryStore.delete(key);
}

// Détection récursive des clés dangereuses (prototype pollution)
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export function hasForbiddenKeys(value: unknown, depth = 0): boolean {
  if (depth > 20 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (hasForbiddenKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, "");
  // IPv4-mapped IPv6 en notation décimale (::ffff:127.0.0.1) ou hexadécimale (::ffff:7f00:1)
  let target = clean;
  const v4MappedDec = clean.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  const v4MappedHex = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (v4MappedDec) {
    target = v4MappedDec[1];
  } else if (v4MappedHex) {
    const hi = parseInt(v4MappedHex[1], 16);
    const lo = parseInt(v4MappedHex[2], 16);
    target = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }

  // Bloque IPv4 privées / loopback / link-local / metadata cloud (169.254.x.x)
  const ipv4Match = target.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }

  // Bloque IPv6 loopback / unspecified / unique local / link-local
  if (target === "::" || target === "::1") return true;
  if (target.startsWith("fc") || target.startsWith("fd")) return true;
  if (
    target.startsWith("fe8") ||
    target.startsWith("fe9") ||
    target.startsWith("fea") ||
    target.startsWith("feb")
  ) {
    return true;
  }

  return false;
}

// Validation SSRF synchrone (format URL + IP littérales IPv4/IPv6)
export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "0.0.0.0"
  ) {
    return false;
  }

  if (isPrivateOrReservedIp(hostname)) {
    return false;
  }

  return true;
}

// Validation SSRF avec résolution DNS (protège contre DNS rebinding)
export async function isSafePublicHttpsUrlWithDns(
  rawUrl: string
): Promise<boolean> {
  if (!isSafePublicHttpsUrl(rawUrl)) return false;
  try {
    const { hostname } = new URL(rawUrl);
    const cleanHost = hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const records = await dns.lookup(cleanHost, { all: true });
    if (records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

// Validation des magic bytes des formats image autorisés (bloque SVG / exécutables déguisés)
export function detectSafeImageType(buffer: Buffer): {
  ext: string;
  mime: string;
} | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: ".jpg", mime: "image/jpeg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: ".png", mime: "image/png" };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: ".webp", mime: "image/webp" };
  }
  // AVIF: ....ftypavif / ftypavis
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis" || brand === "mif1") {
      return { ext: ".avif", mime: "image/avif" };
    }
  }

  return null;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function unauthorizedOriginResponse() {
  return Response.json(
    { error: "Requête refusée (origine non autorisée)." },
    { status: 403, headers: SECURITY_HEADERS }
  );
}
