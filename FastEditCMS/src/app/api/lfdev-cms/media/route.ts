import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/FastEditCMS/auth";
import { listMediaFiles } from "@/FastEditCMS/storage";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    const files = await listMediaFiles();
    return NextResponse.json({ files });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Impossible de lister les médias.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
