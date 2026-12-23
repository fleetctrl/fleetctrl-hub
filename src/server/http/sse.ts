/** Longest silence on an event stream; clients and proxies treat a longer one as a lost connection. */
export const KEEP_ALIVE_MS = 25_000;

/**
 * Proxies must pass events through as they come: `no-transform` stops compression (which
 * buffers; Next's dev proxy gzips by default), X-Accel-Buffering stops nginx-style buffering.
 */
export function withoutBuffering(response: Response) {
    response.headers.set("Cache-Control", "no-cache, no-transform");
    response.headers.set("X-Accel-Buffering", "no");
    return response;
}
