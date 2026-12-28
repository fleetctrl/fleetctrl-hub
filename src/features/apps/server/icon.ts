import { streamFile } from "@/features/files/server";
import type { AppDeps } from "@/server/deps";

/** Both routes must authorize the current icon before streaming it. */
export async function streamAppIcon(deps: AppDeps, fileId: string) {
    const file = await streamFile(deps, fileId);
    if (!file) return null;
    file.headers.set("Content-Type", "image/png");
    file.headers.set("X-Content-Type-Options", "nosniff");
    file.headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    file.headers.set("Cache-Control", "private, no-store");
    return file;
}
