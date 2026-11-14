/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { checkInput, secretMatches } from "./lib/kunji";

const modules = import.meta.glob("./**/*.ts");
const SECRET = "kjs_test-secret";
const ME = "me@example.com";

beforeEach(() => {
  vi.stubEnv("KUNJI_SECRET", SECRET);
  vi.stubEnv("ALLOWED_EMAILS", ME);
});
afterEach(() => vi.unstubAllEnvs());

const kv = (key: string, value: string, enabled = true) => ({ key, value, enabled });

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email: ME, emailVerificationTime: 1 });
    // An unverified sign-up with someone else's email must never count.
    await ctx.db.insert("users", { email: "other@example.com" });
    const workspaceId = await ctx.db.insert("workspaces", { userId, name: "Main", updatedAt: 1 });
    const folderId = await ctx.db.insert("folders", { userId, workspaceId, name: "Users" });
    const base = {
      userId, workspaceId, params: [], headers: [], updatedAt: 1,
      body: { type: "none" as const, text: "", form: [] },
      auth: { type: "none" as const, token: "", username: "", password: "" },
    };
    await ctx.db.insert("requests", { ...base, folderId, name: "Create user", method: "POST", url: "{{host}}/users",
      headers: [kv("Authorization", "Bearer SECRET-1"), kv("X-Api-Key", "SECRET-2"), kv("Accept", "application/json")],
      body: { type: "json", text: '{"a":1}', form: [] },
      auth: { type: "bearer", token: "SECRET-3", username: "", password: "" } });
    await ctx.db.insert("requests", { ...base, name: "Ping", method: "GET", url: "https://x.io/ping",
      auth: { type: "basic", token: "", username: "bob", password: "SECRET-4" } });
    await ctx.db.insert("environments", { userId, workspaceId, name: "Dev", vars: [
      { key: "host", value: "https://dev.x.io", local: false }, { key: "token", value: "", local: true } ] });
    await ctx.db.insert("history", { userId, workspaceId, method: "GET", url: "{{host}}/ping", status: 200, durationMs: 12, size: 5, sentAt: 1000 });
    await ctx.db.insert("history", { userId, workspaceId, method: "GET", url: "{{host}}/down", status: 0, durationMs: 5, size: 0, sentAt: 2000 });
    // Someone else's workspace, same name, must stay invisible.
    const other = await ctx.db.insert("users", { email: "friend@example.com", emailVerificationTime: 1 });
    await ctx.db.insert("workspaces", { userId: other, name: "Theirs", updatedAt: 1 });
  });
  return t;
}

