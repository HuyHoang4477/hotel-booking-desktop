"use strict";
const dns = require("node:dns");
const path = require("node:path");
dns.setDefaultResultOrder("ipv4first");
const server = path.resolve(process.argv[2]);
process.chdir(path.dirname(server));
require(server);
