/** Reads SSE events from a response body, each `next` until an event arrived or the timeout passed. */
export function sseReader(response: Response) {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    // A read that lost the race against the timeout stays pending and must be reused, or its chunk is lost.
    let pendingRead: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
    return {
        async next(timeoutMs: number): Promise<{ event: string; data: string } | null> {
            const deadline = Date.now() + timeoutMs;
            for (;;) {
                const boundary = buffer.indexOf("\n\n");
                if (boundary >= 0) {
                    const block = buffer.slice(0, boundary);
                    buffer = buffer.slice(boundary + 2);
                    const lines = block.split("\n").filter((line) => !line.startsWith(":"));
                    if (lines.length === 0) continue;
                    const field = (name: string) => lines.find((line) => line.startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? "";
                    return { event: field("event"), data: field("data") };
                }
                const remaining = deadline - Date.now();
                if (remaining <= 0) return null;
                pendingRead ??= reader.read();
                const chunk = await Promise.race([
                    pendingRead,
                    new Promise<null>((resolve) => setTimeout(() => resolve(null), remaining)),
                ]);
                if (chunk === null) return null;
                pendingRead = null;
                if (chunk.done) return null;
                buffer += decoder.decode(chunk.value, { stream: true });
            }
        },
        cancel: () => reader.cancel(),
    };
}
