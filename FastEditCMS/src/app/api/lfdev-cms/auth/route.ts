import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  checkProdEnvSecurity,
  createSessionToken,
  getSessionCookieOptions,
  verifyPassword,
} from "@/FastEditCMS/auth";
import {
  checkAuthRateLimit,
  clearAuthFailures,
  delayMs,
  getClientIp,
  recordAuthFailure,
  unauthorizedOriginResponse,
  verifySameOrigin,
} from "@/FastEditCMS/security";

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
        { status: 503 }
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
        headers: { "Retry-After": String(rl.retryAfterSec ?? 900) },
      }
    );
  }

  try {
    const body = (await req.json()) as {
      password?: string;
      website?: string;
    };
    const password = String(body.password || "");
    const honeypot = String(body.website || "").trim();

    // Champ piège anti-robot (invisible pour les humains)
    if (honeypot) {
      await recordAuthFailure(ip);
      await delayMs(700);
      return NextResponse.json(
        { error: "Mot de passe incorrect." },
        { status: 401 }
      );
    }

    const pwCheck = verifyPassword(password);
    if (pwCheck.misconfigured) {
      return NextResponse.json(
        {
          error:
            "Mot de passe éditeur non configuré ou trop faible (min. 16 caractères).",
        },
        { status: 503 }
      );
    }

    if (!pwCheck.ok) {
      await recordAuthFailure(ip);
      await delayMs(700);
      return NextResponse.json(
        { error: "Mot de passe incorrect." },
        { status: 401 }
      );
    }

    await clearAuthFailures(ip);
    const token = createSessionToken();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return res;
  } catch {
    await delayMs(700);
    return NextResponse.json(
      { error: "Requête de connexion invalide." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  const res = NextResponse.json({ ok: true });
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
