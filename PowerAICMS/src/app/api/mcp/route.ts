import { NextRequest, NextResponse } from "next/server";
import {
  SECURITY_HEADERS,
  hasForbiddenKeys,
  isSafePublicHttpsUrlWithDns,
  timingSafeEqualStr,
} from "@/powerai-cms/security";
import {
  ALLOWED_IMAGE_MIMES,
  MAX_IMAGE_BYTES,
  MAX_PAYLOAD_BYTES,
  type ContentUpdate,
  createDraft,
  getContent,
  isValidScope,
  listDrafts,
  listScopes,
  normalizeScope,
  publishDraft,
  saveContentUpdates,
  uploadMedia,
} from "@/powerai-cms/storage";

export const runtime = "nodejs";

const SITE_NAME = process.env.SITE_NAME?.trim() || "Mon Site";
const MCP_SERVER_NAME = `${SITE_NAME} - MCP`;

function isDirectPublishAllowed(): boolean {
  return process.env.MCP_ALLOW_DIRECT_PUBLISH?.trim().toLowerCase() === "true";
}

const CORS_HEADERS = {
  ...SECURITY_HEADERS,
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function isAuthorized(req: NextRequest): boolean {
  const apiKey = process.env.MCP_API_KEY?.trim() || "";
  if (!apiKey) {
    return process.env.NODE_ENV !== "production";
  }
  if (process.env.NODE_ENV === "production" && apiKey.length < 24) {
    return false;
  }
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const provided = auth.slice(7).trim();
  return timingSafeEqualStr(provided, apiKey);
}

async function downloadSafeImageBuffer(
  imageUrl: string
): Promise<{ buffer: Buffer; contentType: string }> {
  if (!(await isSafePublicHttpsUrlWithDns(imageUrl))) {
    throw new Error(
      "URL refusée (protection SSRF). Seules les URL publiques https:// sont autorisées (localhost, IP privées et 169.254.x.x bloquées)."
    );
  }
  const imgRes = await fetch(imageUrl, {
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  });
  if (imgRes.status >= 300 && imgRes.status < 400) {
    throw new Error("Redirection d'URL refusée par sécurité (SSRF).");
  }
  if (!imgRes.ok) {
    throw new Error(
      `Impossible de télécharger l'image (HTTP ${imgRes.status}).`
    );
  }

  const rawContentType = (imgRes.headers.get("content-type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (rawContentType && !ALLOWED_IMAGE_MIMES.has(rawContentType)) {
    throw new Error(
      `Type MIME distant non autorisé (${rawContentType}). Seuls JPG, PNG, WebP et AVIF sont acceptés (SVG bloqué).`
    );
  }

  const contentLength = Number(imgRes.headers.get("content-length") || "0");
  if (contentLength > MAX_IMAGE_BYTES) {
    throw new Error("Image distante trop volumineuse (maximum 5 Mo).");
  }
  const buffer = Buffer.from(await imgRes.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error("Image distante trop volumineuse (maximum 5 Mo).");
  }
  return { buffer, contentType: rawContentType };
}

const TOOLS = [
  {
    name: "list_content_scopes",
    title: "Lister les scopes de contenu",
    description:
      "Liste tous les contenus éditoriaux disponibles dans la table Supabase `cms_content` (ex: siteSettings, navigation, home, about, services/plomberie).",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "get_content",
    title: "Lire le contenu d'un scope",
    description:
      "Lit le JSONB complet d'un `scope` dans la table Supabase `cms_content`.",
    inputSchema: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          description: "Nom du scope (ex: home, siteSettings, navigation).",
        },
      },
      required: ["scope"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "update_content",
    title: "Mettre à jour des champs de contenu",
    description:
      "Met à jour un ou plusieurs champs d'un `scope` dans Supabase `cms_content`, enregistre l'historique dans `cms_audit_log` et revalide instantanément le site Next.js. Passez `as_draft: true` pour enregistrer un brouillon dans `cms_drafts` sans publier tout de suite.",
    inputSchema: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          description: "Nom du scope cible (ex: home, siteSettings).",
        },
        updates: {
          type: "object",
          description:
            "Objet clé/valeur associant chaque chemin pointé à sa nouvelle valeur (ex: { \"hero.title\": \"Nouveau titre\", \"phone\": \"04 00 00 00 00\" }).",
          additionalProperties: true,
        },
        path: {
          type: "string",
          description:
            "Alternative à `updates` : chemin pointé unique (ex: hero.title).",
        },
        value: {
          description: "Nouvelle valeur associée à `path`.",
        },
        as_draft: {
          type: "boolean",
          description:
            "Si true, enregistre la modification en brouillon (`cms_drafts`) pour relecture avant publication.",
        },
      },
      required: ["scope"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "list_drafts",
    title: "Lister les brouillons en attente",
    description:
      "Liste les brouillons enregistrés dans `cms_drafts` en attente de validation (`status = pending`).",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "create_draft",
    title: "Créer un brouillon sans publier",
    description:
      "Enregistre des modifications proposées dans `cms_drafts` (`status = pending`) sans impacter le site en production, afin que le client puisse les relire avant publication.",
    inputSchema: {
      type: "object",
      properties: {
        scope: {
          type: "string",
          description: "Nom du scope cible (ex: home, siteSettings).",
        },
        data: {
          type: "object",
          description:
            "Objet JSON (clés pointées ou structure imbriquée) des champs à proposer en brouillon.",
          additionalProperties: true,
        },
        updates: {
          type: "object",
          description:
            "Alias de `data` : objet clé/valeur des chemins pointés à proposer en brouillon.",
          additionalProperties: true,
        },
      },
      required: ["scope"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
  {
    name: "publish_draft",
    title: "Publier un brouillon en attente",
    description:
      "Applique un brouillon `pending` dans `cms_content`, enregistre l'historique dans `cms_audit_log` et revalide instantanément le site Next.js.",
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          description: "UUID du brouillon à publier (obtenu via `list_drafts` ou `create_draft`).",
        },
      },
      required: ["id"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
  {
    name: "upload_image_from_url",
    title: "Importer une image depuis une URL HTTPS",
    description:
      "Télécharge une image publique HTTPS (JPG/PNG/WebP/AVIF, max 5 Mo, SVG bloqué, protection SSRF stricte) et l'enregistre dans le bucket Supabase Storage `cms-media`. Retourne l'URL publique.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "URL publique HTTPS de l'image source.",
        },
        filename: {
          type: "string",
          description: "Nom souhaité du fichier (ex: hero-equipe.webp).",
        },
      },
      required: ["url", "filename"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
];

function extractUpdates(
  scope: string,
  args: Record<string, unknown>
): ContentUpdate[] {
  const results: ContentUpdate[] = [];

  if (Array.isArray(args.updates)) {
    for (const item of args.updates) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as Record<string, unknown>).path === "string"
      ) {
        const rec = item as Record<string, unknown>;
        results.push({
          scope,
          path: String(rec.path).trim(),
          value: rec.value,
        });
      }
    }
  } else if (args.updates && typeof args.updates === "object") {
    for (const [dotPath, value] of Object.entries(
      args.updates as Record<string, unknown>
    )) {
      results.push({ scope, path: dotPath.trim(), value });
    }
  }

  if (typeof args.path === "string" && args.path.trim()) {
    results.push({ scope, path: args.path.trim(), value: args.value });
  }

  return results;
}

