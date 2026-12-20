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
  type DraftStatus,
  createDraft,
  deleteDraft,
  listDrafts,
  publishDraft,
} from "@/powerai-cms/storage";

const publishDraftSchema = z.object({
  action: z.literal("publish").optional(),
  id: z.string().uuid(),
});

const createDraftSchema = z.object({
  action: z.literal("create").optional(),
  scope: z.string().min(1).max(160),
  data: z.record(z.string(), z.unknown()),
});

const postBodySchema = z.union([publishDraftSchema, createDraftSchema]);

const deleteBodySchema = z.object({
  id: z.string().uuid(),
});

const ALLOWED_STATUS_FILTERS = new Set(["pending", "published", "rejected", "all"]);

export async function GET(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!verifySessionToken(token)) {
    return NextResponse.json(
      { error: "Non autorisé." },
      { status: 401, headers: SECURITY_HEADERS }
    );
  }

  const rawStatus = req.nextUrl.searchParams.get("status")?.trim() || "pending";
  const status = (
    ALLOWED_STATUS_FILTERS.has(rawStatus) ? rawStatus : "pending"
  ) as DraftStatus | "all";

  try {
    const drafts = await listDrafts(status);
    return NextResponse.json({ drafts }, { headers: SECURITY_HEADERS });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Impossible de lister les brouillons.";
    return NextResponse.json(
      { error: message },
      { status: 500, headers: SECURITY_HEADERS }
    );
  }
}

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

  const validated = postBodySchema.safeParse(parsedJson);
  if (!validated.success) {
    return NextResponse.json(
      {
        error:
          "Requête invalide. Fournissez `{ id }` pour publier un brouillon ou `{ scope, data }` pour en créer un.",
      },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  try {
    if ("id" in validated.data) {
      const result = await publishDraft(validated.data.id);
      return NextResponse.json(
        { ok: true, ...result },
        { headers: SECURITY_HEADERS }
      );
    }

    const draft = await createDraft(
      validated.data.scope,
      validated.data.data,
      "edit-ui"
    );
    return NextResponse.json(
      { ok: true, draft },
      { status: 201, headers: SECURITY_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur lors du traitement du brouillon.";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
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

  let draftId = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!draftId) {
    try {
      const body: unknown = await req.json();
      const parsed = deleteBodySchema.safeParse(body);
      if (parsed.success) {
        draftId = parsed.data.id;
      }
    } catch {
      // Ignore, géré par la validation ci-dessous
    }
  }

  const idCheck = deleteBodySchema.safeParse({ id: draftId });
  if (!idCheck.success) {
    return NextResponse.json(
      { error: "Identifiant de brouillon invalide (UUID requis)." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  try {
    const result = await deleteDraft(idCheck.data.id);
    return NextResponse.json(
      { ok: true, ...result },
      { headers: SECURITY_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erreur lors du rejet du brouillon.";
    return NextResponse.json(
      { error: message },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }
}
