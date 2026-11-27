"use strict";
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const rawArgs = process.argv.slice(2);
const withDocker = rawArgs.includes("--with-docker");
const isDev = rawArgs.includes("--dev");
const electronArgs = rawArgs.filter((arg) => arg !== "--with-docker");

function readRootEnv(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (value.length >= 2 && value[0] === value[value.length - 1] && (value[0] === '"' || value[0] === "'")) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function runStep(command, args, cwd, label) {
  const res = spawnSync(command, args, { cwd, stdio: "inherit", windowsHide: false });
  if (res.error) {
    console.error(`${label} thất bại: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function ensureRuntimeBuild() {
  if (isDev || fs.existsSync(path.join(root, "runtime", "server.js"))) return;
  console.log("Chưa có bản build giao diện (runtime/). Đang tự động build frontend...");
  const frontendDir = path.join(root, "frontend");
  const nextBin = path.join(frontendDir, "node_modules", "next", "dist", "bin", "next");
  runStep(process.execPath, [path.join(root, "scripts", "sync-fonts.cjs")], root, "Đồng bộ font");
  runStep(process.execPath, [nextBin, "build"], frontendDir, "Build Next.js");
  runStep(process.execPath, [path.join(root, "scripts", "prepare.cjs")], root, "Chuẩn bị runtime");
}

async function waitForUrl(url, name, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let notified = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (res.ok) return;
    } catch {}
    if (!notified) {
      console.log(`Đang chờ ${name} khởi động (${url})...`);
      notified = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  console.warn(`Cảnh báo: ${name} chưa phản hồi sau ${Math.round(timeoutMs / 1000)}s, vẫn mở ứng dụng Desktop.`);
}

async function main() {
  const envPath = path.join(root, ".env");
  if (withDocker) {
    if (!fs.existsSync(envPath)) {
      console.error("Chưa có file .env ở thư mục gốc. Hãy chạy: Copy-Item .env.example .env rồi điền cấu hình.");
      process.exit(1);
    }
    console.log("Đang khởi động các dịch vụ Docker (postgres, redis, backend, ai-service)...");
    runStep("docker", ["compose", "up", "-d"], root, "Docker Compose");
    ensureRuntimeBuild();
  }

  const rootEnv = readRootEnv(envPath);
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  // Chỉ truyền biến dành cho frontend/Electron, không lộ secret của DB/JWT/LLM vào tiến trình UI
  for (const key of ["AI_SERVICE_TOKEN", "AI_SERVICE_URL"]) {
    if (!env[key] && rootEnv[key]) {
      env[key] = rootEnv[key];
    }
  }

  if (withDocker) {
    const backendBase = (env.HOTEL_API_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");
    const aiBase = (env.AI_SERVICE_URL || "http://127.0.0.1:8091").replace(/\/+$/, "");
    await waitForUrl(`${backendBase}/api/hotels`, "Backend Spring Boot", 90000);
    await waitForUrl(`${aiBase}/health`, "AI Service", 30000);
  }

  const executable = require("electron");
  const child = spawn(executable, [root, ...electronArgs], { env, stdio: "inherit", windowsHide: false });
  child.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
  process.on("SIGINT", () => child.kill());
}

void main();
