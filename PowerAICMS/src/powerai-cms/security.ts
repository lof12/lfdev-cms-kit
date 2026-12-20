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

// Vérification Cloudflare Turnstile (obligatoire en production sur /edit)
export async function verifyTurnstileToken(
  token: string,
  ip?: string
): Promise<{ ok: boolean; misconfigured?: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim() || "";
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        misconfigured: true,
        error: "Protection anti-bot Turnstile non configurée côté serveur.",
      };
    }
    // En développement local sans clé Turnstile, laisse passer pour faciliter les tests
    return { ok: true };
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

// Rate limiter hybride : Upstash Redis optionnel (si UPSTASH_REDIS_REST_URL/TOKEN définis),
// sinon fallback en mémoire (note : réinitialisé à chaque cold start en serverless Vercel).
interface RateEntry {
  count: number;
  resetAt: number;
}
const memoryStore = new Map<string, RateEntry>();

const RATE_LIMIT_WINDOW_SEC = 15 * 60; // 15 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 5;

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
      // Repli silencieux sur la mémoire locale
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
