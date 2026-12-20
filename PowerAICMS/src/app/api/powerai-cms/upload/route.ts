import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/powerai-cms/auth";
import {
  SECURITY_HEADERS,
  unauthorizedOriginResponse,
  verifySameOrigin,
} from "@/powerai-cms/security";
import {
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  uploadMedia,
} from "@/powerai-cms/storage";

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json(
      { error: "Non autorisé." },
      { status: 401, headers: SECURITY_HEADERS }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Aucun fichier image reçu." },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }

    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { error: "Image trop volumineuse (maximum 5 Mo)." },
        { status: 413, headers: SECURITY_HEADERS }
      );
    }

    if (!ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase())) {
      return NextResponse.json(
        {
          error:
            "Type MIME non autorisé. Seuls JPG, PNG, WebP et AVIF sont acceptés (SVG bloqué).",
        },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploaded = await uploadMedia(buffer, file.name, file.type);

    return NextResponse.json(
      { ok: true, url: uploaded.url, filename: uploaded.filename },
      { headers: SECURITY_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur d'upload.";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }
}
