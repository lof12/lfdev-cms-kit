import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/powerai-cms/auth";
import { SECURITY_HEADERS } from "@/powerai-cms/security";
import { listMediaFiles } from "@/powerai-cms/storage";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json(
      { error: "Non autorisé." },
      { status: 401, headers: SECURITY_HEADERS }
    );
  }

  try {
    const files = await listMediaFiles();
    return NextResponse.json({ files }, { headers: SECURITY_HEADERS });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Impossible de lister les médias.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: SECURITY_HEADERS }
    );
  }
}
