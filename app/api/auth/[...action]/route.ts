import { isIP } from "node:net";
import { authOrigin } from "@/lib/auth-config";
import { requiresMfa } from "@/lib/permissions";
import { getAuthServices, readViewer } from "@/lib/session";

const allowedActions = new Set([
  "sign-in/email",
  "sign-out",
  "two-factor/enable",
  "two-factor/verify-totp",
  "two-factor/verify-backup-code",
]);

const privateHeaders = { "Cache-Control": "no-store" };

export async function POST(request: Request, { params }: RouteContext<"/api/auth/[...action]">) {
  const action = (await params).action.join("/");
  if (!allowedActions.has(action)) return new Response(null, { status: 404, headers: privateHeaders });

  const origin = authOrigin();
  if (request.headers.get("origin") !== origin) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }
  // The HTTPS edge must replace this header with the actual client address.
  if (origin.startsWith("https:") && !isIP(request.headers.get("x-real-ip") ?? "")) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }

  if (action === "two-factor/enable") {
    const viewer = await readViewer(request.headers);
    if (!viewer || !requiresMfa(viewer.role) || viewer.mfaEnrolled) {
      return new Response(null, { status: 403, headers: privateHeaders });
    }
  }

  const response = await getAuthServices().auth.handler(request);
  const headers = new Headers(privateHeaders);
  for (const cookie of response.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) headers.set("Retry-After", retryAfter);
  if (!response.ok) return new Response(null, { status: response.status, headers });

  // Preserve the auth cookies while keeping session tokens out of response bodies.
  if (action === "sign-in/email") {
    const result = await response.json();
    return Response.json({ challenge: result.twoFactorRedirect === true }, { headers });
  }
  if (action === "two-factor/enable") {
    const { totpURI, backupCodes } = await response.json();
    return Response.json({ totpURI, backupCodes }, { headers });
  }
  return new Response(null, { status: 204, headers });
}
