import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  checkProdEnvSecurity,
  createSessionToken,
  getSessionCookieOptions,
  getSigningSecret,
  verifyPassword,
} from "@/powerai-cms/auth";
import {
  SECURITY_HEADERS,
  checkAuthRateLimit,
  clearAuthFailures,
  createPowChallenge,
  delayMs,
  getClientIp,
  recordAuthFailure,
  unauthorizedOriginResponse,
  verifyPowSolution,
  verifySameOrigin,
  verifyTurnstileToken,
} from "@/powerai-cms/security";

const powSchema = z.object({
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  expiresAt: z.number().finite(),
  difficulty: z.number().int().min(3).max(6),
  signature: z.string().min(1).max(256),
  nonce: z.string().regex(/^\d{1,12}$/),
});

const loginSchema = z.object({
  password: z.string().min(1).max(256),
  website: z.string().max(256).optional().default(""),
  turnstileToken: z.string().max(4096).optional().default(""),
  pow: powSchema.optional(),
});

// Délivre un challenge Proof-of-Work SHA-256 local (utilisé si Turnstile n'est pas configuré)
export async function GET() {
  try {
    const challenge = createPowChallenge(getSigningSecret());
    return NextResponse.json(challenge, {
      headers: {
        ...SECURITY_HEADERS,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Configuration de sécurité incomplète côté serveur." },
      { status: 503, headers: SECURITY_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  if (process.env.NODE_ENV === "production") {
    const envCheck = checkProdEnvSecurity();
    if (!envCheck.ok) {
      return NextResponse.json(
        {
          error:
            "Configuration de sécurité incomplète côté serveur. Contactez l'administrateur.",
        },
        { status: 503, headers: SECURITY_HEADERS }
      );
    }
  }

  const ip = getClientIp(req);
  const rl = await checkAuthRateLimit(ip);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Trop de tentatives. Réessayez dans ${Math.ceil((rl.retryAfterSec ?? 900) / 60)} minute(s).`,
      },
      {
        status: 429,
        headers: {
          ...SECURITY_HEADERS,
          "Retry-After": String(rl.retryAfterSec ?? 900),
        },
      }
    );
  }

  try {
    const rawBody: unknown = await req.json();
    const parsed = loginSchema.safeParse(rawBody);
    if (!parsed.success) {
      await delayMs(700);
      return NextResponse.json(
        { error: "Requête de connexion invalide." },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }

    const { password, website, turnstileToken, pow } = parsed.data;

    // Champ piège anti-robot (honeypot invisible pour les humains)
    if (website.trim()) {
      await recordAuthFailure(ip);
      await delayMs(700);
      return NextResponse.json(
        { error: "Mot de passe incorrect." },
        { status: 401, headers: SECURITY_HEADERS }
      );
    }

    // Protection anti-bot :
    // - Si Cloudflare Turnstile est configuré -> vérifie Turnstile.
    // - Sinon -> vérifie le Proof-of-Work SHA-256 local (zéro compte tiers).
    const turnstileCheck = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstileCheck.ok) {
      await recordAuthFailure(ip);
      await delayMs(700);
      return NextResponse.json(
        {
          error:
            turnstileCheck.error || "Vérification anti-robot échouée.",
        },
        {
          status: turnstileCheck.misconfigured ? 503 : 400,
          headers: SECURITY_HEADERS,
        }
      );
    }

    if (turnstileCheck.skipped) {
      const powCheck = verifyPowSolution(pow, getSigningSecret());
      if (!powCheck.ok) {
        await recordAuthFailure(ip);
        await delayMs(700);
        return NextResponse.json(
          { error: powCheck.error || "Vérification anti-bot échouée." },
          { status: 400, headers: SECURITY_HEADERS }
        );
      }
    }

    const pwCheck = verifyPassword(password);
    if (pwCheck.misconfigured) {
      return NextResponse.json(
        {
          error:
            "Mot de passe éditeur non configuré ou trop faible (min. 16 caractères).",
        },
        { status: 503, headers: SECURITY_HEADERS }
      );
    }

    if (!pwCheck.ok) {
      await recordAuthFailure(ip);
      await delayMs(700);
      return NextResponse.json(
        { error: "Mot de passe incorrect." },
        { status: 401, headers: SECURITY_HEADERS }
      );
    }

    await clearAuthFailures(ip);
    const token = createSessionToken();
    const res = NextResponse.json({ ok: true }, { headers: SECURITY_HEADERS });
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return res;
  } catch {
    await delayMs(700);
    return NextResponse.json(
      { error: "Requête de connexion invalide." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  const res = NextResponse.json({ ok: true }, { headers: SECURITY_HEADERS });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return res;
}
