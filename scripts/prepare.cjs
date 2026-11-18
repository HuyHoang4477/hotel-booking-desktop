"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const source = path.join(root, "frontend/.next/standalone");
const target = path.resolve(root, "runtime");
if (!fs.existsSync(path.join(source, "server.js"))) throw new Error("Thiếu Next.js standalone build.");
if (path.dirname(target) !== root || path.basename(target) !== "runtime") throw new Error("Invalid generated runtime path.");
// Recreate only generated output so removed dependencies cannot survive a rebuild.
if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
fs.cpSync(source, target, { recursive: true, filter: file => !path.basename(file).startsWith(".env") });
fs.cpSync(path.join(root, "frontend/.next/static"), path.join(target, ".next/static"), { recursive: true });
const publicDir = path.join(root, "frontend/public");
if (fs.existsSync(publicDir)) fs.cpSync(publicDir, path.join(target, "public"), { recursive: true });
console.log("Đã chuẩn bị runtime desktop.");
