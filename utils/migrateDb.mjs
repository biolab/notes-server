/* This is not TypeScript because it is imported as a module in JS */

import path from "node:path";
import fs from "fs";
import { fileURLToPath } from "node:url";

export const migrate = (db) => {
  const filename = fileURLToPath(import.meta.url);
  const dirname = path.dirname(filename);
  const migrationsDir = path.resolve(dirname, "db-migrations");

  if (!fs.existsSync(migrationsDir)) {
    console.warn(`Migrations directory not found at ${migrationsDir}`);
    return;
  }
  const migrationFiles = fs.readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const { user_version } = db.get(`PRAGMA user_version`);
  migrationFiles.forEach((file) => {
    const version = parseInt(file.split("-")[0]);
    if (version > user_version) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
      db.exec("BEGIN TRANSACTION");
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${version}`);
      db.exec("COMMIT");
      console.log("Applied migration:", file);
    }
  });
}