const post = (body: unknown, secret = SECRET) => ({
  method: "POST",
  headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

async function call(t: Awaited<ReturnType<typeof setup>>, tool: string, input: unknown = {}, userEmail = ME) {
  const res = await t.fetch("/kunji/call", post({ tool, input, userEmail }));
  expect(res.status).toBe(200);
  return await res.json();
}

describe("secret check", () => {
  it("compares exactly", async () => {
    expect(await secretMatches(SECRET, SECRET)).toBe(true);
    expect(await secretMatches(SECRET + "x", SECRET)).toBe(false);
    expect(await secretMatches("", "")).toBe(false);
  });

  it.each([["GET", "/kunji/tools"], ["POST", "/kunji/access"], ["POST", "/kunji/call"]])(
    "%s %s refuses a wrong or missing secret",
    async (method, path) => {
      const t = await setup();
      const body = method === "POST" ? JSON.stringify({ userEmail: ME, tool: "list_workspaces" }) : undefined;
      expect((await t.fetch(path, { method, headers: { Authorization: "Bearer nope" }, body })).status).toBe(401);
      expect((await t.fetch(path, { method, body })).status).toBe(401);
    },
  );

  it("refuses everything when KUNJI_SECRET is unset", async () => {
    vi.stubEnv("KUNJI_SECRET", "");
    const t = await setup();
    expect((await t.fetch("/kunji/tools", { headers: { Authorization: "Bearer " } })).status).toBe(401);
  });
});

describe("contract", () => {
  it("lists the tools with snake_case names and object schemas", async () => {
    const t = await setup();
    const res = await t.fetch("/kunji/tools", { headers: { Authorization: `Bearer ${SECRET}` } });
    const tools = (await res.json()) as { name: string; inputSchema: { type: string } }[];
    expect(tools.map((x) => x.name)).toEqual(["list_workspaces", "list_requests", "get_request", "list_environments", "recent_history"]);
    expect(tools.every((x) => /^[a-z][a-z0-9_]{0,63}$/.test(x.name) && x.inputSchema.type === "object")).toBe(true);
  });

  it.each([[ME, "ok"], ["ME@Example.com ", "ok"], ["nobody@example.com", "no_account"], ["other@example.com", "no_account"]])(
    "access %s → %s",
    async (userEmail, status) => {
      const t = await setup();
      expect(await (await t.fetch("/kunji/access", post({ userEmail }))).json()).toEqual({ status });
    },
  );

  it("is not_allowed once the email leaves ALLOWED_EMAILS, and needs userEmail", async () => {
    const t = await setup();
    vi.stubEnv("ALLOWED_EMAILS", "someone@else.com");
    expect(await (await t.fetch("/kunji/access", post({ userEmail: ME }))).json()).toEqual({ status: "not_allowed" });
    expect((await t.fetch("/kunji/access", post({}))).status).toBe(400);
  });

  it("refuses unknown tools and bad input", async () => {
    const t = await setup();
    expect(await call(t, "send_request")).toMatchObject({ ok: false, error: { code: "unknown_tool" } });
    expect(await call(t, "get_request", {})).toMatchObject({ ok: false, error: { code: "bad_input" } });
    expect(await call(t, "list_workspaces", {}, "nobody@example.com")).toMatchObject({ ok: false, error: { code: "no_account" } });
  });

  it("checks types and unknown fields", () => {
    const schema = { type: "object", properties: { n: { type: "integer" } }, additionalProperties: false } as const;
    expect(checkInput(schema, { n: 1 })).toBeNull();
    expect(checkInput(schema, { n: 1.5 })).not.toBeNull();
    expect(checkInput(schema, { x: 1 })).not.toBeNull();
  });
});

describe("tools", () => {
  it("lists only this user's workspaces and requests, in order", async () => {
    const t = await setup();
    const ws = await call(t, "list_workspaces");
    expect(ws.result).toEqual([{ name: "Main", folders: 1, requests: 2, environments: 1 }]);
    const reqs = await call(t, "list_requests", {});
    expect(reqs.result.requests.map((r: { name: string; folder: string | null }) => [r.name, r.folder])).toEqual([["Create user", "Users"], ["Ping", null]]);
    expect((await call(t, "list_requests", { folder: "users" })).result.requests).toHaveLength(1);
    expect(await call(t, "list_requests", { workspace: "Theirs" })).toMatchObject({ ok: false, error: { code: "tool_error" } });
  });

  it("get_request hides every credential", async () => {
    const t = await setup();
    const full = await call(t, "get_request", { request: "create user" });
    const text = JSON.stringify(full);
    for (const secret of ["SECRET-1", "SECRET-2", "SECRET-3"]) expect(text).not.toContain(secret);
    expect(full.result.auth).toBe("bearer");
    expect(full.result.headers.find((h: { name: string }) => h.name === "Accept").value).toBe("application/json");
    expect(JSON.stringify(await call(t, "get_request", { request: "Ping" }))).not.toContain("SECRET-4");
  });

  it("environments show names only, history keeps the typed URL", async () => {
    const t = await setup();
    const envs = JSON.stringify(await call(t, "list_environments"));
    expect(envs).toContain('"host"');
    expect(envs).not.toContain("dev.x.io");
    const hist = await call(t, "recent_history", { limit: 5 });
    expect(hist.result.sends.map((s: { status: unknown }) => s.status)).toEqual(["failed", 200]);
    expect(hist.result.sends[0].url).toBe("{{host}}/down");
  });
});
