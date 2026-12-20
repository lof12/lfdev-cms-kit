import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  checkProdEnvSecurity,
  createSessionToken,
  getSessionCookieOptions,
  verifyPassword,
} from "@/powerai-cms/auth";
import {
  SECURITY_HEADERS,
  checkAuthRateLimit,
  clearAuthFailures,
  delayMs,
  getClientIp,
  recordAuthFailure,
  unauthorizedOriginResponse,
  verifySameOrigin,
  verifyTurnstileToken,
} from "@/powerai-cms/security";

const loginSchema = z.object({
  password: z.string().min(1).max(256),
  website: z.string().max(256).optional().default(""),
  turnstileToken: z.string().max(4096).optional().default(""),
});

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

    const { password, website, turnstileToken } = parsed.data;

    // Champ piège anti-robot (honeypot invisible pour les humains)
    if (website.trim()) {
      await recordAuthFailure(ip);
      await delayMs(700);
      return NextResponse.json(
        { error: "Mot de passe incorrect." },
        { status: 401, headers: SECURITY_HEADERS }
      );
    }

    // Vérification Cloudflare Turnstile (obligatoire en production)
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
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return res;
}
