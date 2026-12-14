import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { openDatabase } from "../src/db/database.js";
import { seedDatabase } from "../src/db/seed.js";

function login(username: string, password = "demo123") {
  return { authorization: "Basic " + Buffer.from(username + ":" + password).toString("base64") };
}

const a = login("club-a-member");
const b = login("club-b-member");
const admin = login("club-a-admin");
const payload = {
  memberId: "member-1",
  equipmentId: "equipment-1",
  startsAt: new Date(Date.now() + 86400000).toISOString(),
  durationMinutes: 20,
};

describe("Klubų duomenys ir teisės", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    const db = openDatabase(":memory:");

    const schema = readFileSync(
      new URL("../src/db/schema.sql", import.meta.url),
      "utf8",
    );

    db.exec(schema);
    seedDatabase(db);

    app = buildApp(db);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it.each(["club-a", "club-b"])(
    "%s gauna tik savo treniruoklius",
    async (organizationId) => {
      const response = await app.inject({
        method: "GET",
        url: "/equipment",
        headers: {
          ...login(organizationId + "-member"),
          "x-organization-id": "unknown",
        },
      });

      const equipment = response.json<Array<{ organization_id: string }>>();

      expect(response.statusCode).toBe(200);
      expect(equipment).toHaveLength(2);

      for (const item of equipment) {
        expect(item.organization_id).toBe(organizationId);
      }
    },
  );

  it("vien klubo antraštės nepakanka", async () => {
    const response = await app.inject({ url: "/equipment", headers: { "x-organization-id": "club-a" } });
    expect(response.statusCode).toBe(401);
  });

  it("atmeta klaidingą slaptažodį", async () => {
    const response = await app.inject({ url: "/me", headers: login("club-a-member", "blogas") });
    expect(response.statusCode).toBe(401);
  });

  it("svetimos rezervacijos negalima skaityti ar atšaukti", async () => {
    const created = await app.inject({ method: "POST", url: "/reservations", headers: b, payload });
    expect(created.statusCode).toBe(201);
    const url = "/reservations/" + created.json().id;
    const headers = { ...a, "x-organization-id": "club-b" };
    expect((await app.inject({ url, headers })).statusCode).toBe(404);
    const cancel = { method: "POST" as const, url: url + "/cancel" };
    expect((await app.inject({ ...cancel, headers })).statusCode).toBe(404);
    expect((await app.inject({ url, headers: b })).json().status).toBe("CONFIRMED");
    expect((await app.inject({ ...cancel, headers: b })).json().status).toBe("CANCELLED");
  });

  it("narys negali veikti kito nario vardu", async () => {
    const url = "/members/member-2/reservations";
    expect((await app.inject({ url, headers: a })).statusCode).toBe(403);
    const response = await app.inject({
      method: "POST", url: "/reservations", headers: a,
      payload: { ...payload, memberId: "member-2" },
    });
    expect(response.statusCode).toBe(403);
    expect((await app.inject({ url, headers: admin })).json()).toEqual([]);
  });

  it("tik administratorius gali pakeisti savo klubo maksimumą", async () => {
    const rule = { method: "PATCH" as const, url: "/rules", payload: { maxDurationMinutes: 45 } };
    const booking = { method: "POST" as const, url: "/reservations", payload: { ...payload, durationMinutes: 40 } };
    expect((await app.inject({ ...rule, headers: a })).statusCode).toBe(403);
    expect((await app.inject({ ...booking, headers: a })).statusCode).toBe(422);
    expect((await app.inject({ ...rule, headers: admin })).statusCode).toBe(200);
    expect((await app.inject({ ...booking, headers: a })).statusCode).toBe(201);
    expect((await app.inject({ ...booking, headers: b })).json().code).toBe("INVALID_DURATION");
  });
});
