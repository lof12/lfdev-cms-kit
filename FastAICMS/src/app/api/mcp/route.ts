import { NextRequest, NextResponse } from "next/server";
import {
  hasForbiddenKeys,
  isSafePublicHttpsUrlWithDns,
  timingSafeEqualStr,
} from "@/FastAICMS/security";
import {
  MAX_IMAGE_BYTES,
  isValidContentPath,
  listContentFiles,
  readContentJson,
  saveMediaFile,
  writeContentJson,
} from "@/FastAICMS/storage";

export const runtime = "nodejs";

const SITE_NAME = process.env.SITE_NAME?.trim() || "Mon Site";
const MCP_SERVER_NAME = `${SITE_NAME} - MCP`;

const CORS_HEADERS = {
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

const MCP_DRAFTS_FILE = "mcp-drafts.json";

async function readMcpDrafts(): Promise<
  Record<string, { file: string; path: string; value: unknown }>
> {
  try {
    return (await readContentJson(MCP_DRAFTS_FILE)) as Record<
      string,
      { file: string; path: string; value: unknown }
    >;
  } catch {
    return {};
  }
}

async function writeMcpDrafts(
  drafts: Record<string, { file: string; path: string; value: unknown }>
) {
  await writeContentJson(
    MCP_DRAFTS_FILE,
    drafts,
    "mcp: mise à jour des brouillons"
  );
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

function normalizeContentFilename(raw: unknown): string {
  return String(raw || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^src\/content\//, "");
}

async function downloadSafeImageBuffer(imageUrl: string): Promise<Buffer> {
  if (!(await isSafePublicHttpsUrlWithDns(imageUrl))) {
    throw new Error(
      "URL refusée (protection SSRF). Seules les URL publiques https:// sont autorisées."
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
  const allowedMimes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/avif",
  ]);
  if (rawContentType && !allowedMimes.has(rawContentType)) {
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
  return buffer;
}

const TOOLS = [
  {
    name: "list_content_files",
    title: "Lister les fichiers de contenu",
    description: "Liste tous les fichiers JSON éditables dans src/content/.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "get_content_file",
    title: "Lire un fichier JSON",
    description:
      "Lit le contenu d'un fichier JSON dans src/content/. Accepte 'home.json' ou 'src/content/home.json'.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string", description: "Ex: home.json" },
      },
      required: ["filename"],
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "list_mcp_drafts",
    title: "Voir les brouillons en attente",
    description:
      "Affiche les modifications enregistrées en brouillon avant publication dans /edit.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "clear_mcp_drafts",
    title: "Annuler les brouillons MCP",
    description:
      "Efface les brouillons en attente sans toucher au site en ligne.",
    inputSchema: { type: "object", properties: {} },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "update_field",
    title: "Modifier un champ en brouillon",
    description:
      "Modifie un champ précis dans un JSON de src/content/. Enregistré en BROUILLON pour validation dans /edit.",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string" },
        path: { type: "string" },
        value: {},
      },
      required: ["filename", "path", "value"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "update_content_file",
    title: "Remplacer un fichier JSON complet",
    description:
      "Remplace le contenu complet d'un fichier JSON dans src/content/ (valide le JSON avant sauvegarde).",
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string" },
        content: { type: "string" },
        message: { type: "string" },
      },
      required: ["filename", "content"],
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "upload_image_from_url",
    title: "Importer une image depuis une URL",
    description:
      "Télécharge une image publique HTTPS (JPG/PNG/WebP/AVIF, max 5 Mo) et l'enregistre dans public/media/.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
        filename: { type: "string" },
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

async function handleToolCall(name: string, args: Record<string, unknown>) {
  if (hasForbiddenKeys(args)) {
    throw new Error("Paramètres contenant des clés interdites.");
  }

  if (name === "list_content_files") {
    const allFiles = await listContentFiles();
    const files = allFiles.filter((f) => f.name !== MCP_DRAFTS_FILE);
    return { files };
  }

  if (name === "get_content_file") {
    const rawTarget = args.filename ?? args.file ?? args.path ?? args.name;
    const filename = normalizeContentFilename(rawTarget);
    if (!isValidContentPath(filename)) {
      throw new Error(
        `Chemin invalide : "${filename}" (clés reçues : ${JSON.stringify(Object.keys(args))}).`
      );
    }
    const data = await readContentJson(filename);
    return {
      path: `src/content/${filename}`,
      filename,
      content: JSON.stringify(data, null, 2),
      data,
    };
  }

  if (name === "list_mcp_drafts") {
    const drafts = await readMcpDrafts();
    return { count: Object.keys(drafts).length, drafts };
  }

  if (name === "clear_mcp_drafts") {
    await writeMcpDrafts({});
    return { cleared: true, count: 0 };
  }

  if (name === "update_field") {
    const filename = normalizeContentFilename(args.filename ?? args.file);
    const fieldPath = String(args.path ?? args.field ?? "").trim();
    if (!isValidContentPath(filename)) {
      throw new Error(`Chemin invalide : "${filename}".`);
    }
    if (filename === MCP_DRAFTS_FILE) {
      throw new Error("Modification directe de mcp-drafts.json interdite.");
    }
    if (!fieldPath) {
      throw new Error("Le paramètre 'path' est requis.");
    }
    const drafts = await readMcpDrafts();
    const key = `${filename}::${fieldPath}`;
    drafts[key] = { file: filename, path: fieldPath, value: args.value };
    await writeMcpDrafts(drafts);
    return {
      stagedInDraft: true,
      file: filename,
      path: fieldPath,
      value: args.value,
      note: "Modification enregistrée en BROUILLON. Prévisualisez dans /edit puis publiez.",
    };
  }

  if (name === "update_content_file") {
    const filename = normalizeContentFilename(
      args.filename ?? args.file ?? args.path
    );
    if (!isValidContentPath(filename)) {
      throw new Error(`Chemin invalide : "${filename}".`);
    }
    if (filename === MCP_DRAFTS_FILE) {
      throw new Error("Modification directe de mcp-drafts.json interdite.");
    }
    const rawContent =
      typeof args.content === "string"
        ? args.content
        : JSON.stringify(args.content, null, 2);
    if (Buffer.byteLength(rawContent, "utf-8") > 1024 * 1024) {
      throw new Error("Contenu JSON trop volumineux (max 1 Mo).");
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawContent) as Record<string, unknown>;
    } catch {
      throw new Error("Le contenu fourni n'est pas un JSON valide.");
    }
    if (hasForbiddenKeys(parsed)) {
      throw new Error("Clés JSON interdites détectées.");
    }
    const message =
      typeof args.message === "string" && args.message.trim()
        ? args.message.trim()
        : `mcp: mise à jour de ${filename}`;
    await writeContentJson(filename, parsed, message);
    return { updated: true, path: `src/content/${filename}`, message };
  }

  if (name === "upload_image_from_url") {
    const imageUrl = String(args.url || "");
    const filename = String(args.filename || "");
    const buffer = await downloadSafeImageBuffer(imageUrl);
    const publicPath = await saveMediaFile(filename, buffer);
    return { uploaded: true, publicPath };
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
  if (Buffer.byteLength(rawText, "utf-8") > 1024 * 1024) {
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
    return NextResponse.json(
      { jsonrpc: "2.0", id, result: { tools: TOOLS } },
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
