import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { delayMs, timingSafeEqualStr } from "@/FastEditCMS/security";

function getSigningSecret(): string {
  const secret = process.env.EDITOR_SECRET?.trim() || "";
  if (secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("EDITOR_SECRET absente ou trop courte.");
  }
  return "lfdev-mcp-oauth-local-dev-only-secret-0001";
}

interface AuthCodePayload {
  cid?: string;
  ru?: string;
  cc?: string;
  ccm?: string;
  exp?: number;
}

function parseAndVerifyAuthCode(code: string): AuthCodePayload | null {
  const parts = code.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as AuthCodePayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function verifyPkce(
  codeChallenge: string,
  method: string,
  codeVerifier: string
): boolean {
  if (!codeVerifier) return false;
  if (method === "S256") {
    const computed = crypto
      .createHash("sha256")
      .update(codeVerifier, "ascii")
      .digest("base64url");
    return timingSafeEqualStr(computed, codeChallenge);
  }
  if (method === "plain") {
    return timingSafeEqualStr(codeVerifier, codeChallenge);
  }
  return false;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type") || "";
  let code = "";
  let clientId = "";
  let clientSecret = "";
  let codeVerifier = "";
  let redirectUri = "";

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData();
    code = String(form.get("code") || "");
    clientId = String(form.get("client_id") || "");
    clientSecret = String(form.get("client_secret") || "");
    codeVerifier = String(form.get("code_verifier") || "");
    redirectUri = String(form.get("redirect_uri") || "");
  } else {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    code = String(body.code || "");
    clientId = String(body.client_id || "");
    clientSecret = String(body.client_secret || "");
    codeVerifier = String(body.code_verifier || "");
    redirectUri = String(body.redirect_uri || "");
  }

  const basicAuth = req.headers.get("authorization") || "";
  if (basicAuth.startsWith("Basic ")) {
    const decoded = Buffer.from(basicAuth.slice(6), "base64").toString("utf-8");
    const sepIdx = decoded.indexOf(":");
    if (sepIdx !== -1) {
      if (!clientId) clientId = decoded.slice(0, sepIdx);
      if (!clientSecret) clientSecret = decoded.slice(sepIdx + 1);
    }
  }

  const expectedClientId =
    process.env.MCP_OAUTH_CLIENT_ID || "lfdev-cms-mcp";
  const expectedClientSecret =
    process.env.MCP_OAUTH_CLIENT_SECRET || process.env.MCP_API_KEY || "";

  if (!expectedClientSecret) {
    return NextResponse.json(
      { error: "server_error", error_description: "MCP_API_KEY manquante." },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const authCode = parseAndVerifyAuthCode(code);
  if (!authCode) {
    await delayMs(500);
    return NextResponse.json(
      { error: "invalid_grant", error_description: "Code invalide ou expiré." },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  // Vérification redirect_uri stricte si présent dans le code signé
  if (authCode.ru && authCode.ru !== redirectUri) {
    await delayMs(500);
    return NextResponse.json(
      { error: "invalid_grant", error_description: "redirect_uri invalide." },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  // Vérification client_id liée au code signé
  if (authCode.cid && authCode.cid !== clientId) {
    await delayMs(500);
    return NextResponse.json(
      { error: "invalid_client", error_description: "ID client invalide." },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  // Vérification PKCE si code_challenge a été fourni à /authorize
  const hasValidPkce = Boolean(
    authCode.cc &&
      verifyPkce(authCode.cc, authCode.ccm || "plain", codeVerifier)
  );
  if (authCode.cc && !hasValidPkce) {
    await delayMs(500);
    return NextResponse.json(
      { error: "invalid_grant", error_description: "code_verifier PKCE invalide." },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  // Vérification client_id contre l'ID attendu
  if (clientId && clientId !== expectedClientId) {
    await delayMs(500);
    return NextResponse.json(
      {
        error: "invalid_client",
        error_description: "ID client invalide.",
      },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  // Si un client_secret est fourni, il doit obligatoirement être valide (même avec PKCE)
  const hasValidSecret = Boolean(
    clientSecret && timingSafeEqualStr(clientSecret, expectedClientSecret)
  );
  if (clientSecret && !hasValidSecret) {
    await delayMs(500);
    return NextResponse.json(
      {
        error: "invalid_client",
        error_description: "Secret client invalide.",
      },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  // Un client DOIT prouver son identité soit par client_secret valide, soit par PKCE valide
  if (!hasValidSecret && !hasValidPkce) {
    await delayMs(500);
    return NextResponse.json(
      {
        error: "invalid_client",
        error_description:
          "Authentification client invalide (client_secret ou PKCE requis).",
      },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const accessToken = process.env.MCP_API_KEY;
  if (!accessToken) {
    return NextResponse.json(
      { error: "server_error", error_description: "MCP_API_KEY manquante." },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  return NextResponse.json(
    {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 14400, // 4 heures
      scope: "mcp:read mcp:write",
    },
    { headers: CORS_HEADERS }
  );
}
