import type { FastifyPluginAsync } from "fastify";
import { DateTime } from "luxon";
import type { DatabaseSync } from "node:sqlite";
import {
  createReservation,
  ReservationError,
} from "../services/reservation-service.js";
import { findMember } from "../repositories/member-repository.js";
import {
  cancelReservation,
  listMemberReservations,
} from "../repositories/reservation-repository.js";

type ReservationBody = {
  memberId: string;
  equipmentId: string;
  startsAt: string;
  durationMinutes: number;
};

const reservationRoutes: FastifyPluginAsync<{ db: DatabaseSync }> = async (
  app,
  { db },
) => {
  app.post<{
    Body: ReservationBody;
  }>(
    "/reservations",
    {
      schema: {
        body: {
          type: "object",
          required: ["memberId", "equipmentId", "startsAt", "durationMinutes"],
          properties: {
            memberId: { type: "string", minLength: 1 },
            equipmentId: { type: "string", minLength: 1 },
            startsAt: { type: "string", format: "date-time" },
            durationMinutes: { type: "number" },
          },
        },
      },
    },
    async (request, reply) => {
      const { memberId, equipmentId, startsAt, durationMinutes } = request.body;

      if (memberId !== request.user.memberId) {
        return reply.code(403).send({ error: "Galima rezervuoti tik sau." });
      }

      try {
        const reservation = createReservation(db, {
          organizationId: request.user.organizationId,
          memberId,
          equipmentId,
          startsAt: DateTime.fromISO(startsAt).toMillis(),
          durationMinutes,
        });

        return reply.code(201).send(reservation);
      } catch (error) {
        if (!(error instanceof ReservationError)) {
          throw error;
        }

        let status = 422;

        switch (error.code) {
          case "MEMBER_NOT_FOUND":
          case "EQUIPMENT_NOT_FOUND":
          case "RULES_NOT_FOUND":
            status = 404;
            break;
          case "MEMBER_TIME_CONFLICT":
          case "EQUIPMENT_TIME_CONFLICT":
          case "DAILY_LIMIT_EXCEEDED":
            status = 409;
            break;
        }

        return reply.code(status).send({
          code: error.code,
          message: error.message,
        });
      }
    },
  );

  app.get<{
    Params: { memberId: string };
  }>(
    "/members/:memberId/reservations",
    async (request, reply) => {
      const organizationId = request.user.organizationId;
      const { memberId } = request.params;

      if (request.user.role !== "admin" && memberId !== request.user.memberId) {
        return reply.code(403).send({ error: "Galima matyti tik savo rezervacijas." });
      }

      const member = findMember(db, organizationId, memberId);

      if (!member) {
        return reply.code(404).send({
          code: "MEMBER_NOT_FOUND",
          message: "Narys nerastas.",
        });
      }

      return listMemberReservations(db, organizationId, memberId);
    },
  );

  app.get<{ Params: { reservationId: string } }>(
    "/reservations/:reservationId",
    async (request, reply) => {
      const { organizationId, memberId } = request.user;
      const reservation = db.prepare(`
        SELECT id, status, equipment_id AS equipmentId, starts_at AS startsAt, ends_at AS endsAt
        FROM reservations WHERE organization_id = ? AND member_id = ? AND id = ?
      `).get(organizationId, memberId, request.params.reservationId);
      return reservation ?? reply.code(404).send({ error: "Rezervacija nerasta." });
    },
  );

  app.post<{ Params: { reservationId: string } }>(
    "/reservations/:reservationId/cancel",
    async (request, reply) => {
      const organizationId = request.user.organizationId;

      const reservation = cancelReservation(
        db,
        organizationId,
        request.user.memberId,
        request.params.reservationId,
      );

      if (!reservation) {
        return reply.code(404).send({
          code: "CANCELLABLE_RESERVATION_NOT_FOUND",
          message: "Atšaukiama rezervacija nerasta.",
        });
      }

      return reservation;
    },
  );
};

export default reservationRoutes;
