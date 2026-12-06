"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { Arch, Platform, build } = require("electron-builder");
const { readUpdateConfig, updateFeed } = require("../electron/updates.cjs");
const { build: defaults, version } = require("../package.json");

async function main() {
  if (process.platform !== "win32") throw new Error("Bản phát hành có chữ ký cần chạy trên Windows.");

  const publisherName = process.env.LUXSTAY_WINDOWS_PUBLISHER?.trim();
  if (!publisherName || !(process.env.WIN_CSC_LINK || process.env.CSC_LINK)) {
    throw new Error("Thiếu LUXSTAY_WINDOWS_PUBLISHER hoặc chứng chỉ ký mã Windows.");
  }
  const feed = updateFeed(process.env.LUXSTAY_UPDATE_URL);
  const root = path.resolve(__dirname, "..");
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error("Chạy bộ đóng gói qua npm run dist:signed.");
  execFileSync(process.execPath, [npmCli, "run", "build"], { cwd: root, stdio: "inherit" });

  const output = path.join(root, "release", "signed");
  await build({
    projectDir: root,
    targets: Platform.WINDOWS.createTarget("nsis", Arch.x64),
    publish: "never",
    config: {
      ...defaults,
      directories: { ...defaults.directories, output },
      forceCodeSigning: true,
      win: { ...defaults.win, signtoolOptions: { publisherName } },
      publish: [{ provider: "generic", url: feed }],
    },
  });

  const manifest = readUpdateConfig(path.join(output, "win-unpacked", "resources", "app-update.yml"));
  if (updateFeed(manifest.url) !== feed || ![manifest.publisherName].flat().includes(publisherName)) {
    throw new Error("Cấu hình cập nhật đóng gói không khớp với kênh và nhà phát hành đã chọn.");
  }
  for (const file of ["latest.yml", `LuxStay-Desktop-Setup-${version}.exe`, `LuxStay-Desktop-Setup-${version}.exe.blockmap`]) {
    if (!fs.existsSync(path.join(output, file))) throw new Error("Thiếu tệp phát hành " + file);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
