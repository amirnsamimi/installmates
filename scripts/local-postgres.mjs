import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const password = randomBytes(24).toString("hex");
const db = new EmbeddedPostgres({
  databaseDir: await mkdtemp(join(tmpdir(), "ghest-pg-")),
  port: 5499,
  user: "tester",
  password,
  persistent: false,
  autoRehydrateSymlinks: true,
  postgresFlags: ["-c", "unix_socket_directories="],
  onLog: () => {},
});
await db.initialise();
await db.start();
process.on("SIGTERM", async () => {
  await db.stop();
  process.exit();
});
process.on("SIGINT", async () => {
  await db.stop();
  process.exit();
});
process.env.DATABASE_URL =
  "postgresql://tester:" + password + "@127.0.0.1:5499/postgres";
console.log("Local PostgreSQL running for verification");
await import("../dev.mjs");
