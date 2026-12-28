export const roleLabels = {
  application_admin: "Application Admin",
  library_admin: "Library Admin",
  teacher: "Teacher",
  student: "Student",
} as const;

export type Role = keyof typeof roleLabels;

const rolePermissions = {
  application_admin: ["admin:access"],
  library_admin: ["library:manage"],
  teacher: ["loans:own"],
  student: ["loans:own"],
} as const;

type Permission = (typeof rolePermissions)[Role][number];

export function isRole(role: unknown): role is Role {
  return typeof role === "string" && Object.hasOwn(roleLabels, role);
}

export function hasPermission(role: Role, permission: Permission) {
  return rolePermissions[role].some((granted) => granted === permission);
}

export function requiresMfa(role: Role) {
  return hasPermission(role, "admin:access") || hasPermission(role, "library:manage");
}

export const workspaceSections = {
  administration: { label: "Administration", permission: "admin:access" },
  library: { label: "Library operations", permission: "library:manage" },
  loans: { label: "My loans", permission: "loans:own" },
} as const satisfies Record<string, { label: string; permission: Permission }>;
