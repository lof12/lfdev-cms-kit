import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/FastEditCMS/auth";

const ALLOWED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".avif",
  ".svg",
]);

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    const mediaDir = path.join(process.cwd(), "public", "media");
    if (!fs.existsSync(mediaDir)) {
      return NextResponse.json({ files: [] });
    }
    const entries = fs.readdirSync(mediaDir, { withFileTypes: true });
    const files = entries
      .filter((e) => {
        if (!e.isFile()) return false;
        const ext = path.extname(e.name).toLowerCase();
        return ALLOWED_EXTENSIONS.has(ext);
      })
      .map((e) => ({
        name: e.name,
        url: `/media/${e.name}`,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ files });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Impossible de lister les médias.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
