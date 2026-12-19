import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/FastEditCMS/auth";
import {
  unauthorizedOriginResponse,
  verifySameOrigin,
} from "@/FastEditCMS/security";
import { readContentJson, writeContentJson } from "@/FastEditCMS/storage";

const DRAFTS_FILE = "mcp-drafts.json";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    const drafts = await readContentJson(DRAFTS_FILE);
    return NextResponse.json({ drafts });
  } catch {
    return NextResponse.json({ drafts: {} });
  }
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    await writeContentJson(
      DRAFTS_FILE,
      {},
      "lfdev-cms: réinitialisation des brouillons MCP"
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur de réinitialisation.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
