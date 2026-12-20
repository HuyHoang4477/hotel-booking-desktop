"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { load } = require("js-yaml");

function updateFeed(value) {
  if (typeof value !== "string") throw new Error("Thiếu địa chỉ HTTPS của kênh cập nhật.");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new Error("Kênh cập nhật cần URL HTTPS công khai.");
  }
  url.pathname = url.pathname.replace(/\/*$/, "/");
  return url.href;
}

function readUpdateConfig(file) {
  const config = load(fs.readFileSync(file, "utf8"));
  const publishers = Array.isArray(config?.publisherName) ? config.publisherName : [config?.publisherName];
  if (config?.provider !== "generic" || !publishers.length
      || publishers.some(name => typeof name !== "string" || !name.trim())) {
    throw new Error("Thiếu cấu hình kênh cập nhật đã ký.");
  }
  updateFeed(config.url);
  return config;
}

function configureUpdates(app, getWindow, dialog) {
  const alert = (message, options = {}) => {
    const window = getWindow();
    return window && !window.isDestroyed()
      ? dialog.showMessageBox(window, { type: "info", title: "Cập nhật LuxHotel Desktop", message, ...options })
      : Promise.resolve({ response: 1 });
  };

  const unavailable = () => alert("Bản cài này chưa được cấu hình kênh cập nhật.");
  if (!app.isPackaged || process.platform !== "win32" || process.env.DESKTOP_SMOKE_REPORT) return unavailable;

  const file = path.join(process.resourcesPath, "app-update.yml");
  if (!fs.existsSync(file)) return unavailable;
  try {
    readUpdateConfig(file);
  } catch (error) {
    console.warn("Không thể đọc kênh cập nhật LuxHotel:", error.message);
    return unavailable;
  }

  const { autoUpdater } = require("electron-updater");
  autoUpdater.updateConfigPath = file;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;

  let ready = false;
  let prompting = false;
  let activeCheck;
  async function offerInstall() {
    if (prompting) return;
    prompting = true;
    try {
      const result = await alert("Bản cập nhật đã sẵn sàng.", {
        detail: "Hoàn tất công việc đang làm trước khi khởi động lại.",
        buttons: ["Cài và khởi động lại", "Để sau"], defaultId: 1, cancelId: 1,
      });
      if (result.response === 0) autoUpdater.quitAndInstall();
    } finally {
      prompting = false;
    }
  }

  autoUpdater.on("error", error => console.warn("Cập nhật LuxHotel gặp lỗi:", error.code || error.name));
  autoUpdater.on("update-downloaded", () => {
    ready = true;
    void offerInstall().catch(error => console.warn("Không thể mở thông báo cập nhật:", error.name));
  });

  async function check(manual = false) {
    if (ready) {
      if (manual) await offerInstall();
      return;
    }
    try {
      activeCheck ??= (async () => {
        try {
          const result = await autoUpdater.checkForUpdates();
          if (result?.downloadPromise) await result.downloadPromise;
          return result?.isUpdateAvailable;
        } finally {
          activeCheck = undefined;
        }
      })();
      const available = await activeCheck;
      if (manual && !available) await alert("Bạn đang dùng phiên bản mới nhất.");
    } catch (error) {
      if (manual) await alert("Chưa kiểm tra được bản cập nhật. Hãy thử lại sau.");
      else console.warn("Không thể kiểm tra cập nhật LuxHotel:", error.code || error.name);
    }
  }

  const initial = setTimeout(() => void check(), 15000);
  const interval = setInterval(() => void check(), 6 * 60 * 60 * 1000);
  app.once("before-quit", () => {
    clearTimeout(initial);
    clearInterval(interval);
  });

  return () => check(true);
}

module.exports = { configureUpdates, readUpdateConfig, updateFeed };
