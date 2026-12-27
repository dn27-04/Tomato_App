#!/usr/bin/env node
/**
 * Starts the local Tomato stack:
 *   0. local infrastructure helper: one shared MongoDB + Redis (when not configured)
 *   1. backend API (Express + Socket.IO) on :5000
 *   2. dispatch worker (BullMQ) as a separate process
 *   3. frontend (Vite) on :3000, proxying /api, /docs and /socket.io to the API
 *
 * When MONGO_URI / REDIS_URL are not set, backend/scripts/localServices.js starts
 * one persistent local MongoDB and Redis and this launcher passes both URLs to
 * the API and the worker, so they never compete for the same data directory.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const READY_PREFIX = "__TOMATO_LOCAL_READY__";

if (!existsSync(path.join(root, "backend", "node_modules"))) {
  console.error("Missing backend dependencies. Run: npm run install:all");
  process.exit(1);
}
if (!existsSync(path.join(root, "frontend", "node_modules"))) {
  console.error("Missing frontend dependencies. Run: npm run install:all");
  process.exit(1);
}

const children = [];
let helper = null;
let stopping = false;

function killTree(child, signal = "SIGTERM") {
  if (!child || child.killed || child.exitCode !== null) return;
  try {
    if (process.platform !== "win32") process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // process already gone
    }
  }
}

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) killTree(child);
  killTree(helper);
  setTimeout(() => process.exit(code), 1200);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

function startLocalServices() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(root, "backend", "scripts", "localServices.js")],
      {
        cwd: root,
        env: { ...process.env, FORCE_COLOR: "0" },
        stdio: ["ignore", "pipe", "pipe"],
        detached: process.platform !== "win32",
      },
    );
    helper = child;
    let buffer = "";
    let ready = false;
    const timer = setTimeout(() => {
      if (ready) return;
      killTree(child);
      reject(
        new Error("Local MongoDB/Redis did not start within 120 seconds."),
      );
    }, 120000);

    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const raw of lines) {
        const line = raw.replace(/\x1b\[[0-9;]*m/g, "").trimEnd();
        if (!line) continue;
        if (line.startsWith(READY_PREFIX)) {
          try {
            const info = JSON.parse(line.slice(READY_PREFIX.length));
            ready = true;
            clearTimeout(timer);
            resolve(info);
          } catch (error) {
            clearTimeout(timer);
            reject(
              new Error(
                `Could not parse local services info: ${error.message}`,
              ),
            );
          }
        } else {
          console.log(`\x1b[34m[local]\x1b[0m ${line}`);
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      for (const line of chunk.toString().split("\n")) {
        if (line.trim()) console.error(`\x1b[34m[local]\x1b[0m ${line}`);
      }
    });
    child.on("exit", (code, signal) => {
      if (!ready) {
        clearTimeout(timer);
        reject(
          new Error(
            `Local services helper exited before ready (code ${code ?? signal}). Another MongoDB may be using .data/mongo.`,
          ),
        );
      } else if (!stopping) {
        console.error(
          `\x1b[31m[local]\x1b[0m services stopped unexpectedly (code ${code ?? signal})`,
        );
        stop(1);
      }
    });
  });
}

function run(label, color, folder, args, childEnv) {
  // Start Node directly: spawning npm.cmd without a shell fails on Windows (EINVAL).
  const child = spawn(process.execPath, args, {
    cwd: path.join(root, folder),
    env: { ...childEnv, FORCE_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  const tag = `\x1b[${color}m[${label}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buffer = "";
    stream.on("data", (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) out.write(tag + line + "\n");
    });
    stream.on("end", () => {
      if (buffer) out.write(tag + buffer + "\n");
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on("exit", (code) => {
    if (code && code !== 0) console.error(`${tag}exited with code ${code}`);
    stop(code || 0);
  });
  children.push(child);
}

async function main() {
  const local = await startLocalServices();
  const childEnv = {
    ...process.env,
    FORCE_COLOR: "0",
    MONGO_URI: local.mongoUri || process.env.MONGO_URI || "",
    REDIS_URL: local.redisUrl || process.env.REDIS_URL || "",
  };
  console.log(
    "\x1b[34m[local]\x1b[0m MongoDB and Redis are ready. Starting API, worker and web...",
  );
  run("api", "31", "backend", ["server.js"], childEnv);
  run("worker", "35", "backend", ["workers/dispatchWorker.js"], childEnv);
  run(
    "web",
    "36",
    "frontend",
    ["node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "3000"],
    childEnv,
  );
}

main().catch((error) => {
  console.error(`[dev] ${error.message}`);
  stop(1);
});
