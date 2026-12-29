import db from "@/utils/db";

export const getRedirections = () =>
  db.all<{path: string, target: string}>(
    "SELECT path, target FROM redirections ORDER BY LENGTH(path) DESC"
  ).map(({path, target}): [string, string] => [path, target]);
