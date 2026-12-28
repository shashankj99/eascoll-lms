import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createAuth, idleLimitMs, sessionLimitSeconds } from "./auth-config";
import { openDatabase } from "./database";
import { hasPermission, isRole, requiresMfa, type Permission } from "./permissions";

let services: ReturnType<typeof initialize>;

function initialize() {
  const database = openDatabase();
  try {
    return { database, auth: createAuth(database) };
  } catch (error) {
    database.close();
    throw error;
  }
}

export function getAuthServices() {
  return services ??= initialize();
}

export async function readViewer(requestHeaders: Headers) {
  const { auth, database } = getAuthServices();
  const result = await auth.api.getSession({ headers: requestHeaders });
  if (!result || result.user.banned) return null;

  const now = Date.now();
  const cutoff = now - idleLimitMs;
  const { session, user } = result;
  const role = user.role;
  if (!isRole(role)) return null;
  if (now - session.createdAt.getTime() >= sessionLimitSeconds * 1000) {
    database.prepare("DELETE FROM session WHERE id = ?").run(session.id);
    return null;
  }
  if (session.lastSeenAt <= cutoff) {
    database.prepare("DELETE FROM session WHERE id = ? AND lastSeenAt <= ?").run(session.id, cutoff);
    return null;
  }

  if (now - session.lastSeenAt >= 60_000) {
    const touched = database.prepare(
      "UPDATE session SET lastSeenAt = MAX(lastSeenAt, ?) WHERE id = ? AND lastSeenAt > ?",
    ).run(now, session.id, cutoff);
    if (touched.changes === 0) return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role,
    mfaEnrolled: user.twoFactorEnabled === true,
    mfaRequired: requiresMfa(role) && (!user.twoFactorEnabled || !session.mfaVerified),
  };
}

export const getViewer = cache(async () => readViewer(await headers()));

export async function requireViewer() {
  const viewer = await getViewer();
  if (!viewer || viewer.mfaRequired) redirect("/sign-in");
  return viewer;
}

export async function requirePermission(permission: Permission) {
  const viewer = await requireViewer();
  if (!hasPermission(viewer.role, permission)) notFound();
  return viewer;
}
