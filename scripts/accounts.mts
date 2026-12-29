import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { getMigrations } from "better-auth/db/migration";
import {
  createAuth,
  passwordMaxLength,
  passwordMinLength,
} from "../lib/auth-config.ts";
import { openDatabase } from "../lib/database.ts";
import { migrateCatalog } from "../lib/catalog/schema.ts";
import { migrateCirculation } from "../lib/circulation/schema.ts";
import { migrateNotifications } from "../lib/notifications/schema.ts";
import { migrateReports } from "../lib/reports/schema.ts";
import { isRole } from "../lib/permissions.ts";

async function readPassword() {
  if (!process.stdin.isTTY) {
    const input = createInterface({ input: process.stdin });
    for await (const line of input) return line;
    return "";
  }

  const silent = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  const input = createInterface({
    input: process.stdin,
    output: silent,
    terminal: true,
  });
  try {
    process.stderr.write("Password: ");
    return await input.question("");
  } finally {
    input.close();
    process.stderr.write("\n");
  }
}

const [command, suppliedEmail, role, suppliedName] = process.argv.slice(2);
const email = suppliedEmail?.trim().toLowerCase();
const name = suppliedName?.trim();

async function main() {
  if (
    command !== "migrate" &&
    (!email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (command !== "disable" && !isRole(role)) ||
      (command === "create" && (!name || name.length > 100)) ||
      !["create", "set-role", "disable"].includes(command))
  ) {
    throw new Error(
      "Use migrate, create <email> <role> <name>, set-role <email> <role>, or disable <email>.",
    );
  }

  // The database, WAL and SHM files may contain private account data.
  process.umask(0o077);
  const database = openDatabase({ create: command === "migrate" });

  try {
    const auth = createAuth(database);
    if (command === "migrate") {
      const migration = await getMigrations(auth.options);
      if (migration.schemaProblems.length)
        throw new Error(migration.schemaProblems.join("\n"));
      await migration.runMigrations();
      database.exec(
        "CREATE TABLE IF NOT EXISTS account_audit (" +
          "id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, action TEXT NOT NULL, " +
          "old_role TEXT, new_role TEXT, occurred_at INTEGER NOT NULL) STRICT;",
      );
      migrateCatalog(database);
      migrateCirculation(database);
      migrateNotifications(database);
      migrateReports(database);
      console.log("Database schema is ready.");
      return;
    }

    if (command === "create" && email && name && isRole(role)) {
      const password = await readPassword();
      if (
        password.length < passwordMinLength ||
        password.length > passwordMaxLength
      ) {
        throw new Error("Use a password between 14 and 128 characters.");
      }
      await auth.api.createUser({
        body: { email: email!, name: name!, role: role!, password },
      });
      console.log("Account created.");
      return;
    }

    database.exec("BEGIN IMMEDIATE;");
    try {
      const user = database
        .prepare('SELECT id, role FROM "user" WHERE email = ?')
        .get(email!);
      if (
        !user ||
        typeof user.id !== "string" ||
        typeof user.role !== "string"
      ) {
        throw new Error("Account was not found.");
      }
      if (command === "disable") {
        database
          .prepare('UPDATE "user" SET banned = 1 WHERE id = ?')
          .run(user.id);
      } else {
        database
          .prepare('UPDATE "user" SET role = ? WHERE id = ?')
          .run(role!, user.id);
      }
      database.prepare("DELETE FROM session WHERE userId = ?").run(user.id);
      database
        .prepare(
          "INSERT INTO account_audit (user_id, action, old_role, new_role, occurred_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(
          user.id,
          command,
          user.role,
          command === "disable" ? null : role!,
          Date.now(),
        );
      database.exec("COMMIT;");
    } catch (error) {
      database.exec("ROLLBACK;");
      throw error;
    }
    console.log("Account updated and existing sessions revoked.");
  } finally {
    database.close();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Account command failed.",
  );
  process.exitCode = 1;
});
