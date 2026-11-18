"use strict";
const path = require("node:path");
const server = path.resolve(process.argv[2]);
process.chdir(path.dirname(server));
require(server);
