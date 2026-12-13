import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { BACKEND_ROOT, config } from "../config.js";

let singletonDb: DatabaseSync | null = null;

function resolveSchemaPath(): string {
  const localUrl = new URL("./schema.sql", import.meta.url);
  const localPath = fileURLToPath(localUrl);
  if (fs.existsSync(localPath)) {
    return localPath;
  }
  return path.resolve(BACKEND_ROOT, "src", "db", "schema.sql");
}

export function initSchema(db: DatabaseSync): void {
  const schemaSql = fs.readFileSync(resolveSchemaPath(), "utf8");
  db.exec(schemaSql);
}

export function openDatabase(dbPath: string = config.dbPath): DatabaseSync {
  const isMemory = dbPath === ":memory:";
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (!isMemory) {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  initSchema(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!singletonDb) {
    singletonDb = openDatabase(config.dbPath);
  }
  return singletonDb;
}

export function closeDb(): void {
  if (singletonDb) {
    singletonDb.close();
    singletonDb = null;
  }
}

export function listTables(db: DatabaseSync): string[] {
  const rows = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all() as Array<{ name: string }>;
  return rows.map((r) => r.name);
}
