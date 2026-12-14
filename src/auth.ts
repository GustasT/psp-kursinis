import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { DatabaseSync } from "node:sqlite";

const deriveKey = promisify(scrypt);

type User = {
  organizationId: string;
  memberId: string;
  role: "admin" | "member";
};

declare module "fastify" {
  interface FastifyRequest {
    user: User;
  }
}

export async function authenticate(db: DatabaseSync, header?: string): Promise<User | undefined> {
  if (!header?.startsWith("Basic ")) return;

  const credentials = Buffer.from(header.slice(6), "base64").toString();
  const separator = credentials.indexOf(":");
  if (separator < 1) return;

  const row = db.prepare(`
    SELECT organization_id AS organizationId, member_id AS memberId, role, salt, password_hash
    FROM users WHERE username = ?
  `).get(credentials.slice(0, separator)) as (User & { salt: string; password_hash: string }) | undefined;
  if (!row) return;

  const hash = await deriveKey(credentials.slice(separator + 1), row.salt, 32) as Buffer;
  if (!timingSafeEqual(hash, Buffer.from(row.password_hash, "hex"))) return;

  return { organizationId: row.organizationId, memberId: row.memberId, role: row.role };
}
