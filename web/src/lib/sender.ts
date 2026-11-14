import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { PreparedRequest, SendResult } from "@shared";

/**
 * "cloud": through a Convex action (no CORS, but can't reach localhost).
 * "browser": straight from this page (needs the server's CORS to allow it).
 * "desktop": from the desktop app's Go code (no CORS, no limits). Only in the
 * desktop build (VITE_TARGET=desktop), where it is the only mode.
 */
export type SendMode = "cloud" | "browser" | "desktop";

export const IS_DESKTOP = import.meta.env.VITE_TARGET === "desktop";

const MODE_KEY = "parkha:send-mode";
const MAX_BYTES = 2 * 1024 * 1024;

function loadMode(): SendMode {
  if (IS_DESKTOP) return "desktop";
  try {
    return localStorage.getItem(MODE_KEY) === "browser" ? "browser" : "cloud";
  } catch {
    return "cloud";
  }
}

async function sendFromBrowser(req: PreparedRequest): Promise<SendResult> {
  const headers = new Headers();
  for (const h of req.headers) {
    try {
      headers.append(h.key, h.value);
    } catch {
      throw new Error(`Invalid header: ${h.key}`);
    }
  }
  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(req.url, {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") throw new Error("The request timed out after 30 seconds.", { cause: err });
    throw new Error(
      "The browser couldn't complete the request. The server may be down, or it doesn't allow this page to call it (CORS). " +
        "For a local server, allow the origin " + location.origin + " in its CORS settings, or use the desktop app.",
      { cause: err },
    );
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  const truncated = bytes.length > MAX_BYTES;
  const shown = truncated ? bytes.slice(0, MAX_BYTES) : bytes;
  return {
    status: res.status,
    statusText: res.statusText,
    durationMs: Math.round(performance.now() - started),
    size: shown.length,
    truncated,
    headers: [...res.headers.entries()].map(([key, value]) => ({ key, value })),
    body: new TextDecoder().decode(shown),
  };
}

// The Wails runtime is only loaded in the desktop build, so the site never ships it.
async function sendFromDesktop(req: PreparedRequest): Promise<SendResult> {
  const { Call } = await import("@wailsio/runtime");
  try {
    const result = (await Call.ByName("main.Parkha.Send", {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: req.body ?? null,
    })) as SendResult | null;
    if (result === null) throw new Error("No response.");
    return result;
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : String(err), { cause: err });
  }
}

/**
 * How a prepared request gets sent. `label` is the URL as typed (variables
 * unfilled): it is what history keeps. The desktop app will add a third way
 * (Go, no CORS) behind this same function.
 */
export function useSender() {
  const [mode, setModeState] = useState<SendMode>(loadMode);
  const run = useAction(api.send.send);
  const log = useMutation(api.history.log);

  function setMode(next: SendMode) {
    if (IS_DESKTOP) return;
    setModeState(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* not remembered */
    }
  }

  async function send(workspaceId: Id<"workspaces">, req: PreparedRequest, label: string): Promise<SendResult> {
    if (mode === "browser" || mode === "desktop") {
      const started = performance.now();
      try {
        const result = mode === "desktop" ? await sendFromDesktop(req) : await sendFromBrowser(req);
        void log({ workspaceId, method: req.method, url: label, status: result.status, durationMs: result.durationMs, size: result.size });
        return result;
      } catch (err) {
        void log({ workspaceId, method: req.method, url: label, status: 0, durationMs: Math.round(performance.now() - started), size: 0 });
        throw err;
      }
    }
    try {
      return await run({ workspaceId, method: req.method, url: req.url, headers: req.headers, body: req.body, label });
    } catch (err) {
      if (err instanceof ConvexError && typeof err.data === "string") throw new Error(err.data, { cause: err });
      throw new Error("Couldn't send the request. Try again.", { cause: err });
    }
  }

  return { send, mode, setMode };
}
