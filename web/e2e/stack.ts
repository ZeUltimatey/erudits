import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, openSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const run = (command: string, args: string[], options = {}) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...options }).trim();

const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => done(port));
    });
  });

const until = async (what: string, check: () => unknown) => {
  for (let i = 0; i < 90; i++) {
    try {
      if (await check()) return;
    } catch {
      // Not ready yet.
    }
    await sleep(500);
  }
  throw new Error(`${what} did not start`);
};

const TYPES: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png" };

export default async () => {
  const web = resolve("."), folder = mkdtempSync(join(tmpdir(), "erudits-e2e-")), api = join(folder, "api"), dist = join(folder, "dist");
  const [dbPort, wsPort, apiPort] = [await freePort(), await freePort(), await freePort()];
  const containers: string[] = [];
  const stops: (() => void)[] = [];
  const stop = () => {
    stops.forEach((end) => end());
    if (containers.length) run("docker", ["rm", "-f", "-v", ...containers]);
    rmSync(folder, { recursive: true, force: true });
  };

  try {
    containers.push(run("docker", ["run", "-d", "--tmpfs", "/var/lib/mysql", "-e", "MYSQL_ROOT_PASSWORD=test", "-e", "MYSQL_DATABASE=erudits", "-p", `127.0.0.1:${dbPort}:3306`, "mysql:8.0"]));
    containers.push(run("docker", ["run", "-d", "-e", "SOKETI_DEFAULT_APP_ID=test", "-e", "SOKETI_DEFAULT_APP_KEY=test-key", "-e", "SOKETI_DEFAULT_APP_SECRET=test-secret", "-p", `127.0.0.1:${wsPort}:6001`, "quay.io/soketi/soketi:1.4-16-debian"]));

    // The page, built for these addresses.
    const site = createServer((request, response) => {
      const path = join(dist, decodeURI(request.url!.split("?")[0]).replace(/\.\./g, ""));
      const file = existsSync(path) && statSync(path).isFile() ? path : join(dist, "index.html");
      response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
      createReadStream(file).pipe(response);
    });
    await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
    stops.push(() => site.close());
    const WEB = `http://127.0.0.1:${(site.address() as AddressInfo).port}`, API = `http://127.0.0.1:${apiPort}`;
    run("npx", ["vite", "build", "--outDir", dist], {
      cwd: web,
      env: {
        ...process.env, VITE_API_URL: `${API}/api`, VITE_BASE_URL: WEB, VITE_BASE_IMG_URL: `${API}/api`, VITE_API_IMG_URL: API,
        VITE_APP_ID: "test", VITE_APP_KEY: "test-key", VITE_APP_HOST: "127.0.0.1", VITE_APP_PORT: String(wsPort), VITE_APP_CLUSTER: "mt1", VITE_APP_SCHEME: "http",
      },
    });

    // A copy of the API, so uploads and settings of the real one stay untouched.
    run("rsync", ["-a", "--exclude", ".env", "--exclude", "storage/logs/*", "--exclude", "storage/app/images", "--exclude", "bootstrap/cache/*.php", `${web}/../api/`, api]);
    writeFileSync(join(api, ".env"), Object.entries({
      APP_NAME: "Erudits", APP_ENV: "local", APP_DEBUG: "false", APP_KEY: `base64:${Buffer.alloc(32, 7).toString("base64")}`, APP_URL: API, FRONTEND_URL: WEB,
      LOG_CHANNEL: "single", DB_CONNECTION: "mysql", DB_HOST: "127.0.0.1", DB_PORT: dbPort, DB_DATABASE: "erudits", DB_USERNAME: "root", DB_PASSWORD: "test", DB_ROOT_PASSWORD: "test",
      CACHE_DRIVER: "file", FILESYSTEM_DISK: "local", QUEUE_CONNECTION: "sync", SESSION_DRIVER: "file",
      BROADCAST_DRIVER: "pusher", PUSHER_APP_ID: "test", PUSHER_APP_KEY: "test-key", PUSHER_APP_SECRET: "test-secret", PUSHER_HOST: "127.0.0.1", PUSHER_PORT: wsPort, PUSHER_SCHEME: "http", PUSHER_APP_CLUSTER: "mt1",
    }).map(([key, value]) => `${key}=${value}`).join("\n"));
    const artisan = (...args: string[]) => run("php", ["artisan", ...args], { cwd: api });
    await until("The database", () => run("docker", ["exec", containers[0], "mysql", "-h127.0.0.1", "-uroot", "-ptest", "-e", "select 1", "erudits"]));
    artisan("package:discover");
    artisan("migrate", "--force");
    const token = artisan("tinker", "--execute", `$u = new App\\Models\\User; $u->forceFill(["email" => "host@example.test", "password" => "x"])->save(); echo $u->createToken("t")->plainTextToken;`);

    const log = openSync(join(folder, "php.log"), "a");
    const php = spawn("php", ["-d", "upload_max_filesize=82M", "-d", "post_max_size=84M", "-S", `127.0.0.1:${apiPort}`, "../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"], {
      cwd: join(api, "public"), env: { ...process.env, PHP_CLI_SERVER_WORKERS: "8" }, stdio: ["ignore", log, log], detached: true,
    });
    stops.push(() => process.kill(-php.pid!));
    await until("The API", async () => (await fetch(`${API}/api/version`)).ok);
    await until("The live-update server", async () => (await fetch(`http://127.0.0.1:${wsPort}/ready`)).ok);

    Object.assign(process.env, { E2E_WEB: WEB, E2E_API: API, E2E_TOKEN: token, E2E_FOLDER: api, E2E_WS: String(wsPort) });
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
};
