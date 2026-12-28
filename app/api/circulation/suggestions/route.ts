import { authOrigin } from "@/lib/auth-config";
import { isAccessionNumber } from "@/lib/catalog/types";
import { findAccessions, findBorrowers } from "@/lib/circulation/store";
import { isMemberNumber } from "@/lib/circulation/types";
import { hasPermission } from "@/lib/permissions";
import { readViewer } from "@/lib/session";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (request.headers.get("origin") !== authOrigin()) return new Response(null, { status: 403, headers });
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response(null, { status: 415, headers });
  }
  if (Number(request.headers.get("content-length")) > 2048) return new Response(null, { status: 413, headers });
  const viewer = await readViewer(request.headers);
  if (!viewer || viewer.mfaRequired || !hasPermission(viewer.role, "library:manage")) {
    return new Response(null, { status: 403, headers });
  }

  const body = await request.json().catch(() => null);
  if (!body || (body.mode !== "checkout" && body.mode !== "return") ||
    (body.kind !== "accession" && body.kind !== "borrower") ||
    typeof body.query !== "string" || body.query.length > 60 ||
    typeof body.memberNumber !== "string" || body.memberNumber.length > 60) {
    return new Response(null, { status: 400, headers });
  }

  const query = body.query.trim();
  if (body.kind === "borrower") {
    const results = isMemberNumber(query) ? findBorrowers(body.mode, query) : [];
    return Response.json(results, { headers });
  }

  const number = body.mode === "return" && isMemberNumber(body.memberNumber) ? body.memberNumber : "";
  const results = isAccessionNumber(query) || (!query && number)
    ? findAccessions(body.mode, query, number) : [];
  return Response.json(results, { headers });
}
