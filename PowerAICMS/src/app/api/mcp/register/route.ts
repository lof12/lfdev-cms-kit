import { NextRequest, NextResponse } from "next/server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

// RFC 7591 Dynamic Client Registration (utilisé par Claude web/Desktop & ChatGPT)
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    client_name?: string;
    redirect_uris?: string[];
  };

  const clientId = process.env.MCP_OAUTH_CLIENT_ID || "powerai-cms-mcp";

  return NextResponse.json(
    {
      client_id: clientId,
      client_name: body.client_name || "MCP Client",
      redirect_uris: Array.isArray(body.redirect_uris) ? body.redirect_uris : [],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: CORS_HEADERS }
  );
}
