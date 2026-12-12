import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';

const PORT = process.env.PORT || '3020';
const BASE_URL = `http://localhost:${PORT}/`;

/* Server startup and cleanup */

const server = spawn('yarn', ['start'], {
  stdio: 'ignore',
  detached: process.platform !== 'win32',
  shell: process.platform === 'win32',
});


const cleanup = () => {
  if (server.pid) {
    if (process.platform !== 'win32') {
      try {
        process.kill(-server.pid, 'SIGTERM');
      } catch {}
    } else {
      spawn('taskkill', ['/pid', server.pid, '/T', '/F']);
    }
  }
};

process.on('exit', cleanup);
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});
process.on('SIGTERM', () => {
  cleanup();
  process.exit(143);
});

const waitForServer = async () => {
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) return;
    } catch {}

    await new Promise(resolve => setTimeout(resolve, 500));
  }

  throw new Error(`Server did not start at ${BASE_URL}`);
};



const baseUrl = `http://localhost:${PORT}/`;

const CONCURRENCY = 10;
const TIMEOUT = 3000;
const CACHE_DAYS = 7;

const readAll = async () => {
  let data = '';
  for await (const chunk of process.stdin) data += chunk;
  return data;
};

const database = new DatabaseSync('link-status.sqlite');

database.exec(`
  CREATE TABLE IF NOT EXISTS link_status (
    url TEXT PRIMARY KEY,
    status INTEGER,
    last_checked TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`);

const cachedUrls = new Set(
  database.prepare(`
    SELECT url FROM link_status
    WHERE status = 200
      AND last_checked > datetime('now', '-${CACHE_DAYS} days')
  `).all().map(row => row.url)
);

const saveStatus = database.prepare(`
  INSERT INTO link_status (url, status, last_checked)
  VALUES (?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(url) DO UPDATE SET
    status = excluded.status,
    last_checked = CURRENT_TIMESTAMP
`);

const main = async () => {
  const urls = Object.fromEntries(
    (await readAll())
      .split('\n')
      .filter((line) => line.includes(' <= '))
      .map((line) => line.split(" <= "))
  );

  const results = {};

  // Normalize URLs and remove fragments.
  const urlsToCheck = [];

  for (const rawUrl of Object.keys(urls)) {
    let url;
    try {
      url = new URL(rawUrl, baseUrl);
    } catch {
      results[rawUrl] = ['MALFORMED URL', false, 'input'];
      continue;
    }

    if (!['http:', 'https:'].includes(url.protocol)) {
      results[rawUrl] = ['INVALID PROTOCOL', false, 'input'];
      continue;
    }

    url.hash = '';
    const normalized = url.href;

    if (!normalized.startsWith(baseUrl) && cachedUrls.has(normalized)) {
      results[normalized] = [200, true, 'cache'];
    } else {
      urlsToCheck.push([normalized, rawUrl]);
    }
  }

  const probe = async (url, rawUrl) => {
    const fetchArgs = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LinkChecker/1.0)',
        'Accept': 'text/html,application/xhtml+xml,*/*',
      },
      signal: AbortSignal.timeout(TIMEOUT),
      redirect: 'follow',
    };

    try {
      let response = await fetch(url, {
        method: 'HEAD',
        ...fetchArgs
      });

      // Some servers don't support HEAD.
      if (response.status === 405 || response.status === 501) {
        response = await fetch(url, {
          method: 'GET',
          ...fetchArgs
        });

        await response.body?.cancel();
      }

      const status = response.status;
      const ok = response.ok;

      results[rawUrl] = [status, ok, 'input'];


      saveStatus.run(url, status);

    } catch (err) {
      results[rawUrl] = [
        err.message ? err.message.split('\n')[0] : 'Unknown Error',
        false,
        'input',
      ];
    }
  };

  let urlPtr = 0;
  const worker = async () => {
    while (urlPtr < urlsToCheck.length) {
      const [url, rawUrl] = urlsToCheck[urlPtr++];
      await probe(url, rawUrl);
    }
  };

  await waitForServer();

  await Promise.all(
    Array.from(
      { length: Math.min(CONCURRENCY, urlsToCheck.length) },
      worker
    )
  );

  const brokenLinks = Object.values(results).filter(([, ok]) => !ok);

  const nChecked = Object.keys(results).length;
  const nCached = Object.values(results).filter(([, , source]) => source === 'cache').length;

  const bold = "\x1b[1m";
  const reset = "\x1b[0m";
  const green = "\x1b[32m";
  const red = "\x1b[31m";

  if (brokenLinks.length === 0) {
    console.log(`\n${green}${bold}All links are valid.\n${reset}`);
  } else {
    console.log(`\n${red}${bold}Found ${brokenLinks.length} broken links.\n${reset}`);
    console.log(Object.entries(results)
      .filter(([, [, ok]]) => !ok)
      .map(([url, [status,, source]]) =>
        `(${status}) ${bold}${url}${reset} (from ${urls[url]})`
      )
      .join('\n'));
  }
  console.log(`\nChecked ${nChecked - nCached} links (${nCached} were already cached)`);

  database.close();
};

try {
  await main();
} catch (err) {
  console.error('Error during link checking:', err);
  process.exitCode = 1;
}
finally {
  cleanup();
}
