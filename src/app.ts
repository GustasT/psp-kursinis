import { authenticate } from "./auth.js";
import Fastify from "fastify";
import type { DatabaseSync } from "node:sqlite";
import reservationRoutes from "./routes/reservations.js";
import equipmentRoutes from "./routes/equipment.js";

export function buildApp(db: DatabaseSync) {
  const app = Fastify();

  app.get("/health", async () => {
    return { status: "ok" };
  });

  app.register(async (api) => {
    api.addHook("onRequest", async (request, reply) => {
      const user = await authenticate(db, request.headers.authorization);
      if (!user) {
        return reply.header("WWW-Authenticate", 'Basic realm="PSP"')
          .code(401).send({ error: "Reikia prisijungti." });
      }
      request.user = user;
    });

    api.get("/me", async (request) => request.user);
    api.patch<{ Body: { maxDurationMinutes: number } }>("/rules", async (request, reply) => {
      if (request.user.role !== "admin") {
        return reply.code(403).send({ error: "Tik administratoriui." });
      }

      const max = request.body?.maxDurationMinutes;
      if (!Number.isSafeInteger(max) || max > 1440) {
        return reply.code(400).send({ error: "Netinkama trukmė." });
      }
      const result = db.prepare(`
        UPDATE reservation_rules SET max_duration_minutes = ?
        WHERE organization_id = ? AND min_duration_minutes <= ?
      `).run(max, request.user.organizationId, max);
      if (!result.changes) {
        return reply.code(400).send({ error: "Trukmė mažesnė už minimumą." });
      }
      return { maxDurationMinutes: max };
    });

    api.register(reservationRoutes, { db });
    api.register(equipmentRoutes, { db });
  });

  app.addHook("onClose", async () => {
    db.close();
  });

  return app;
}
