"use strict";

const { execFileSync, spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { existsSync, readdirSync } = require("node:fs");
const { createServer } = require("node:net");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const project = "luxstay-e2e-" + randomUUID();

function compose(args, options = {}) {
  return execFileSync("docker", ["compose", "--project-name", project, "--file", "compose.yml", ...args], {
    cwd: __dirname, encoding: "utf8", ...options,
  });
}

async function loopbackPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return String(port);
}

function dockerPort(service, port) {
  const binding = compose(["port", service, port]).trim();
  const match = /^127\.0\.0\.1:(\d+)$/.exec(binding);
  if (!match) throw new Error(`Unexpected port binding for ${service}: ${binding}`);
  return match[1];
}

function runPlaywright(env) {
  const child = spawn(process.execPath, [
    require.resolve("@playwright/test/cli"), "test", "--config", "tests/e2e/playwright.config.cjs",
    ...process.argv.slice(2),
  ], { cwd: root, env: { ...process.env, ...env }, stdio: "inherit" });
  const interrupt = () => child.kill("SIGINT");
  const terminate = () => child.kill("SIGTERM");
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", terminate);
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  }).finally(() => {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", terminate);
  });
}

async function main() {
  const target = path.join(root, "backend", "target");
  const jar = existsSync(target) && readdirSync(target).find(name => /^hotel-booking-system-[\w.-]+\.jar$/.test(name));
  if (!jar) throw new Error("Build the backend first with mvn --batch-mode -f backend/pom.xml package -DskipTests.");
  if (!existsSync(path.join(root, "frontend", "node_modules", "next", "package.json"))) {
    throw new Error("Install frontend dependencies first with npm --prefix frontend ci.");
  }

  try {
    compose(["up", "--detach", "--wait", "--wait-timeout", "60"], { stdio: "inherit" });
    const backendPort = await loopbackPort();
    const frontendPort = await loopbackPort();
    process.exitCode = await runPlaywright({
      LUXSTAY_E2E_PROJECT: project,
      LUXSTAY_E2E_JAR: jar,
      LUXSTAY_E2E_DB_PORT: dockerPort("postgres", "5432"),
      LUXSTAY_E2E_REDIS_PORT: dockerPort("redis", "6379"),
      LUXSTAY_E2E_BACKEND_PORT: backendPort,
      LUXSTAY_E2E_FRONTEND_PORT: frontendPort,
    });
  } finally {
    compose(["down", "--volumes", "--remove-orphans"], { stdio: "inherit" });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
