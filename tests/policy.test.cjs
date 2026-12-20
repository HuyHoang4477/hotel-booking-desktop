"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { validateBackendUrl, isTrustedUrl, isPaymentUrl, isPaymentReturnUrl, isAllowedPaymentFlowUrl, isInternalPath } = require("../electron/policy.cjs");
test("backend: accepts HTTPS and local services, rejects credentials and public HTTP", () => {
  assert.equal(validateBackendUrl("http://localhost:8080/"), "http://localhost:8080");
  assert.equal(validateBackendUrl("http://192.168.1.8:8080"), "http://192.168.1.8:8080");
  assert.equal(validateBackendUrl("https://api.hotel.example"), "https://api.hotel.example");
  for (const url of ["file:///etc/passwd", "http://example.com", "https://a:b@example.com", "https://example.com/api", "https://example.com?x=1"]) assert.throws(() => validateBackendUrl(url));
});
test("payment: prevents hostname spoofing and executable protocols", () => {
  assert.ok(isPaymentUrl("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?x=1"));
  for (const url of ["https://sandbox.vnpayment.vn.evil.test", "https://sandbox.vnpayment.vn@evil.test", "javascript:alert(1)", "file:///C:/test", "http://pay.vnpay.vn"]) assert.equal(isPaymentUrl(url), false);
});
test("payment return: allows only exact backend return path and HTTPS payment flow", () => {
  assert.ok(isPaymentReturnUrl("http://localhost:8080/api/payments/vnpay/return?vnp_ResponseCode=00", "http://localhost:8080"));
  assert.equal(isPaymentReturnUrl("http://localhost:8080/api/payments/other", "http://localhost:8080"), false);
  assert.equal(isPaymentReturnUrl("http://evil.test/api/payments/vnpay/return", "http://localhost:8080"), false);
  assert.ok(isAllowedPaymentFlowUrl("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html", "http://localhost:8080"));
  assert.ok(isAllowedPaymentFlowUrl("http://localhost:8080/api/payments/vnpay/return?x=1", "http://localhost:8080"));
  for (const url of ["http://evil.test/steal", "javascript:alert(1)", "file:///C:/test", "https://user:pass@bank.example"]) assert.equal(isAllowedPaymentFlowUrl(url, "http://localhost:8080"), false);
});
test("navigation: exact origin and safe internal paths only", () => {
  assert.ok(isTrustedUrl("http://127.0.0.1:4000/admin", "http://127.0.0.1:4000"));
  assert.equal(isTrustedUrl("http://127.0.0.1:4001/admin", "http://127.0.0.1:4000"), false);
  assert.ok(isInternalPath("/staff/bookings"));
  for (const value of ["//evil.test", "/\\evil.test", "/%2f%2fevil", "https://evil.test", "/\nfoo"]) assert.equal(isInternalPath(value), false);
});
