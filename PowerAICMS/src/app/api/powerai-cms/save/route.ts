import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/powerai-cms/auth";
import {
  SECURITY_HEADERS,
  hasForbiddenKeys,
  unauthorizedOriginResponse,
  verifySameOrigin,
} from "@/powerai-cms/security";
import {
  MAX_PAYLOAD_BYTES,
  MAX_UPDATES_PER_BATCH,
  isValidScope,
  normalizeScope,
  saveContentUpdates,
} from "@/powerai-cms/storage";

const changeSchema = z.object({
  scope: z.string().min(1).max(160),
  path: z.string().min(1).max(200),
  value: z.unknown(),
});

const savePayloadSchema = z.object({
  changes: z.array(changeSchema).max(MAX_UPDATES_PER_BATCH),
});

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

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, "utf-8") > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: "Payload trop volumineux (max 1 Mo)." },
      { status: 413, headers: SECURITY_HEADERS }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: "Requête JSON invalide." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  if (hasForbiddenKeys(parsedJson)) {
    return NextResponse.json(
      { error: "Clés interdites détectées dans le JSON." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  const validated = savePayloadSchema.safeParse(parsedJson);
  if (!validated.success) {
    return NextResponse.json(
      { error: "Structure de modifications invalide." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  const changes = validated.data.changes.map((ch) => ({
    scope: normalizeScope(ch.scope),
    path: ch.path.trim(),
    value: ch.value,
  }));

  for (const ch of changes) {
    if (!isValidScope(ch.scope)) {
      return NextResponse.json(
        { error: `Scope non autorisé : ${ch.scope}` },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }
  }

  if (changes.length === 0) {
    return NextResponse.json(
      { ok: true, updatedScopes: [], totalChanges: 0 },
      { headers: SECURITY_HEADERS }
    );
  }

  try {
    const result = await saveContentUpdates(changes, "edit-ui");
    return NextResponse.json(
      { ok: true, ...result },
      { headers: SECURITY_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur de sauvegarde Supabase.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: SECURITY_HEADERS }
    );
  }
}
