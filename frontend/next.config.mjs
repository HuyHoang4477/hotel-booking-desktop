import {fileURLToPath} from "node:url";
import path from "node:path";
/** @type {import('next').NextConfig} */
const nextConfig = {
 reactStrictMode: true,
 output: "standalone",
 outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
 poweredByHeader: false,
 skipMiddlewareUrlNormalize: true,
 experimental: {cpus: 2},
};
export default nextConfig;
