import { Readable } from "node:stream";
import { z } from "zod";
import { assertExists, streamFile, uploadFile } from "@/features/files/server";
import type { AppDeps } from "@/server/deps";
import { DomainError } from "@/server/http/errors";
import { versionSchema } from "../contract";
import { createClientUpdate } from "./service";

const limit = 256 * 1024 * 1024;

// Inspect the compound document's root storage CLSID. The client separately
// checks the publisher and embedded version before installing.
export async function checkMsi(deps: AppDeps, storageId: string) {
    const file = await assertExists(deps.db, storageId);
    const invalid = new DomainError("Select a Windows Installer MSI package (up to 256 MiB)");
    if (!file.originalName?.toLowerCase().endsWith(".msi") || file.size > limit) throw invalid;
    const reader = (await streamFile(deps, storageId))?.body?.getReader();
    if (!reader) throw invalid;
    const header = Buffer.alloc(512);
    let offset = 0;
    let root = 0;
    const clsid = Buffer.alloc(16);
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) throw invalid;
            const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
            if (offset < 512) chunk.copy(header, offset);
            if (!root && offset + chunk.length >= 512) {
                const shift = header.readUInt16LE(30);
                if (header.subarray(0, 8).toString("hex") !== "d0cf11e0a1b11ae1" || ![9, 12].includes(shift))
                    throw invalid;
                root = (1 + header.readUInt32LE(48)) * 2 ** shift + 80;
                if (root + 16 > file.size) throw invalid;
            }
            if (root && offset + chunk.length > root) {
                chunk.copy(clsid, Math.max(0, offset - root), Math.max(0, root - offset));
                if (offset + chunk.length >= root + 16) break;
            }
            offset += chunk.length;
        }
    } finally {
        await reader.cancel();
    }
    if (clsid.toString("hex") !== "84100c0000000000c000000000000046") throw invalid;
}

const repo = "fleetctrl/fleetctrl-client";
const releases = z.array(
    z.object({
        tag_name: z.string(),
        draft: z.boolean(),
        prerelease: z.boolean().default(false),
        body: z.string().nullable(),
        assets: z.array(z.object({ name: z.string(), size: z.number(), digest: z.string().nullish() })),
    }),
);

export async function githubReleases() {
    const response = await fetch("https://api.github.com/repos/" + repo + "/releases?per_page=30", {
        signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new DomainError("GitHub releases unavailable", 502);
    return releases.parse(await response.json()).flatMap((r) => {
        const parsed = versionSchema.safeParse(r.tag_name);
        if (!parsed.success || r.draft) return [];
        const version = parsed.data;
        const asset = r.assets.find((a) => a.name === "fleetctrl-client-" + version + ".msi" && a.size <= limit);
        return asset ? [{ prerelease: r.prerelease, version, tag: r.tag_name, notes: r.body ?? "", ...asset }] : [];
    });
}

export async function importRelease(deps: AppDeps, tag: string) {
    const asset = (await githubReleases()).find((r) => r.tag === tag);
    if (!asset) throw new DomainError("Release unavailable");
    return storeRelease(deps, asset);
}

export async function storeRelease(deps: AppDeps, asset: Awaited<ReturnType<typeof githubReleases>>[number]) {
    const tag = asset.tag;
    const url = "https://github.com/" + repo + "/releases/download/" + encodeURIComponent(tag) + "/" + asset.name;
    const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!response.ok || !response.body) throw new DomainError("MSI download failed", 502);
    const reader = response.body.getReader();
    async function* chunks() {
        let size = 0;
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.length;
                if (size > limit) throw new DomainError("MSI too large");
                yield value;
            }
        } finally {
            await reader.cancel();
        }
    }
    const file = await uploadFile(deps, Readable.from(chunks()), {
        originalName: asset.name,
        contentType: "application/x-msi",
    });
    if (asset.size !== file.size || (asset.digest && asset.digest !== "sha256:" + file.sha256))
        throw new DomainError("Release integrity check failed");
    await checkMsi(deps, file.id);
    return createClientUpdate(deps.db, { storageId: file.id, version: asset.version, notes: asset.notes });
}
