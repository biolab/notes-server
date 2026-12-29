import path from "node:path";
import { CONFIG } from "@/utils/config";
import { migrate } from "@/utils/migrateDb.mjs";
import { Database } from "@/utils/sqlite";

let db: Database;

if (!(process.env.NEXT_PHASE === 'phase-production-build' || process.env.CI)) {
  db = new Database(path.resolve(CONFIG.dbPath, "notes.sqlite"));
  await migrate(db);
} else {
  db = {} as unknown as Database;
}

export default db;
