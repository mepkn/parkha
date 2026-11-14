"use node";
import { lookup } from "node:dns/promises";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { isPrivateAddress } from "./lib/netguard";
import { method } from "./lib/shapes";

const TIMEOUT_MS = 30_000;
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Sends an already-rendered request from Convex's servers, for the web app
 * (browsers can't, because of CORS). It can't reach localhost or a LAN, and
 * it refuses private addresses on purpose: the desktop app sends those itself.
 * Redirects are returned, not followed, so a redirect can't skip the check.
 */
export const send = action({
  args: {
    workspaceId: v.id("workspaces"),
    method,
    url: v.string(),
    headers: v.array(v.object({ key: v.string(), value: v.string() })),
    body: v.optional(v.string()),
    // The URL as typed, {{variables}} unfilled: this is what history keeps, so
    // a local-only secret used in the URL never reaches the database.
    label: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await ctx.runQuery(internal.history.me, {});
    if (userId === null) throw new ConvexError("Not signed in.");

    let url: URL;
    try {
      url = new URL(args.url);
    } catch {
      throw new ConvexError("That URL isn't valid. Include http:// or https://.");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new ConvexError("Only http and https URLs can be sent.");
    }
    const addresses = await lookup(url.hostname, { all: true }).catch(() => []);
    if (addresses.length === 0) throw new ConvexError(`Couldn't resolve ${url.hostname}.`);
    if (addresses.some((a) => isPrivateAddress(a.address))) {
      throw new ConvexError(
        "The web app can't reach localhost or private networks. Use the desktop app for those.",
      );
    }

    const headers = new Headers();
    for (const h of args.headers) {
      try {
        headers.append(h.key, h.value);
      } catch {
        throw new ConvexError(`Invalid header: ${h.key}`);
      }
    }
    const started = Date.now();
    let status = 0;
    let size = 0;
    try {
      const res = await fetch(url, {
        method: args.method,
        headers,
        body: args.method === "GET" || args.method === "HEAD" ? undefined : args.body,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = res.status;
      const chunks: Uint8Array[] = [];
      let truncated = false;
      const reader = res.body?.getReader();
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        if (size + value.length > MAX_BYTES) {
          chunks.push(value.slice(0, MAX_BYTES - size));
          size = MAX_BYTES;
          truncated = true;
          await reader.cancel();
          break;
        }
        chunks.push(value);
        size += value.length;
      }
      const text = Buffer.concat(chunks).toString("utf8");
      const durationMs = Date.now() - started;
      await ctx.runMutation(internal.history.record, {
        userId, workspaceId: args.workspaceId, method: args.method, url: args.label, status, durationMs, size,
      });
      return {
        status,
        statusText: res.statusText,
        durationMs,
        size,
        truncated,
        headers: [...res.headers.entries()].map(([key, value]) => ({ key, value })),
        body: text,
      };
    } catch (err) {
      const durationMs = Date.now() - started;
      await ctx.runMutation(internal.history.record, {
        userId, workspaceId: args.workspaceId, method: args.method, url: args.label, status, durationMs, size,
      });
      if (err instanceof ConvexError) throw err;
      const timedOut = err instanceof Error && err.name === "TimeoutError";
      throw new ConvexError(timedOut ? "The request timed out after 30 seconds." : `Request failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  },
});
