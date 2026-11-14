import type { Method, PreparedRequest, RequestDraft } from "./types";
import { emptyDraft, METHODS } from "./types";

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toCurl(req: PreparedRequest): string {
  const parts = ["curl"];
  if (req.method !== "GET") parts.push("-X", req.method);
  parts.push(q(req.url));
  for (const h of req.headers) parts.push("-H", q(`${h.key}: ${h.value}`));
  if (req.body !== undefined && req.body !== "") parts.push("--data-raw", q(req.body));
  return parts.join(" \\\n  ");
}

/** Splits a shell-ish command into words, honouring '…', "…" and backslash line breaks. */
function words(input: string): string[] {
  const out: string[] = [];
  let cur = "";
  let active = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "\\" && input[i + 1] === "\n") { i++; continue; }
    if (c === "'") {
      active = true;
      const end = input.indexOf("'", i + 1);
      const stop = end === -1 ? input.length : end;
      cur += input.slice(i + 1, stop);
      i = stop;
    } else if (c === '"') {
      active = true;
      i++;
      while (i < input.length && input[i] !== '"') {
        if (input[i] === "\\" && i + 1 < input.length) i++;
        cur += input[i++];
      }
    } else if (/\s/.test(c)) {
      if (active) { out.push(cur); cur = ""; active = false; }
    } else if (c === "\\" && i + 1 < input.length) {
      active = true;
      cur += input[++i];
    } else {
      active = true;
      cur += c;
    }
  }
  if (active) out.push(cur);
  return out;
}

/** Reads a `curl` command into a draft. Returns null when it isn't one or has no URL. */
export function fromCurl(command: string): RequestDraft | null {
  const w = words(command.trim());
  if (w[0] !== "curl") return null;
  const draft = emptyDraft();
  let method: Method | null = null;
  let url = "";
  let data: string | null = null;
  for (let i = 1; i < w.length; i++) {
    const a = w[i];
    const next = () => w[++i] ?? "";
    if (a === "-X" || a === "--request") {
      const m = next().toUpperCase();
      if ((METHODS as string[]).includes(m)) method = m as Method;
    } else if (a === "-H" || a === "--header") {
      const h = next();
      const at = h.indexOf(":");
      if (at > 0) draft.headers.push({ key: h.slice(0, at).trim(), value: h.slice(at + 1).trim(), enabled: true });
    } else if (["-d", "--data", "--data-raw", "--data-binary", "--data-ascii"].includes(a)) {
      data = next();
    } else if (a === "-u" || a === "--user") {
      const [username, ...rest] = next().split(":");
      draft.auth = { type: "basic", token: "", username, password: rest.join(":") };
    } else if (a === "--url") {
      url = next();
    } else if (a === "-I" || a === "--head") {
      method = "HEAD";
    } else if (!a.startsWith("-") && url === "") {
      url = a;
    }
  }
  if (url === "") return null;
  draft.url = url;
  if (data !== null) {
    const type = draft.headers.find((h) => h.key.toLowerCase() === "content-type")?.value.toLowerCase() ?? "";
    const looksJson = /^\s*[[{]/.test(data);
    draft.body = {
      type: type.includes("json") || (looksJson && !type) ? "json" : "text",
      text: data,
      form: [],
    };
  }
  draft.method = method ?? (data !== null ? "POST" : "GET");
  try {
    draft.name = new URL(url).pathname.replace(/\/$/, "").split("/").pop() || new URL(url).host;
  } catch {
    draft.name = "Imported request";
  }
  return draft;
}
