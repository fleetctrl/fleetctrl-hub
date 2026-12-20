import { defineConfig } from "tsup";

export default defineConfig({
    entry: {
        index: "src/server/index.ts",
        migrate: "src/server/db/migrate.ts",
        "import-convex": "scripts/import-convex/index.ts",
    },
    outDir: "dist/api",
    format: ["esm"],
    platform: "node",
    target: "node22",
    bundle: true,
    splitting: false,
    sourcemap: true,
    clean: true,
});
