import db from "@/utils/db";

let redirections: [string, string][] | null = null;

export function loadRedirections() {
  redirections = db.all(
    "SELECT path, target FROM redirections ORDER BY LENGTH(path) DESC"
  ).map(({path, target}) => [path, target] as [string, string]);
}

export const getRedirections = () => {
  if (!redirections) {
    loadRedirections();
  }
  return redirections!;
}