async function handleToolCall(name: string, args: Record<string, unknown>) {
  if (hasForbiddenKeys(args)) {
    throw new Error("Paramètres contenant des clés interdites.");
  }

  if (name === "list_content_scopes") {
    const scopes = await listScopes();
    return { count: scopes.length, scopes };
  }

  if (name === "get_content") {
    const rawTarget = args.scope ?? args.name ?? args.filename;
    const scope = normalizeScope(rawTarget);
    if (!isValidScope(scope)) {
      throw new Error(
        `Scope invalide : "${scope}" (clés reçues : ${JSON.stringify(Object.keys(args))}).`
      );
    }
    const data = await getContent(scope);
    return { scope, data };
  }

  if (name === "update_content") {
    const scope = normalizeScope(args.scope ?? args.name ?? args.filename);
    if (!isValidScope(scope)) {
      throw new Error(`Scope invalide : "${scope}".`);
    }
    const updates = extractUpdates(scope, args);
    if (updates.length === 0) {
      throw new Error(
        "Aucune modification fournie. Passez `updates` (objet { \"chemin\": valeur }) ou `path` + `value`."
      );
    }

    if (args.as_draft === true || !isDirectPublishAllowed()) {
      const draftData: Record<string, unknown> = {};
      for (const u of updates) {
        draftData[u.path] = u.value;
      }
      const draft = await createDraft(scope, draftData, "mcp");
      return {
        stagedInDraft: true,
        draft,
        note: isDirectPublishAllowed()
          ? "Modifications enregistrées en BROUILLON dans `cms_drafts`. Le site public n'a pas été modifié : utilisez `publish_draft` ou `/edit` pour publier."
          : "Publication directe via MCP désactivée par défaut : modifications enregistrées en BROUILLON dans `cms_drafts`. Connectez-vous sur `/edit` pour relire et cliquer sur « Publier ».",
      };
    }

    const result = await saveContentUpdates(updates, "mcp");
    return {
      updated: true,
      revalidated: true,
      scope,
      updatedScopes: result.updatedScopes,
      totalChanges: result.totalChanges,
      note: "Modifications enregistrées dans Supabase, auditées dans cms_audit_log et publiées instantanément.",
    };
  }

  if (name === "list_drafts") {
    const drafts = await listDrafts("pending");
    return { count: drafts.length, drafts };
  }

  if (name === "create_draft") {
    const scope = normalizeScope(args.scope ?? args.name ?? args.filename);
    if (!isValidScope(scope)) {
      throw new Error(`Scope invalide : "${scope}".`);
    }
    let draftData: Record<string, unknown> = {};
    if (args.data && typeof args.data === "object" && !Array.isArray(args.data)) {
      draftData = args.data as Record<string, unknown>;
    } else {
      const updates = extractUpdates(scope, args);
      for (const u of updates) {
        draftData[u.path] = u.value;
      }
    }
    if (Object.keys(draftData).length === 0) {
      throw new Error(
        "Aucune donnée fournie pour le brouillon. Passez `data` ou `updates`."
      );
    }
    const draft = await createDraft(scope, draftData, "mcp");
    return {
      stagedInDraft: true,
      draft,
      note: "Brouillon créé dans `cms_drafts` (statut `pending`). Le site public reste inchangé jusqu'à publication.",
    };
  }

  if (name === "publish_draft") {
    if (!isDirectPublishAllowed()) {
      throw new Error(
        "Publication directe via MCP désactivée par défaut. Connectez-vous sur /edit pour valider et cliquer sur « Publier » (ou définissez MCP_ALLOW_DIRECT_PUBLISH=true)."
      );
    }
    const id = String(args.id || "").trim();
    const result = await publishDraft(id);
    return {
      ...result,
      revalidated: true,
      note: "Brouillon publié dans `cms_content`, audité dans `cms_audit_log` et mis en ligne instantanément.",
    };
  }

  if (name === "upload_image_from_url") {
    const imageUrl = String(args.url || "").trim();
    const filename = String(args.filename || "image").trim();
    const { buffer, contentType } = await downloadSafeImageBuffer(imageUrl);
    const uploaded = await uploadMedia(
      buffer,
      filename,
      contentType || undefined
    );
    return {
      uploaded: true,
      url: uploaded.url,
      filename: uploaded.filename,
      mime: uploaded.mime,
      size: uploaded.size,
    };
  }

  throw new Error(`Outil inconnu : ${name}`);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return new NextResponse(null, {
    status: 405,
    headers: { ...CORS_HEADERS, Allow: "POST, DELETE, OPTIONS" },
  });
}

