import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { timingSafeEqualStr } from "./security";

export const SESSION_COOKIE_NAME = "powerai_cms_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 4; // 4 heures (expiration courte)
const MIN_PASSWORD_LENGTH = 16;
const MIN_SECRET_LENGTH = 32;

const WEAK_DEFAULTS = new Set([
  "admin",
  "password",
  "123456",
  "changeme",
  "powerai-cms-dev-secret-change-in-production",
  "powerai-mcp-oauth-dev-secret",
  "change-me-strong-password-16chars-min",
  "change-me-random-secret-at-least-32-characters-long",
  "change-me-mcp-api-key-24-chars-min",
]);

function getSecret(): string {
  const secret = process.env.EDITOR_SECRET?.trim() || "";
  if (secret.length >= MIN_SECRET_LENGTH && !WEAK_DEFAULTS.has(secret)) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `Variable EDITOR_SECRET absente, trop courte (min ${MIN_SECRET_LENGTH} caractères) ou par défaut.`
    );
  }
  return "powerai-cms-local-dev-only-secret-do-not-use-in-prod-0001";
}

export function getSigningSecret(): string {
  return getSecret();
}

export function checkProdEnvSecurity(): {
  ok: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  const password = process.env.EDITOR_PASSWORD?.trim() || "";
  const secret = process.env.EDITOR_SECRET?.trim() || "";
  const mcpKey = process.env.MCP_API_KEY?.trim() || "";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  const supabaseService = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const turnstileSite = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";
  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim() || "";

  if (
    !password ||
    password.length < MIN_PASSWORD_LENGTH ||
    WEAK_DEFAULTS.has(password.toLowerCase())
  ) {
    issues.push(
      `EDITOR_PASSWORD manquant ou trop faible (minimum ${MIN_PASSWORD_LENGTH} caractères).`
    );
  }
  if (!secret || secret.length < MIN_SECRET_LENGTH || WEAK_DEFAULTS.has(secret)) {
    issues.push(
      `EDITOR_SECRET manquant ou trop court (minimum ${MIN_SECRET_LENGTH} caractères).`
    );
  }
  if (!mcpKey || mcpKey.length < 24 || WEAK_DEFAULTS.has(mcpKey)) {
    issues.push(
      "MCP_API_KEY manquante ou trop courte (minimum 24 caractères)."
    );
  }
  if (!supabaseUrl || !supabaseAnon || !supabaseService) {
    issues.push(
      "Configuration Supabase incomplète (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY)."
    );
  }
  // Turnstile est optionnel : s'il n'est pas configuré, le Proof-of-Work SHA-256 local prend le relais.
  if ((turnstileSite && !turnstileSecret) || (!turnstileSite && turnstileSecret)) {
    issues.push(
      "Configuration Cloudflare Turnstile incomplète (renseignez les deux clés NEXT_PUBLIC_TURNSTILE_SITE_KEY et TURNSTILE_SECRET_KEY, ou laissez les deux vides)."
    );
  }

  return { ok: issues.length === 0, issues };
}

function sign(payload: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
}

export function verifyPassword(input: string): {
  ok: boolean;
  misconfigured?: boolean;
} {
  const expected = process.env.EDITOR_PASSWORD?.trim() || "";

  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      return { ok: false, misconfigured: true };
    }
    return { ok: timingSafeEqualStr(input, "admin-local-dev-only") };
  }

  if (
    process.env.NODE_ENV === "production" &&
    (expected.length < MIN_PASSWORD_LENGTH ||
      WEAK_DEFAULTS.has(expected.toLowerCase()))
  ) {
    return { ok: false, misconfigured: true };
  }

  return { ok: timingSafeEqualStr(input, expected) };
}

export function createSessionToken(): string {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  const nonce = crypto.randomBytes(12).toString("base64url");
  const payload = `v2.${expiresAt}.${nonce}`;
  const signature = sign(payload);
  return `${payload}.${signature}`;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 4) return false;
  const [version, expiresAtStr, nonce, signature] = parts;
  if (version !== "v2" || !nonce || !signature) return false;
  const expiresAt = Number(expiresAtStr);
  const now = Math.floor(Date.now() / 1000);
  if (
    !Number.isFinite(expiresAt) ||
    expiresAt < now ||
    expiresAt > now + SESSION_MAX_AGE_SECONDS + 60
  ) {
    return false;
  }
  try {
    const expectedSig = sign(`${version}.${expiresAtStr}.${nonce}`);
    return timingSafeEqualStr(signature, expectedSig);
  } catch {
    return false;
  }
}

export async function isEditModeServer(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return false;
  }
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}
