"use strict";

const { expect, test } = require("@playwright/test");
const { readFile } = require("node:fs/promises");

const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
const day = 86400000;
const fixturePassword = "LuxStay-e2e-only-123";
const hotel = "Vinpearl Resort & Spa Da Nang";

test.beforeEach(async ({ context, baseURL }) => {
  await context.route(/^https?:\/\//, route =>
    new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort()
  );
});

async function login(page, role, destination) {
  const initialSessionCheck = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/auth/refresh" && response.status() === 401
  );
  await page.goto("/login");
  await initialSessionCheck;
  await page.getByLabel("Email", { exact: true }).fill(role + "@luxstay.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === destination);
  await expect(page.getByRole("button", { name: "Đăng xuất" })).toBeVisible();
}

async function remainingRooms(page, searchParams) {
  const response = await page.request.get("/api/backend/availability/search?" + searchParams);
  await expect(response).toBeOK();
  const rooms = await response.json();
  return rooms.find(room => room.roomTypeId === 1)?.availableRooms ?? 0;
}

test("guest searches, holds, changes dates and cancels a room", async ({ page }) => {
  await login(page, "guest", "/");
  await page.goto("/admin/reports");
  await expect(page).toHaveURL(url => url.pathname === "/login" && url.searchParams.get("redirectTo") === "/admin/reports");
  const restricted = await page.request.get("/api/backend/reports/revenue?hotelId=1&from=2026-01-01&to=2026-01-31");
  expect(restricted.status()).toBe(403);

  const now = Date.now();
  const search = new URLSearchParams({
    hotelId: "1",
    checkIn: dateFormat.format(now + 7 * day),
    checkOut: dateFormat.format(now + 9 * day),
  });
  const newDates = new URLSearchParams(search);
  newDates.set("checkIn", dateFormat.format(now + 10 * day));
  newDates.set("checkOut", dateFormat.format(now + 12 * day));
  const stock = await remainingRooms(page, search);
  const movedStock = await remainingRooms(page, newDates);
  expect(stock).toBeGreaterThan(0);
  expect(movedStock).toBeGreaterThan(0);

  await page.goto("/search?" + search);
  await expect(page.getByRole("heading", { name: "Deluxe Ocean View" })).toBeVisible();
  await page.getByRole("link", { name: "Đặt ngay" })
    .and(page.locator('a[href^="/book?roomTypeId=1&"]')).click();
  await page.getByRole("button", { name: "Giữ chỗ & Thanh toán" }).click();
  await expect(page).toHaveURL(/\/book\/\d+\/payment/);
  expect(await remainingRooms(page, search)).toBe(stock - 1);

  await page.goto("/desktop/bookings");
  const booking = page.getByRole("article").filter({ hasText: "Deluxe Ocean View" })
    .filter({ hasText: search.get("checkIn") });
  await expect(booking.getByText("Chờ thanh toán", { exact: true })).toBeVisible();
  await booking.getByRole("button", { name: "Đổi ngày" }).click();
  await booking.getByLabel("Ngày trả phòng").fill(newDates.get("checkOut"));
  await booking.getByLabel("Ngày nhận phòng").fill(newDates.get("checkIn"));
  await booking.getByRole("button", { name: "Lưu ngày mới" }).click();

  const moved = page.getByRole("article").filter({ hasText: newDates.get("checkIn") });
  await expect(moved.getByText("Chờ thanh toán", { exact: true })).toBeVisible();
  expect(await remainingRooms(page, search)).toBe(stock);
  expect(await remainingRooms(page, newDates)).toBe(movedStock - 1);
  page.once("dialog", dialog => dialog.accept());
  await moved.getByRole("button", { name: "Hủy đặt phòng" }).click();
  await expect(moved.getByText("Đã huỷ", { exact: true })).toBeVisible();
  expect(await remainingRooms(page, newDates)).toBe(movedStock);
});

test("staff books by guest email and checks the guest in and out", async ({ page }) => {
  await login(page, "staff", "/staff");
  await page.goto("/staff/walk-in");
  await page.getByLabel("Email tài khoản khách").fill("guest@luxstay.test");
  const [created] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/backend/bookings/walk-in"),
    page.getByRole("button", { name: "Tạo đơn đặt phòng" }).click(),
  ]);
  expect(created.status()).toBe(201);
  const booking = await created.json();
  await expect(page.getByRole("status").filter({ hasText: booking.code })).toBeVisible();

  await page.goto("/staff/checkin");
  await expect(page.getByText(booking.code, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận Check-in" }).click();
  await expect(page.getByText(booking.code, { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: /Check-out \(/ }).click();
  await expect(page.getByText(booking.code, { exact: true })).toBeVisible();
  const [checkedOut] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/check-out")),
    page.getByRole("button", { name: "Xác nhận Check-out" }).click(),
  ]);
  expect(checkedOut.status()).toBe(200);
  expect((await checkedOut.json()).status).toBe("CHECKED_OUT");
  await expect(page.getByText(booking.code, { exact: true })).toHaveCount(0);
});

test("admin views both reports and downloads a CSV", async ({ page }) => {
  await login(page, "admin", "/admin");
  await page.goto("/admin/reports");
  await page.getByRole("combobox", { name: "Khách sạn", exact: true }).selectOption("1");
  await expect(page.getByRole("heading", { name: "Công suất phòng — " + hotel })).toBeVisible();
  await page.getByRole("combobox", { name: "Báo cáo", exact: true }).selectOption("revenue");
  await expect(page.getByRole("heading", { name: "Doanh thu — " + hotel })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Thu ròng (VND)" })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Xuất CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^luxstay-doanh-thu-1-.+\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain(hotel);
  expect(csv).toContain('"Tổng",0,0,0');
});
