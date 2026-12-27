"use client";

import { hc } from "hono/client";
import { call } from "@/lib/api/call";
import { FILE_NAME_HEADER, uploadedFileSchema } from "../contract";
import type { FilesAdminRoutes } from "../server/admin.routes";

const client = hc<FilesAdminRoutes>("/api/admin/files");

/** A file stored by the API; `storageId` is the file ID that app and client-update mutations reference. */
export interface StoredFile {
    storageId: string;
    name: string;
    size: number;
    type: string;
    hash: string;
}

/**
 * Streams a file to `PUT /api/admin/files`. The server computes the SHA-256 and normalizes the
 * content type (MSI installers become `application/x-msi`), so the browser no longer hashes it.
 */
export async function uploadFile(file: File): Promise<StoredFile> {
    const uploaded = await call(client.index.$put(undefined, {
        headers: {
            "Content-Type": file.type || "application/octet-stream",
            [FILE_NAME_HEADER]: encodeURIComponent(file.name),
        },
        init: { body: file },
    }));
    return {
        storageId: uploaded.fileId,
        name: uploaded.name,
        size: uploaded.size,
        type: uploaded.contentType,
        hash: uploaded.sha256,
    };
}

/** XMLHttpRequest exposes upload progress, including for large installer archives. */
export async function uploadWithProgress(file: File, signal: AbortSignal, progress: (percent: number) => void): Promise<StoredFile> {
    signal.throwIfAborted();
    const response = await new Promise<Response>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const abort = () => xhr.abort();
        xhr.open("PUT", "/api/admin/files");
        xhr.setRequestHeader(FILE_NAME_HEADER, encodeURIComponent(file.name));
        xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
        xhr.upload.onprogress = event => {
            if (event.lengthComputable && event.total) progress(Math.round(event.loaded * 100 / event.total));
        };
        xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status, statusText: xhr.statusText }));
        xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
        xhr.onabort = () => reject(signal.reason);
        xhr.onloadend = () => signal.removeEventListener("abort", abort);
        signal.addEventListener("abort", abort);
        xhr.send(file);
    });
    if (!response.ok) throw new Error(`Upload failed (${response.status}). Try again.`);
    const uploaded = uploadedFileSchema.parse(await response.json());
    return { storageId: uploaded.fileId, name: uploaded.name, size: uploaded.size, type: uploaded.contentType, hash: uploaded.sha256 };
}
