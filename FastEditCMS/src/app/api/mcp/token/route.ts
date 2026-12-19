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

function verifyAuthCode(code: string): boolean {
  const parts = code.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  if (!timingSafeEqualStr(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf-8")
    ) as { exp?: number };
    return Boolean(parsed.exp && parsed.exp >= Math.floor(Date.now() / 1000));
  } catch {
    return false;
  }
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

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData();
    code = String(form.get("code") || "");
    clientId = String(form.get("client_id") || "");
    clientSecret = String(form.get("client_secret") || "");
  } else {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    code = String(body.code || "");
    clientId = String(body.client_id || "");
    clientSecret = String(body.client_secret || "");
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
      { status: 500 }
    );
  }

  if (!verifyAuthCode(code)) {
    await delayMs(500);
    return NextResponse.json(
      { error: "invalid_grant", error_description: "Code invalide ou expiré." },
      { status: 400 }
    );
  }

  if (
    expectedClientSecret &&
    clientSecret &&
    !timingSafeEqualStr(clientSecret, expectedClientSecret)
  ) {
    await delayMs(500);
    return NextResponse.json(
      {
        error: "invalid_client",
        error_description: "Identifiants client invalides.",
      },
      { status: 401 }
    );
  }

  if (clientId && clientId !== expectedClientId && clientSecret) {
    await delayMs(500);
    return NextResponse.json(
      {
        error: "invalid_client",
        error_description: "ID client invalide.",
      },
      { status: 401 }
    );
  }

  const accessToken = process.env.MCP_API_KEY;
  if (!accessToken) {
    return NextResponse.json(
      { error: "server_error", error_description: "MCP_API_KEY manquante." },
      { status: 500 }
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
