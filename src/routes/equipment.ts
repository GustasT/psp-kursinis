import type { FastifyPluginAsync } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import { listEquipment } from "../repositories/equipment-repository.js";

type EquipmentRoutesOptions = {
  db: DatabaseSync;
};

const equipmentRoutes: FastifyPluginAsync<EquipmentRoutesOptions> = async (
  app,
  options,
) => {
  app.get("/equipment", async (request) => {
    return listEquipment(options.db, request.user.organizationId);
  });
};

export default equipmentRoutes;
