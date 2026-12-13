import os from "node:os";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, getDb } from "./db/database.js";

const db = getDb();
const app = createApp(db);

const server = app.listen(config.port, "0.0.0.0", () => {
  console.log(`DormKKU backend listening on http://localhost:${config.port}`);
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const n of nets ?? []) {
      if (n.family === "IPv4" && !n.internal) {
        console.log(`  LAN: http://${n.address}:${config.port}`);
      }
    }
  }
});

function shutdown(signal: string) {
  console.log(`\nReceived ${signal}, shutting down...`);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
