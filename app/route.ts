import { authOrigin } from "@/lib/auth-config";
import { readViewer } from "@/lib/session";

export async function GET(request: Request) {
  const viewer = await readViewer(request.headers);
  const path = viewer && !viewer.mfaRequired ? "/workspace" : "/sign-in";
  return new Response(null, {
    status: 307,
    headers: { Location: new URL(path, authOrigin()).href, "Cache-Control": "no-store" },
  });
}
