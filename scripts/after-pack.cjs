"use strict";
const fs = require("node:fs");
const path = require("node:path");
module.exports = async function afterPack(context) {
 const resources = path.join(context.appOutDir, "resources", "frontend");
 for (const required of ["server.js","node_modules/next/package.json","node_modules/react/package.json",".next/BUILD_ID",".next/static",
   "public/fonts/noto-sans-latin-400-normal.woff2","public/fonts/noto-sans-vietnamese-400-normal.woff2",
   "public/fonts/noto-serif-latin-500-normal.woff2","public/fonts/noto-serif-vietnamese-500-normal.woff2"]) {
   if (!fs.existsSync(path.join(resources, required))) throw new Error("Missing desktop runtime asset: " + required);
 }
 console.log("Verified packaged Next.js runtime and local Vietnamese fonts.");
};
