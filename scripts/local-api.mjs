import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(scriptsDir, "..");
const apiDir = path.join(workspaceRoot, "artifacts", "api-server");

try {
  const envFile = await readFile(path.join(workspaceRoot, ".env"), "utf8");
  Object.assign(process.env, parseEnv(envFile));
  process.env.NODE_ENV = "development";
} catch (error) {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "ENOENT"
  ) {
    throw new Error(
      "Local .env file is required. Copy .env.example to .env first.",
      {
        cause: error,
      },
    );
  }
  throw error;
}

process.env.LOCAL_DB_PATH = path.resolve(
  workspaceRoot,
  process.env.LOCAL_DB_PATH ??
    path.join(".local-storage", "ttu-transcripts.sqlite"),
);
await mkdir(path.dirname(process.env.LOCAL_DB_PATH), { recursive: true });

const packageManagerArgs = ["--filter", "@workspace/db", "run", "push"];
const schemaPush =
  process.platform === "win32" && process.env.npm_execpath
    ? spawnSync(process.env.npm_execpath, packageManagerArgs, {
        cwd: workspaceRoot,
        env: process.env,
        stdio: "inherit",
      })
    : spawnSync(
        process.platform === "win32"
          ? (process.env.ComSpec ?? "cmd.exe")
          : "pnpm",
        process.platform === "win32"
          ? ["/d", "/s", "/c", "pnpm.cmd --filter @workspace/db run push"]
          : packageManagerArgs,
        {
          cwd: workspaceRoot,
          env: process.env,
          stdio: "inherit",
        },
      );
if (schemaPush.error) throw schemaPush.error;
if (schemaPush.status !== 0) process.exit(schemaPush.status ?? 1);

const build = spawnSync(process.execPath, ["./build.mjs"], {
  cwd: apiDir,
  env: process.env,
  stdio: "inherit",
});
if (build.error) throw build.error;
if (build.status !== 0) process.exit(build.status ?? 1);

const server = spawn(
  process.execPath,
  ["--enable-source-maps", "./dist/index.mjs"],
  { cwd: apiDir, env: process.env, stdio: "inherit" },
);
server.on("error", (error) => {
  console.error("Failed to start local API server:", error);
  process.exitCode = 1;
});
server.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code ?? 1;
});
