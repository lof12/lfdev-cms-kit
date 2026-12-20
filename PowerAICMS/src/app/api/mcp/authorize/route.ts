import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyPassword } from "@/powerai-cms/auth";
import {
  SECURITY_HEADERS,
  checkAuthRateLimit,
  clearAuthFailures,
  delayMs,
  escapeHtml,
  getClientIp,
  recordAuthFailure,
  unauthorizedOriginResponse,
  verifySameOrigin,
} from "@/powerai-cms/security";

function getSigningSecret(): string {
  const secret = process.env.EDITOR_SECRET?.trim() || "";
  if (secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("EDITOR_SECRET absente ou trop courte.");
  }
  return "powerai-mcp-oauth-local-dev-only-secret-0001";
}

function isAllowedRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return true;
    if (
      process.env.NODE_ENV !== "production" &&
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function createAuthCode(
  clientId: string,
  redirectUri: string,
  codeChallenge: string,
  codeChallengeMethod: string
): string {
  const exp = Math.floor(Date.now() / 1000) + 300;
  const nonce = crypto.randomBytes(8).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      cid: clientId,
      ru: redirectUri,
      cc: codeChallenge,
      ccm: codeChallengeMethod || "plain",
      exp,
      n: nonce,
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const clientId = escapeHtml(searchParams.get("client_id") || "");
  const redirectUriRaw = searchParams.get("redirect_uri") || "";
  const state = escapeHtml(searchParams.get("state") || "");
  const codeChallenge = escapeHtml(searchParams.get("code_challenge") || "");
  const codeChallengeMethod = escapeHtml(
    searchParams.get("code_challenge_method") || "plain"
  );

  if (redirectUriRaw && !isAllowedRedirectUri(redirectUriRaw)) {
    return NextResponse.json(
      { error: "redirect_uri non autorisée." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }
  const redirectUri = escapeHtml(redirectUriRaw);
  const siteName = escapeHtml(process.env.SITE_NAME?.trim() || "PowerAICMS");

  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Connexion MCP — ${siteName}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f4f6f9; color: #071230; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px; max-width: 400px; width: 100%; box-shadow: 0 4px 12px rgba(7,18,48,0.06); }
    h1 { font-size: 20px; color: #062462; margin: 0 0 8px; }
    p { font-size: 13px; color: #475569; margin: 0 0 20px; line-height: 1.5; }
    label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
    input[type="password"] { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; margin-bottom: 16px; }
    button { width: 100%; padding: 11px; background: #062462; color: #fff; border: none; border-radius: 10px; font-size: 14px; font-weight: 700; cursor: pointer; }
    button:hover { background: #071230; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Autoriser ${siteName} - MCP</h1>
    <p>Saisissez votre mot de passe éditeur PowerAICMS pour autoriser votre assistant IA à accéder au site.</p>
    <form method="POST" action="/api/mcp/authorize">
      <input type="hidden" name="client_id" value="${clientId}" />
      <input type="hidden" name="redirect_uri" value="${redirectUri}" />
      <input type="hidden" name="state" value="${state}" />
      <input type="hidden" name="code_challenge" value="${codeChallenge}" />
      <input type="hidden" name="code_challenge_method" value="${codeChallengeMethod}" />
      <label for="password">Mot de passe éditeur</label>
      <input id="password" name="password" type="password" required autofocus placeholder="Mot de passe" />
      <button type="submit">Autoriser la connexion</button>
    </form>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  const ip = getClientIp(req);
  const rl = await checkAuthRateLimit(ip);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Trop de tentatives. Réessayez plus tard." },
      { status: 429, headers: SECURITY_HEADERS }
    );
  }

  const form = await req.formData();
  const password = String(form.get("password") || "");
  const clientId = String(form.get("client_id") || "");
  const redirectUri = String(form.get("redirect_uri") || "");
  const state = String(form.get("state") || "");
  const codeChallenge = String(form.get("code_challenge") || "");
  const codeChallengeMethod = String(
    form.get("code_challenge_method") || "plain"
  );

  if (!redirectUri || !isAllowedRedirectUri(redirectUri)) {
    return NextResponse.json(
      { error: "redirect_uri invalide ou non autorisée." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  const pwCheck = verifyPassword(password);
  if (!pwCheck.ok) {
    await recordAuthFailure(ip);
    await delayMs(700);
    return NextResponse.json(
      { error: "Mot de passe éditeur incorrect." },
      { status: 401, headers: SECURITY_HEADERS }
    );
  }

  await clearAuthFailures(ip);
  const code = createAuthCode(
    clientId,
    redirectUri,
    codeChallenge,
    codeChallengeMethod
  );
  const url = new URL(redirectUri);
  url.searchParams.set("code", code);
  if (state) url.searchParams.set("state", state);

  return NextResponse.redirect(url.toString(), 302);
}
