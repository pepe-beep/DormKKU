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
  const cols = new Set(
    (db.prepare("PRAGMA table_info(dorms)").all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!cols.has("images_json")) db.exec("ALTER TABLE dorms ADD COLUMN images_json TEXT NOT NULL DEFAULT '[]';");
  if (!cols.has("description")) db.exec("ALTER TABLE dorms ADD COLUMN description TEXT NOT NULL DEFAULT '';");
  if (!cols.has("extra_json")) db.exec("ALTER TABLE dorms ADD COLUMN extra_json TEXT NOT NULL DEFAULT '{}';");
  if (!cols.has("rooms_json")) db.exec("ALTER TABLE dorms ADD COLUMN rooms_json TEXT NOT NULL DEFAULT '[]';");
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
    db.exec("PRAGMA busy_timeout = 5000;");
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
