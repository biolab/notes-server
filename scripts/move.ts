import path from "path";
import { CONFIG } from "@/utils/config";
import { Database } from "@/utils/sqlite";

if (process.argv.length != 4) {
  console.error("Usage: node move-book.js <from> <to>");
  process.exit(1);
}

const [, , from, to] = process.argv;
let updated = false;

const db = new Database(path.resolve(CONFIG.dbPath, "notes.sqlite"));

for (const table of ["books", "collections", "chapters", "inheritables"]) {
  const result = await db.run(
    `UPDATE ${table}
     SET path = ? || substr(path, ?)
     WHERE path = ? OR path LIKE ?`,
    [to, from.length + 1, from, from + "/%"]);
  if (result.changes) {
    console.log(`Updated ${result.changes} entries in table "${table}".`);
    updated = true;
  }
}
if (!updated) {
  console.log(`No entries found with path starting with "${from}".`);
}
