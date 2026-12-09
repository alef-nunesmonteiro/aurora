/**
 * Puts the server the installed app runs into apps/desktop/.stage/server, in
 * the all-in-one layout bootstrap.cjs expects (see apps/web/Dockerfile, aio):
 *
 *   server/bootstrap.cjs         starts the API, then the web server
 *   server/apps/web/server.js    Next standalone, with its static files
 *   server/api/main.mjs          the API in one file (build.mjs --desktop)
 *   server/api/node_modules/@electric-sql/pglite   the embedded database
 *   server/migrations/           the database migrations
 *
 * Run after building the web (NEXT_DIST_DIR=.next-desktop, standalone) and
 * the API (build.mjs --desktop); build-installer.ps1 does all of it.
 */
import {
  cpSync,
  existsSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");
const web = path.join(root, "apps", "web");
const dist = path.join(web, ".next-desktop");
const out = path.join(root, "apps", "desktop", ".stage", "server");

const need = (file) => {
  if (!existsSync(file)) {
    console.error(`Missing ${path.relative(root, file)}: build it first.`);
    process.exit(1);
  }
  return file;
};

rmSync(out, { recursive: true, force: true });

// Next standalone: server.js, its traced node_modules, then what it doesn't copy.
cpSync(need(path.join(dist, "standalone")), out, {
  recursive: true,
  dereference: true,
});
cpSync(
  need(path.join(dist, "static")),
  path.join(out, "apps", "web", ".next-desktop", "static"),
  { recursive: true },
);
cpSync(path.join(web, "public"), path.join(out, "apps", "web", "public"), {
  recursive: true,
});
cpSync(path.join(web, "bootstrap.cjs"), path.join(out, "bootstrap.cjs"));

// The API and the database it embeds.
cpSync(
  need(path.join(root, "apps", "api", "dist", "desktop", "main.mjs")),
  path.join(out, "api", "main.mjs"),
);
cpSync(
  realpathSync(path.join(root, "node_modules", "@electric-sql", "pglite")),
  path.join(out, "api", "node_modules", "@electric-sql", "pglite"),
  { recursive: true, dereference: true },
);
cpSync(
  path.join(root, "packages", "db", "migrations"),
  path.join(out, "migrations"),
  { recursive: true },
);

// Settings every installed copy shares, from the build's environment, so they
// live in the installer and never in the repository. The Trello key is the
// public app key of Trello's token flow (no secret is used).
writeFileSync(
  path.join(out, "aurora.json"),
  JSON.stringify(
    { trelloApiKey: process.env.TRELLO_APP_API_KEY || undefined },
    null,
    2,
  ),
);
if (!process.env.TRELLO_APP_API_KEY)
  console.warn(
    "TRELLO_APP_API_KEY is not set: the installed app can't import from Trello.",
  );

// Never ship an env file: the app writes its own settings on first run.
const dropEnvFiles = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") dropEnvFiles(file);
    } else if (/^\.env/.test(entry.name)) rmSync(file);
  }
};
dropEnvFiles(out);

console.log(`Staged the server in ${path.relative(root, out)}`);
