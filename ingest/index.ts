import { writeFileSync, statSync } from "fs";
import path from "path";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import { Mutex } from 'async-mutex';
import chokidar from "chokidar";

import { getPaths } from "./md-helpers";
import { updatePaths, updateRoot } from "./updatePaths";
import { getInheritableResources } from "./inheritables";
import { getLoginMails } from "@/ingest/mail";
import { joinedPath, readPublicDir } from "@/ingest/paths";
import { broadcastReload, getDevWebSocketServer } from "@/ingest/devWebSocket";
import { CONFIG } from "@/utils/config";
import { LinkList } from "@/types";

const updateMutex = new Mutex();

const watchForChanges = (
  path: string,
  doUpdate: () => Promise<boolean>,
) => {
  let pending = false;

  const triggerUpdate = async () => {
    if (updateMutex.isLocked()) {
      pending = true;
      return;
    }

    await updateMutex.runExclusive(async () => {
      do {
        pending = false;
        await doUpdate();
        broadcastReload();
      } while (pending);
    });
  };

  console.log(`Waiting for changes in ${path}...`);
  chokidar.watch(path, {
    persistent: true,
    ignoreInitial: true,
  }).on('all', triggerUpdate);
}

export async function updateDb(
  prefix: string,
  check=false,
  force=false,
  linksFile="",
  dev=false
) {
  const db = await open({
    filename: path.resolve(CONFIG.dbPath, "notes.sqlite"),
    driver: sqlite3.Database,
  });
  await db.exec("PRAGMA foreign_keys = ON");
  const { migrate } = await import("../utils/migrateDb.mjs");
  await migrate(db);
  let anyErrors = false;

  const links: LinkList | null = linksFile ? {} : null;
  const prefixes = prefix ? [prefix]
    : readPublicDir()
      .filter((entry) =>
        !CONFIG.ignorePrefixes.includes(entry)
        && statSync(joinedPath(entry)).isDirectory()
      );
  for(const prefix of prefixes) {
    if (prefix === "/") {
      continue;
    }
    let prevBuild = new Date(process.env.NEXT_PUBLIC_DEVELOPMENT && !force &&
      (await db.get(
        `SELECT MAX(timestamp) as time, path FROM builds WHERE path = ?`,
        [prefix])
      )?.time
      || 0);
    let buildId: number | null | "new" = check ? null : "new";

    const paths: [string[], boolean][] = getPaths([prefix]);
    if (paths.length === 0) {
      continue;
    }

    const bookPaths = paths.filter(([, isBook]) => isBook).map(([path]) => path);
    const collectionPaths = paths.filter(([, isBook]) => !isBook).map(([path]) => path);
    const resourcePaths = getInheritableResources(prefix);
    const mailPaths = getLoginMails(prefix);

    const doUpdate = async () => {
      let res: number | boolean = false;
      try {
        res = await updatePaths(bookPaths, collectionPaths, resourcePaths, mailPaths, db, buildId, prevBuild, prefix, links);
      } catch (e) {
        console.error(`Error updating ${prefix}:`, e);
        await db.exec("ROLLBACK").catch(() => {});
        return false;
      }
      if (res !== false) {
        prevBuild = new Date();
      }
      if (typeof res === "number") {
        buildId = res;
      }
      return res !== false;
    }

    anyErrors = anyErrors || !await doUpdate();

    if (dev) {
      getDevWebSocketServer();
      watchForChanges(joinedPath(prefix), doUpdate);
    }
  }

  if ((!prefix || prefixes.includes("/")) && !check) {
    await updateRoot(db);
  }

  if (links) {
    writeFileSync(
      linksFile,
      Object.entries(links)
        .map(([url, dirs]) => [url, Array.from(dirs)] as [string, string[]])
        .sort(([, a], [, b]) => a[0].localeCompare(b[0]))
        .map(([url, dirs]) => `${url} <= ${dirs.join(", ")}`).join("\n")
    );
  }

  if (anyErrors) {
    process.exit(1);
  }
}
