"use strict";

const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");

module.exports = function seedAccounts() {
  execFileSync("docker", [
    "compose", "--project-name", process.env.LUXSTAY_E2E_PROJECT, "--file", "compose.yml",
    "exec", "-T", "postgres", "psql", "--username=e2e", "--dbname=luxstay_e2e", "--set=ON_ERROR_STOP=1",
  ], {
    cwd: __dirname,
    input: readFileSync(path.join(__dirname, "accounts.sql")),
    stdio: ["pipe", "inherit", "inherit"],
  });
};
