import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { ChildProcess } from "node:child_process";

// The server sits idle most of the day: a small young generation and V8's
// size-over-speed mode cut its resting memory by about 190 MB (657 to 464 MB
// measured) with no slower responses. bootstrap.cjs passes them to the API.
const NODE_FLAGS = ["--max-semi-space-size=2", "--optimize-for-size"];

/**
 * The installed app carries its own server: the Next standalone build with
 * the bundled API inside it (the same all-in-one layout as the Docker image),
 * run by Electron's own Node. Data, the auth secret and logs live in the
 * user's profile, so nothing has to be installed or configured by hand.
 */

interface ServerConfig {
  authSecret: string;
}

const readConfig = (file: string): ServerConfig => {
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as ServerConfig;
    if (value.authSecret) return value;
  } catch {
    // First run, or a broken file: make a new one.
  }
  const value = { authSecret: randomBytes(32).toString("hex") };
  writeFileSync(file, JSON.stringify(value, null, 2));
  return value;
};

/** Settings the installer carries (packaging/stage.mjs writes them). */
interface AppConfig {
  trelloApiKey?: string;
}

const readAppConfig = (file: string): AppConfig => {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as AppConfig;
  } catch {
    return {};
  }
};

let child: ChildProcess | null = null;

export const startBundledServer = ({
  resources,
  userData,
  webPort,
  apiPort,
}: {
  resources: string;
  userData: string;
  webPort: number;
  apiPort: number;
}) => {
  if (child) return;
  const root = path.join(resources, "server");
  const bootstrap = path.join(root, "bootstrap.cjs");
  if (!existsSync(bootstrap)) {
    console.error(`The bundled server is missing: ${bootstrap}`);
    return;
  }
  const logs = path.join(userData, "logs");
  const data = path.join(userData, "pgdata");
  mkdirSync(logs, { recursive: true });
  mkdirSync(data, { recursive: true });
  const config = readConfig(path.join(userData, "server.json"));
  const appConfig = readAppConfig(path.join(root, "aurora.json"));
  const base = `http://localhost:${webPort}`;

  const log = createWriteStream(path.join(logs, "server.log"), { flags: "a" });
  log.write(`\n=== ${new Date().toISOString()} starting on ${base} ===\n`);

  child = spawn(process.execPath, [...NODE_FLAGS, bootstrap], {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(webPort),
      API_PORT: String(apiPort),
      API_HOST: "127.0.0.1",
      KAN_EMBEDDED_API: path.join(root, "api", "main.mjs"),
      KAN_MIGRATIONS_FOLDER: path.join(root, "migrations"),
      PGLITE_DATA_DIR: data,
      BETTER_AUTH_SECRET: config.authSecret,
      NEXT_PUBLIC_BASE_URL: base,
      NEXT_PUBLIC_ALLOW_CREDENTIALS: "true",
      NEXT_PUBLIC_DISABLE_EMAIL: "true",
      LOG_LEVEL: "info",
      ...(appConfig.trelloApiKey
        ? { TRELLO_APP_API_KEY: appConfig.trelloApiKey }
        : {}),
    },
  });
  child.stdout?.pipe(log);
  child.stderr?.pipe(log);
  child.once("exit", (code) => {
    log.write(`=== exited with ${code} ===\n`);
    child = null;
  });
};

export const stopBundledServer = () => {
  if (!child?.pid) return;
  // bootstrap.cjs runs the API as its own child: take the whole tree down.
  if (process.platform === "win32")
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
  else child.kill();
  child = null;
};
