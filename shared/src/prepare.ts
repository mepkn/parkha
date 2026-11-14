import type { KV, PreparedRequest, RequestDraft } from "./types";
import { renderVars } from "./vars";

function enabled(list: KV[], vars: Record<string, string>) {
  return list
    .filter((x) => x.enabled && x.key.trim() !== "")
    .map((x) => ({ key: renderVars(x.key, vars), value: renderVars(x.value, vars) }));
}

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Fills variables, appends query params, adds auth and a Content-Type when the body needs one. */
export function prepare(draft: RequestDraft, vars: Record<string, string>): PreparedRequest {
  let url = renderVars(draft.url.trim(), vars);
  const params = enabled(draft.params, vars);
  if (params.length > 0) {
    const query = params.map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`).join("&");
    const hash = url.indexOf("#");
    const head = hash === -1 ? url : url.slice(0, hash);
    const tail = hash === -1 ? "" : url.slice(hash);
    url = head + (head.includes("?") ? (/[?&]$/.test(head) ? "" : "&") : "?") + query + tail;
  }

  const headers = enabled(draft.headers, vars);
  const has = (name: string) => headers.some((h) => h.key.toLowerCase() === name);
  const { auth, body } = draft;
  if (!has("authorization")) {
    if (auth.type === "bearer" && auth.token) {
      headers.push({ key: "Authorization", value: `Bearer ${renderVars(auth.token, vars)}` });
    } else if (auth.type === "basic") {
      const pair = `${renderVars(auth.username, vars)}:${renderVars(auth.password, vars)}`;
      headers.push({ key: "Authorization", value: `Basic ${base64(pair)}` });
    }
  }

  let payload: string | undefined;
  if (body.type === "json" || body.type === "text") {
    payload = renderVars(body.text, vars);
    if (!has("content-type")) {
      headers.push({ key: "Content-Type", value: body.type === "json" ? "application/json" : "text/plain" });
    }
  } else if (body.type === "form") {
    payload = enabled(body.form, vars)
      .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`)
      .join("&");
    if (!has("content-type")) headers.push({ key: "Content-Type", value: "application/x-www-form-urlencoded" });
  }
  return { method: draft.method, url, headers, body: payload };
}
