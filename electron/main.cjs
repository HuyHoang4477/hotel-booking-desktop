"use strict";
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, utilityProcess, session, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { validateBackendUrl, isTrustedUrl, isPaymentUrl, isPaymentReturnUrl, isAllowedPaymentFlowUrl, isInternalPath } = require("./policy.cjs");
const { configureUpdates } = require("./updates.cjs");

app.setName("LuxHotel Desktop");
app.setAppUserModelId("vn.luxstay.desktop");
if (process.env.DESKTOP_TEST_USER_DATA) app.setPath("userData", path.resolve(process.env.DESKTOP_TEST_USER_DATA));
const isDev = process.argv.includes("--dev");
let window, paymentWindow, child, origin, secret, config, savingPdf = false, quitting = false;
let checkForUpdates;
const userFile = (name) => path.join(app.getPath("userData"), name);
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } }
function writeJson(file, value) { fs.mkdirSync(path.dirname(file), { recursive: true }); const temp = file + ".tmp"; fs.writeFileSync(temp, JSON.stringify(value, null, 2)); fs.renameSync(temp, file); }
function loadConfig() {
  const defaults = readJson(path.join(app.getAppPath(), "desktop.config.json"), { backendUrl: "http://localhost:8080" });
  const saved = readJson(userFile("settings.json"), {});
  return { backendUrl: validateBackendUrl(process.env.HOTEL_API_URL || saved.backendUrl || defaults.backendUrl) };
}
function assertSender(event) {
  if (!window || event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame ||
    !isTrustedUrl(event.senderFrame.url, origin)) throw new Error("Nguồn yêu cầu không hợp lệ.");
}
function notifyPaymentReturned() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  void window.webContents.executeJavaScript('window.dispatchEvent(new Event("focus"))').catch(() => {});
}
async function openPayment(url) {
  if (!isPaymentUrl(url)) throw new Error("Chỉ mở địa chỉ VNPay HTTPS được cho phép.");
  if (paymentWindow && !paymentWindow.isDestroyed()) {
    paymentWindow.focus();
    await paymentWindow.loadURL(url);
    return;
  }
  const paymentSession = session.fromPartition("vnpay-payment");
  paymentSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  paymentSession.setPermissionCheckHandler(() => false);
  const popup = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 800,
    minHeight: 600,
    parent: window && !window.isDestroyed() ? window : undefined,
    title: "Thanh toán VNPay - LuxHotel Desktop",
    backgroundColor: "#ffffff",
    autoHideMenuBar: true,
    icon: path.join(app.getAppPath(), "assets/icon.ico"),
    webPreferences: {
      partition: "vnpay-payment",
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  });
  paymentWindow = popup;
  let closeTimer = null;
  const guardNavigation = (event, legacyUrl) => {
    const targetUrl = event.url || legacyUrl;
    if (!isAllowedPaymentFlowUrl(targetUrl, config.backendUrl)) event.preventDefault();
  };
  popup.webContents.on("will-attach-webview", (event) => event.preventDefault());
  popup.webContents.on("will-navigate", guardNavigation);
  popup.webContents.on("will-redirect", guardNavigation);
  popup.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (isAllowedPaymentFlowUrl(targetUrl, config.backendUrl)) void popup.loadURL(targetUrl).catch(() => {});
    return { action: "deny" };
  });
  popup.webContents.on("did-finish-load", () => {
    if (popup.isDestroyed()) return;
    if (isPaymentReturnUrl(popup.webContents.getURL(), config.backendUrl)) {
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (!popup.isDestroyed()) popup.close();
      }, 700);
    }
  });
  popup.on("closed", () => {
    if (closeTimer) clearTimeout(closeTimer);
    if (paymentWindow === popup) paymentWindow = null;
    notifyPaymentReturned();
  });
  await popup.loadURL(url);
}
function navigate(route) {
  if (!window || !origin || !isInternalPath(route)) return;
  void window.loadURL(origin + route).catch(() => {});
}
function setMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "Ứng dụng", submenu: [
      { label: "Trang chủ", accelerator: "Alt+Home", click: () => navigate("/") },
      { label: "Kết nối máy chủ", click: () => navigate("/desktop/settings") },
      { type: "separator" }, { role: "quit", label: "Thoát" }] },
    { label: "Chỉnh sửa", submenu: [{ role: "undo", label: "Hoàn tác" }, { role: "redo", label: "Làm lại" }, { type: "separator" },
      { role: "cut", label: "Cắt" }, { role: "copy", label: "Sao chép" }, { role: "paste", label: "Dán" }, { role: "selectAll", label: "Chọn tất cả" }] },
    { label: "Hiển thị", submenu: [{ role: "reload", label: "Tải lại" }, { role: "resetZoom", label: "Cỡ chữ mặc định" },
      { role: "zoomIn", label: "Phóng to" }, { role: "zoomOut", label: "Thu nhỏ" }, { role: "togglefullscreen", label: "Toàn màn hình" },
      ...(isDev ? [{ role: "toggleDevTools", label: "Công cụ phát triển" }] : [])] },
    { label: "Trợ giúp", submenu: [
      { label: "Kiểm tra cập nhật", click: () => {
        if (checkForUpdates) void checkForUpdates().catch(() => {});
      } },
      { label: "Thông tin LuxHotel Desktop", click: () => dialog.showMessageBox(window, {
      type: "info", title: "LuxHotel Desktop", message: "LuxHotel Desktop " + app.getVersion(),
      detail: "Đặt phòng · Lễ tân · Quản trị\nDữ liệu được quản lý bởi Hotel Booking backend." }) }] }
  ]));
}
function registerIpc() {
  ipcMain.handle("desktop:info", (event) => { assertSender(event); return { version: app.getVersion(), backendUrl: config.backendUrl, platform: process.platform }; });
  ipcMain.handle("desktop:save-backend", async (event, value) => {
    assertSender(event); const backendUrl = validateBackendUrl(value);
    if (backendUrl !== config.backendUrl) {
      const cookies = await window.webContents.session.cookies.get({ url: origin });
      await Promise.all(cookies.filter(cookie => ["hbs_access_token", "hbs_refresh_token"].includes(cookie.name))
        .map(cookie => window.webContents.session.cookies.remove(origin, cookie.name)));
    }
    writeJson(userFile("settings.json"), { backendUrl }); return { restartRequired: backendUrl !== config.backendUrl };
  });
  ipcMain.handle("desktop:restart", (event) => { assertSender(event); app.relaunch(); app.quit(); });
  ipcMain.handle("desktop:payment", async (event, url) => { assertSender(event); await openPayment(url); });
  ipcMain.handle("desktop:print", (event) => {
    assertSender(event);
    return new Promise((resolve) => window.webContents.print({ printBackground: true }, (success, failureReason) => resolve({ success, message: failureReason || "" })));
  });
  ipcMain.handle("desktop:pdf", async (event) => {
    assertSender(event);
    if (savingPdf) return { cancelled: true };
    savingPdf = true;
    try {
      const result = await dialog.showSaveDialog(window, { title: "Lưu tài liệu PDF", defaultPath: path.join(app.getPath("documents"), "LuxHotel.pdf"),
        filters: [{ name: "PDF", extensions: ["pdf"] }] });
      if (result.canceled || !result.filePath) return { cancelled: true };
      const pdf = await event.sender.printToPDF({ printBackground: true, pageSize: "A4", preferCSSPageSize: true });
      await fs.promises.writeFile(result.filePath, pdf);
      return { cancelled: false, path: result.filePath };
    } finally { savingPdf = false; }
  });
}
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
async function waitForServer(url, token, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!child || quitting) throw new Error("Tiến trình giao diện đã dừng.");
    try {
      const res = await fetch(url + "/api/desktop/health", { headers: { "x-desktop-secret": token }, signal: AbortSignal.timeout(2000) });
      if (res.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error("Giao diện chưa khởi động được. Vui lòng thử mở lại ứng dụng.");
}
async function bootServer() {
  const port = await freePort();
  origin = "http://127.0.0.1:" + port;
  secret = crypto.randomBytes(32).toString("hex");
  const frontend = app.isPackaged ? path.join(process.resourcesPath, "frontend") : path.join(app.getAppPath(), "frontend");
  const entry = isDev ? path.join(frontend, "node_modules/next/dist/bin/next") :
    path.join(app.isPackaged ? frontend : path.join(app.getAppPath(), "runtime"), "server.js");
  if (!fs.existsSync(entry)) throw new Error("Chưa có bản build giao diện. Chạy npm run build trước khi mở ứng dụng.");
  const nodeOptions = [process.env.NODE_OPTIONS, "--dns-result-order=ipv4first"].filter(Boolean).join(" ");
  const env = { ...process.env, NODE_OPTIONS: nodeOptions, NODE_ENV: isDev ? "development" : "production", HOSTNAME: "127.0.0.1", PORT: String(port),
    NEXT_TELEMETRY_DISABLED: "1", DESKTOP_RUNTIME: "1", DESKTOP_SECRET: secret, HOTEL_API_URL: config.backendUrl };
  if (!env.AI_SERVICE_TOKEN && !app.isPackaged) {
    try {
      for (const raw of fs.readFileSync(path.join(app.getAppPath(), ".env"), "utf8").split(/\r?\n/)) {
        const line = raw.trim();
        if (line.startsWith("AI_SERVICE_TOKEN=")) {
          env.AI_SERVICE_TOKEN = line.slice("AI_SERVICE_TOKEN=".length).trim().replace(/^(['"])(.*)\1$/, "$2");
          break;
        }
      }
    } catch {}
  }
  delete env.ELECTRON_RUN_AS_NODE;
  child = isDev ? utilityProcess.fork(entry, ["dev", frontend, "--hostname", "127.0.0.1", "--port", String(port)], { env, cwd: frontend, stdio: "pipe", serviceName: "LuxHotel Frontend" }) :
    utilityProcess.fork(path.join(__dirname, "server-runner.cjs"), [entry], { env, cwd: path.dirname(entry), stdio: "pipe", serviceName: "LuxHotel Frontend" });
  child.stdout?.on("data", (data) => process.stdout.write(data));
  child.stderr?.on("data", (data) => process.stderr.write(data));
  child.on("exit", (code) => {
    child = null;
    if (!quitting) { if (process.env.DESKTOP_SMOKE_REPORT) console.error("Frontend exited: " + code); else dialog.showErrorBox("Giao diện đã dừng", "Mã thoát: " + code + ". Hãy mở lại LuxHotel Desktop."); app.quit(); }
  });
  const appSession = session.fromPartition("persist:luxstay-desktop");
  appSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  appSession.setPermissionCheckHandler(() => false);
  appSession.webRequest.onBeforeSendHeaders({ urls: [origin + "/*"] }, (details, callback) => {
    details.requestHeaders["X-Desktop-Secret"] = secret;
    callback({ requestHeaders: details.requestHeaders });
  });
  await waitForServer(origin, secret, isDev ? 120000 : 45000);
}
function createWindow() {
  const bounds = readJson(userFile("window.json"), { width: 1380, height: 900 });
  const area = screen.getPrimaryDisplay().workAreaSize;
  window = new BrowserWindow({ width: Math.min(Math.max(bounds.width || 1380, 1000), area.width),
    height: Math.min(Math.max(bounds.height || 900, 700), area.height), minWidth: 1000, minHeight: 700,
    title: "LuxHotel Desktop", backgroundColor: "#f4f6f8", show: false, icon: path.join(app.getAppPath(), "assets/icon.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), partition: "persist:luxstay-desktop",
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, devTools: isDev } });
  window.once("ready-to-show", () => window.show());
  window.on("close", () => { if (!window.isMinimized()) writeJson(userFile("window.json"), window.getNormalBounds()); });
  window.webContents.on("will-attach-webview", (event) => event.preventDefault());
  const preventExternal = (event, legacyUrl) => {
    const url = event.url || legacyUrl;
    if (!isTrustedUrl(url, origin)) { event.preventDefault(); if (isPaymentUrl(url)) void openPayment(url).catch(() => {}); }
  };
  window.webContents.on("will-navigate", preventExternal);
  window.webContents.on("will-redirect", preventExternal);
  window.webContents.setWindowOpenHandler(({ url }) => { if (isPaymentUrl(url)) void openPayment(url).catch(() => {}); return { action: "deny" }; });
  window.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(window, { type: "question", buttons: ["Ở lại", "Đóng"], defaultId: 0, cancelId: 0,
      message: "Bạn có thay đổi chưa lưu. Đóng ứng dụng?" });
    if (choice === 1) event.preventDefault();
  });
  return window.loadFile(path.join(app.getAppPath(), "assets/splash.html"));
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } });
  app.on("before-quit", () => { quitting = true; if (paymentWindow && !paymentWindow.isDestroyed()) paymentWindow.destroy(); child?.kill(); });
  app.on("window-all-closed", () => app.quit());
  app.whenReady().then(async () => {
    config = loadConfig(); registerIpc(); setMenu(); await createWindow(); await bootServer(); await window.loadURL(origin);
    checkForUpdates = configureUpdates(app, () => window, dialog);
    if (process.env.DESKTOP_SMOKE_REPORT) {
      const report = await require("./smoke.cjs").runSmoke(window, origin);
      writeJson(path.resolve(process.env.DESKTOP_SMOKE_REPORT), report);
      app.quit();
    }
  }).catch((error) => { if (process.env.DESKTOP_SMOKE_REPORT) { console.error(error); process.exitCode = 1; } else dialog.showErrorBox("Không thể khởi động LuxHotel", error.message); app.quit(); });
}