export async function DELETE() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    const origin = req.nextUrl.origin;
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32001,
          message:
            "Non autorisé. Jeton Bearer MCP_API_KEY invalide ou manquant.",
        },
      },
      {
        status: 401,
        headers: {
          ...CORS_HEADERS,
          "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
        },
      }
    );
  }

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, "utf-8") > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Payload trop volumineux (max 1 Mo)." },
      },
      { status: 413, headers: CORS_HEADERS }
    );
  }

  let body: JsonRpcRequest;
  try {
    body = JSON.parse(rawText) as JsonRpcRequest;
  } catch {
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "JSON invalide." },
      },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const id = body.id ?? null;
  const method = body.method || "";
  const params = body.params || {};

  if (method === "initialize") {
    const clientVersion =
      typeof params.protocolVersion === "string"
        ? params.protocolVersion
        : "2025-03-26";
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: clientVersion,
          capabilities: { tools: {} },
          serverInfo: { name: MCP_SERVER_NAME, version: "1.0.0" },
        },
      },
      { headers: CORS_HEADERS }
    );
  }

  if (method.startsWith("notifications/")) {
    return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  if (method === "ping") {
    return NextResponse.json(
      { jsonrpc: "2.0", id, result: {} },
      { headers: CORS_HEADERS }
    );
  }

  if (method === "tools/list") {
    const allowDirect = isDirectPublishAllowed();
    const visibleTools = allowDirect
      ? TOOLS
      : TOOLS.filter((t) => t.name !== "publish_draft").map((t) =>
          t.name === "update_content"
            ? {
                ...t,
                description:
                  "Enregistre les modifications proposées en BROUILLON dans `cms_drafts` (la publication directe via MCP est désactivée par défaut : seul l'administrateur sur `/edit` peut publier).",
              }
            : t
        );
    return NextResponse.json(
      { jsonrpc: "2.0", id, result: { tools: visibleTools } },
      { headers: CORS_HEADERS }
    );
  }

  if (method === "tools/call") {
    const toolName = String(params.name || "");
    const toolArgs = (params.arguments as Record<string, unknown>) || {};
    try {
      const output = await handleToolCall(toolName, toolArgs);
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
            isError: false,
          },
        },
        { headers: CORS_HEADERS }
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erreur interne";
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Erreur : ${message}` }],
            isError: true,
          },
        },
        { headers: CORS_HEADERS }
      );
    }
  }

  return NextResponse.json(
    {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Méthode non supportée : ${method}` },
    },
    { status: 400, headers: CORS_HEADERS }
  );
}
