import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function openDatabase(path = process.env.DB_PATH ?? "data/app.sqlite") {
  mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path);

  db.exec("PRAGMA foreign_keys = ON");

  return db;
}
