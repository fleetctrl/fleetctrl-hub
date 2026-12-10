import type { Context } from "hono";
import type { JSONValue } from "hono/utils/types";

/**
 * JSON body of a device request, without NUL characters. Strings read from Windows APIs can contain
 * them; Convex stored them, but Postgres rejects them in text and jsonb, which would fail the report.
 */
export async function readDeviceJson(c: Context): Promise<JSONValue> {
    return JSON.parse(await c.req.text(), (_key, value) =>
        typeof value === "string" ? value.replaceAll("\0", "") : value);
}
