import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/FastEditCMS/auth";
import {
  hasForbiddenKeys,
  unauthorizedOriginResponse,
  verifySameOrigin,
} from "@/FastEditCMS/security";
import {
  isValidContentPath,
  readContentJson,
  setNestedValue,
  writeMultipleContentJson,
} from "@/FastEditCMS/storage";

const MAX_PAYLOAD_BYTES = 1024 * 1024; // 1 Mo

interface PatchChange {
  file: string;
  path: string;
  value: unknown;
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return unauthorizedOriginResponse();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, "utf-8") > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: "Payload trop volumineux (max 1 Mo)." },
      { status: 413 }
    );
  }

  let body: { changes?: PatchChange[] };
  try {
    body = JSON.parse(rawText) as { changes?: PatchChange[] };
  } catch {
    return NextResponse.json({ error: "Requête JSON invalide." }, { status: 400 });
  }

  if (hasForbiddenKeys(body)) {
    return NextResponse.json(
      { error: "Clés interdites détectées dans le JSON." },
      { status: 400 }
    );
  }

  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length === 0) {
    return NextResponse.json({ ok: true, updatedFiles: [] });
  }
  if (changes.length > 500) {
    return NextResponse.json(
      { error: "Trop de modifications simultanées (max 500)." },
      { status: 400 }
    );
  }

  const byFile = new Map<string, PatchChange[]>();
  for (const ch of changes) {
    if (!ch || typeof ch.file !== "string" || typeof ch.path !== "string") {
      return NextResponse.json(
        { error: "Structure de modification invalide." },
        { status: 400 }
      );
    }
    if (!isValidContentPath(ch.file)) {
      return NextResponse.json(
        { error: `Fichier non autorisé : ${ch.file}` },
        { status: 400 }
      );
    }
    if (ch.file === "mcp-drafts.json") {
      return NextResponse.json(
        { error: "Fichier technique interne protégé." },
        { status: 403 }
      );
    }
    const list = byFile.get(ch.file) ?? [];
    list.push(ch);
    byFile.set(ch.file, list);
  }

  try {
    const updatedFiles: string[] = [];
    const entries: Array<{ file: string; data: Record<string, unknown> }> = [];
    let totalChanges = 0;
    for (const [file, fileChanges] of byFile.entries()) {
      const json = await readContentJson(file);
      for (const ch of fileChanges) {
        setNestedValue(json, ch.path, ch.value);
      }
      entries.push({ file, data: json });
      updatedFiles.push(file);
      totalChanges += fileChanges.length;
    }
    const message =
      entries.length === 1
        ? `lfdev-cms: modification de ${entries[0].file} (${totalChanges} champ(s))`
        : `lfdev-cms: modification de ${entries.length} fichier(s) (${totalChanges} champ(s))`;
    await writeMultipleContentJson(entries, message);
    return NextResponse.json({ ok: true, updatedFiles });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur de sauvegarde.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
