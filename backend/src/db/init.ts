import { config } from "../config.js";
import { listTables, openDatabase } from "./database.js";

const db = openDatabase(config.dbPath);
const tables = listTables(db);
const fk = db.prepare("PRAGMA foreign_keys").get() as { foreign_keys: number };
console.log(`Initialized SQLite DB at: ${config.dbPath}`);
console.log(`PRAGMA foreign_keys = ${fk.foreign_keys}`);
console.log(`Tables (${tables.length}): ${tables.join(", ")}`);
db.close();
