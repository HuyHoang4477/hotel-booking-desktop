"use strict";

const { defineConfig, devices } = require("@playwright/test");
const path = require("node:path");

const {
  LUXSTAY_E2E_PROJECT: project,
  LUXSTAY_E2E_JAR: jar,
  LUXSTAY_E2E_DB_PORT: dbPort,
  LUXSTAY_E2E_REDIS_PORT: redisPort,
  LUXSTAY_E2E_BACKEND_PORT: backendPort,
  LUXSTAY_E2E_FRONTEND_PORT: frontendPort,
} = process.env;

if (!project) throw new Error("Start the isolated test stack with npm run test:e2e.");

const frontendUrl = "http://127.0.0.1:" + frontendPort;
const backendUrl = "http://127.0.0.1:" + backendPort;
const reports = path.resolve(__dirname, "../../verification/playwright");

module.exports = defineConfig({
  testDir: __dirname,
  globalSetup: require.resolve("./setup.cjs"),
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 90000,
  expect: { timeout: 15000 },
  outputDir: path.join(reports, "results"),
  reporter: [["list"], ["html", { open: "never", outputFolder: path.join(reports, "html") }]],
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  use: {
    baseURL: frontendUrl,
    timezoneId: "Asia/Ho_Chi_Minh",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      name: "Spring Boot",
      command: `java -jar ../../backend/target/${jar}`,
      cwd: __dirname,
      url: backendUrl + "/actuator/health/readiness",
      timeout: 150000,
      env: {
        SERVER_ADDRESS: "127.0.0.1",
        SERVER_PORT: backendPort,
        SPRING_PROFILES_ACTIVE: "e2e",
        SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${dbPort}/luxstay_e2e`,
        SPRING_DATASOURCE_USERNAME: "e2e",
        SPRING_DATASOURCE_PASSWORD: "e2e-local-only",
        SPRING_DATA_REDIS_URL: `redis://127.0.0.1:${redisPort}`,
        APP_JWT_SECRET: "luxstay-playwright-fixture-secret-local-only",
        APP_BOOTSTRAP_ADMIN_EMAIL: "admin@luxstay.test",
        APP_BOOTSTRAP_ADMIN_PASSWORD: "LuxStay-e2e-only-123",
        APP_ZALO_ENABLED: "false",
        SPRING_MAIL_HOST: "127.0.0.1",
        SPRING_MAIL_PORT: "1",
      },
    },
    {
      name: "Next.js",
      command: `npm run dev -- --port ${frontendPort}`,
      cwd: path.resolve(__dirname, "../../frontend"),
      url: frontendUrl + "/api/desktop/health",
      timeout: 120000,
      env: { HOTEL_API_URL: backendUrl, DESKTOP_RUNTIME: "0", NEXT_TELEMETRY_DISABLED: "1" },
    },
  ],
});
