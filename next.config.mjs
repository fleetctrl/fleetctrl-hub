import path from "node:path";
import { fileURLToPath } from "node:url";

const workspaceRoot = path.dirname(fileURLToPath(import.meta.url));

// In development the dashboard and API run separately.
const apiProxyTarget = process.env.API_PROXY_TARGET
    ?? (process.env.NODE_ENV === "development" ? "http://localhost:3001" : undefined);

/** @type {import("next").NextConfig} */
const nextConfig = {
    turbopack: {
        root: workspaceRoot,
    },
    // The dev proxy buffers request bodies (10 MB) and times out after 30 s by default, which
    // would cut off installer uploads and the presence stream. Only applies when proxying.
    ...(apiProxyTarget
        ? { experimental: { proxyClientMaxBodySize: "2gb", proxyTimeout: 60 * 60 * 1000 } }
        : {}),
    async rewrites() {
        if (!apiProxyTarget) return [];
        return [
            { source: "/api/:path*", destination: `${apiProxyTarget}/:path*` },
            { source: "/auth/:path*", destination: `${apiProxyTarget}/auth/:path*` },
        ];
    },
};

export default nextConfig;
