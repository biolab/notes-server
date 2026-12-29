import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";

type DbValue = SQLInputValue | boolean | undefined;
type DbArgs = DbValue[] | [DbValue[]];  // separate arguments or a single array

const toSqlValues = (args: DbArgs): SQLInputValue[] =>
  (Array.isArray(args[0]) ? args[0] : args as DbValue[])
    .map((value) => typeof value === "boolean" ? Number(value) : value ?? null);

export class Database {
  private readonly database: DatabaseSync;

  constructor(filename: string, { foreignKeys = true } = {}) {
    this.database = new DatabaseSync(filename, {
      enableForeignKeyConstraints: foreignKeys,
      enableDoubleQuotedStringLiterals: true,
      timeout: 1000,
    });
  }

  private execute<T>(
    query: string,
    args: DbArgs,
    func: (statement: StatementSync, params: SQLInputValue[]) => T
  ): T {
    try {
      return func(this.database.prepare(query), toSqlValues(args));
    } catch (err) {
      // Parameters may include access tokens and emails: keep them out of production logs
      if (process.env.NODE_ENV !== "production") {
        console.error("🚨 SQL error:", err instanceof Error ? err.message : err,
          "\nQuery:", query, "\nParams:", ...args);
      }
      throw err;
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get<T = any>(query: string, ...args: DbArgs): T | undefined {
    const row = this.execute(query, args, (stmt, params) => stmt.get(...params));
    return row && {...row} as T;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  all<T = any>(query: string, ...args: DbArgs): T[] {
    return this.execute(query, args, (stmt, params) => stmt.all(...params))
      .map((row) => ({...row}) as T);
  }

  run(query: string, ...args: DbArgs) {
    const { changes, lastInsertRowid } =
      this.execute(query, args, (stmt, params) => stmt.run(...params));
    return { changes: Number(changes), lastID: Number(lastInsertRowid) };
  }

  exec(query: string) {
    try {
      this.database.exec(query);
    } catch (err) {
      console.error("🚨 SQL error:", err instanceof Error ? err.message : err, "\nQuery:", query);
      throw err;
    }
  }

  close() {
    this.database.close();
  }
}
