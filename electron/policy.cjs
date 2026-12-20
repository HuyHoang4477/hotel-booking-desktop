"use strict";
const { isIP } = require("node:net");
function validateBackendUrl(value) {
  if (typeof value !== "string" || value.length > 2048) throw new Error("Địa chỉ backend không hợp lệ.");
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname)) {
    throw new Error("Nhập địa chỉ gốc HTTP/HTTPS, không kèm tài khoản, đường dẫn hoặc tham số.");
  }
  const host = url.hostname.toLowerCase();
  const local = host === "localhost" || host === "[::1]" || (isIP(host) === 4 && (
    host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.") ||
    (host.startsWith("172.") && Number(host.split(".")[1]) >= 16 && Number(host.split(".")[1]) <= 31)
  ));
  if (url.protocol === "http:" && !local) throw new Error("Backend ngoài mạng nội bộ phải dùng HTTPS.");
  return url.origin;
}
function isTrustedUrl(value, origin) {
  try { const url = new URL(value); return !!origin && url.origin === origin && !url.username && !url.password; }
  catch { return false; }
}
function isPaymentUrl(value) {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password &&
    ["sandbox.vnpayment.vn", "pay.vnpay.vn"].includes(url.hostname) && url.port === ""; }
  catch { return false; }
}
function isPaymentReturnUrl(value, backendUrl) {
  try {
    const url = new URL(value);
    const backend = new URL(backendUrl);
    return url.origin === backend.origin && url.pathname === "/api/payments/vnpay/return" && !url.username && !url.password;
  } catch { return false; }
}
function isAllowedPaymentFlowUrl(value, backendUrl) {
  if (isPaymentReturnUrl(value, backendUrl)) return true;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
}
function isInternalPath(value) {
  return typeof value === "string" && /^\/(?!\/)/.test(value) && !/[\\\\\x00-\x20]/.test(value) && !value.includes("%");
}
module.exports = { validateBackendUrl, isTrustedUrl, isPaymentUrl, isPaymentReturnUrl, isAllowedPaymentFlowUrl, isInternalPath };
